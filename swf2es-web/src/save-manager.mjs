// M2 官方存档持久化与多重备份管理器（IndexedDB 主存储 + localStorage 双保险镜像/降级）
// 与端游 game_save.bin 保持 100% 原始字节互通。

import {
  MAX_SAVE_BYTES,
  sha256Hex,
  bytesToBase64,
  base64ToBytes,
  inspectSaveBytes,
  mergeSaveSlots,
} from './save-codec.mjs';

const DB_NAME = 'mwt3-swf2es-saves-v1';
const DB_VERSION = 1;
const STORE_CURRENT = 'current';
const STORE_BACKUPS = 'backups';

const LS_PRIMARY_KEY = 'mwt3.swf2es.primary.v1';
const LS_BACKUPS_KEY = 'mwt3.swf2es.backups.v1';
const LS_MIRROR_MAX_BYTES = 3 * 1024 * 1024;

const MAX_BACKUPS_IDB = 30;
const MAX_BACKUPS_LS = 6;
const AUTO_SAVE_THROTTLE_MS = 60 * 1000;

const BACKUP_REASON_LABELS = {
  'auto-save': '自动存盘前备份',
  'manual': '手动备份',
  'in-game': '游戏内备份',
  'pre-import': '导入前自动保护',
  'pre-modifier': '修改前自动保护',
  'pre-restore': '回滚前自动保护',
  'pre-clear': '清空前自动保护',
};

function copyBytes(input) {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  if (input instanceof ArrayBuffer) return new Uint8Array(input.slice(0));
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  return null;
}

function formatStampForFilename(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

function makeBackupId(reason) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `bk-${Date.now()}-${reason}-${rand}`;
}

function stripPrimaryMeta(record) {
  if (!record) return null;
  return {
    updatedAt: record.updatedAt,
    source: record.source,
    sha256: record.sha256,
    size: record.size,
    summary: record.summary,
  };
}

function stripBackupMeta(record) {
  if (!record) return null;
  return {
    id: record.id,
    createdAt: record.createdAt,
    reason: record.reason,
    reasonLabel: record.reasonLabel || BACKUP_REASON_LABELS[record.reason] || '历史备份',
    size: record.size,
    sha256: record.sha256,
    summary: record.summary,
  };
}

function triggerFileDownload(blob, filename, rawBytes = null) {
  if (
    typeof window !== 'undefined' &&
    window.MwtAndroid &&
    typeof window.MwtAndroid.saveExportBase64 === 'function' &&
    rawBytes != null
  ) {
    const bytes = rawBytes instanceof Uint8Array
      ? rawBytes
      : new TextEncoder().encode(String(rawBytes));
    try {
      const ok = window.MwtAndroid.saveExportBase64(filename, bytesToBase64(bytes));
      if (ok) return true;
    } catch {
      // Android 桥接异常时回退到浏览器 Blob 下载
    }
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    let settled = false;
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CURRENT)) {
          db.createObjectStore(STORE_CURRENT, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
          db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          reject(req.error || new Error('打开 IndexedDB 失败'));
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB 被其他标签页锁定'));
        }
      };
    } catch (err) {
      reject(err);
    }
  });
}

function idbReq(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 请求失败'));
  });
}

function idbTxDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'));
  });
}

function probeLocalStorage() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const probeKey = '__mwt3_ls_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function createSaveManager(options = {}) {
  const mode = options.mode === 'single' ? 'single' : 'multi';
  const getEmptyTemplateBytes = typeof options.getEmptyTemplateBytes === 'function'
    ? options.getEmptyTemplateBytes
    : async () => null;
  const onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};

  let db = null;
  let hasLs = false;
  let engine = 'memory';
  let initPromise = null;

  let primaryRecord = null;
  let backupsCache = []; // 完整列表按 createdAt 倒序排列（内存缓存，与持久化同步）
  let writeBlockedReason = '';

  function emit(type, detail = {}) {
    try {
      onEvent({ type, ...detail, status: buildStatusSync() });
    } catch (err) {
      console.warn('[MWT Save] 事件回调异常：', err);
    }
  }

  function getStorageInfo() {
    return {
      engine,
      origin: typeof location !== 'undefined' ? location.origin : '',
      protocol: typeof location !== 'undefined' ? location.protocol : '',
      mode,
    };
  }

  function buildStatusSync() {
    return {
      hasPrimary: Boolean(primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0),
      primaryMeta: stripPrimaryMeta(primaryRecord),
      backupCount: backupsCache.length,
      maxBackups: db ? MAX_BACKUPS_IDB : MAX_BACKUPS_LS,
      storage: getStorageInfo(),
      lastSavedAt: primaryRecord?.updatedAt || null,
    };
  }

  function readLsPrimary() {
    if (!hasLs) return null;
    try {
      const raw = localStorage.getItem(LS_PRIMARY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.b64 !== 'string') return null;
      const bytes = base64ToBytes(parsed.b64);
      if (!bytes || bytes.byteLength === 0) return null;
      return {
        key: 'primary',
        bytes,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        source: parsed.source || 'localstorage-mirror',
        sha256: parsed.sha256 || sha256Hex(bytes),
        size: bytes.byteLength,
        summary: parsed.summary || null,
      };
    } catch {
      return null;
    }
  }

  function writeLsPrimary(record) {
    if (!hasLs) return;
    try {
      if (!record) {
        localStorage.removeItem(LS_PRIMARY_KEY);
        return;
      }
      if (record.bytes.byteLength > LS_MIRROR_MAX_BYTES) {
        // 超过 3 MiB 时不写 localStorage 镜像，避免挤爆 5 MiB 配额
        return;
      }
      localStorage.setItem(LS_PRIMARY_KEY, JSON.stringify({
        updatedAt: record.updatedAt,
        source: record.source,
        sha256: record.sha256,
        size: record.size,
        summary: record.summary,
        b64: bytesToBase64(record.bytes),
      }));
    } catch {
      // 镜像写入失败不阻断 IndexedDB 主存储
    }
  }

  function readLsBackups() {
    if (!hasLs) return [];
    try {
      const raw = localStorage.getItem(LS_BACKUPS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const out = [];
      for (const item of arr) {
        if (!item || typeof item.b64 !== 'string') continue;
        const bytes = base64ToBytes(item.b64);
        if (!bytes || bytes.byteLength === 0) continue;
        out.push({
          id: item.id,
          createdAt: item.createdAt,
          reason: item.reason,
          reasonLabel: item.reasonLabel || BACKUP_REASON_LABELS[item.reason] || '历史备份',
          size: bytes.byteLength,
          sha256: item.sha256 || sha256Hex(bytes),
          summary: item.summary || null,
          bytes,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  function writeLsBackups(list) {
    if (!hasLs || db) return;
    try {
      const serialized = list.map(item => ({
        id: item.id,
        createdAt: item.createdAt,
        reason: item.reason,
        reasonLabel: item.reasonLabel,
        size: item.size,
        sha256: item.sha256,
        summary: item.summary,
        b64: bytesToBase64(item.bytes),
      }));
      localStorage.setItem(LS_BACKUPS_KEY, JSON.stringify(serialized));
    } catch {
      // 降级配额满时保留最新条目
    }
  }

  async function savePrimaryToBackend(record) {
    if (db) {
      const tx = db.transaction(STORE_CURRENT, 'readwrite');
      if (record) tx.objectStore(STORE_CURRENT).put(record);
      else tx.objectStore(STORE_CURRENT).delete('primary');
      await idbTxDone(tx);
    }
    writeLsPrimary(record);
  }

  async function putBackupToBackend(record) {
    if (db) {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      tx.objectStore(STORE_BACKUPS).put(record);
      await idbTxDone(tx);
    } else {
      writeLsBackups(backupsCache);
    }
  }

  async function deleteBackupsFromBackend(ids) {
    if (!ids.length) return;
    if (db) {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      const store = tx.objectStore(STORE_BACKUPS);
      for (const id of ids) store.delete(id);
      await idbTxDone(tx);
    } else {
      writeLsBackups(backupsCache);
    }
  }

  function sortBackupsDesc() {
    backupsCache.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function pruneBackups(keepId) {
    const maxCount = db ? MAX_BACKUPS_IDB : MAX_BACKUPS_LS;
    if (backupsCache.length <= maxCount) return;

    const toDelete = [];
    while (backupsCache.length > maxCount) {
      // 优先淘汰最旧的 auto-save；如果没有 auto-save，再淘汰最旧的其他备份（绝不删 keepId）
      let victimIdx = -1;
      for (let i = backupsCache.length - 1; i >= 0; i--) {
        if (backupsCache[i].id === keepId) continue;
        if (backupsCache[i].reason === 'auto-save') {
          victimIdx = i;
          break;
        }
      }
      if (victimIdx === -1) {
        for (let i = backupsCache.length - 1; i >= 0; i--) {
          if (backupsCache[i].id !== keepId) {
            victimIdx = i;
            break;
          }
        }
      }
      if (victimIdx === -1) break;
      const [removed] = backupsCache.splice(victimIdx, 1);
      toDelete.push(removed.id);
    }
    await deleteBackupsFromBackend(toDelete);
  }

  async function createSnapshotFromRecord(sourceRecord, reason, { force = false } = {}) {
    if (!sourceRecord || !sourceRecord.bytes || sourceRecord.bytes.byteLength === 0) return null;
    const nowMs = Date.now();

    if (!force && reason === 'auto-save') {
      const lastAuto = backupsCache.find(b => b.reason === 'auto-save');
      if (lastAuto) {
        if (lastAuto.sha256 === sourceRecord.sha256) return null;
        const delta = nowMs - Date.parse(lastAuto.createdAt || '');
        if (Number.isFinite(delta) && delta < AUTO_SAVE_THROTTLE_MS) return null;
      }
    }

    const backup = {
      id: makeBackupId(reason),
      createdAt: new Date(nowMs).toISOString(),
      reason,
      reasonLabel: BACKUP_REASON_LABELS[reason] || '历史备份',
      size: sourceRecord.bytes.byteLength,
      sha256: sourceRecord.sha256 || sha256Hex(sourceRecord.bytes),
      summary: sourceRecord.summary || null,
      bytes: copyBytes(sourceRecord.bytes),
    };

    backupsCache.unshift(backup);
    sortBackupsDesc();
    await putBackupToBackend(backup);
    await pruneBackups(backup.id);
    return backup;
  }

  async function doInit() {
    hasLs = probeLocalStorage();
    try {
      db = await openIdb();
      engine = hasLs ? 'indexeddb+mirror' : 'indexeddb';
    } catch (err) {
      db = null;
      engine = hasLs ? 'localstorage' : 'memory';
      console.warn('[MWT Save] IndexedDB 不可用，已自动切换存储模式：', engine, err);
    }

    if (db) {
      try {
        const tx = db.transaction([STORE_CURRENT, STORE_BACKUPS], 'readonly');
        const cur = await idbReq(tx.objectStore(STORE_CURRENT).get('primary'));
        const allBackups = await idbReq(tx.objectStore(STORE_BACKUPS).getAll());
        await idbTxDone(tx).catch(() => {});

        if (cur && cur.bytes) {
          const bytes = copyBytes(cur.bytes);
          if (bytes && bytes.byteLength > 0) {
            primaryRecord = { ...cur, bytes };
          }
        }
        backupsCache = (Array.isArray(allBackups) ? allBackups : [])
          .filter(b => b && b.bytes)
          .map(b => ({ ...b, bytes: copyBytes(b.bytes) }));
        sortBackupsDesc();
      } catch (err) {
        console.warn('[MWT Save] 读取 IndexedDB 失败：', err);
      }

      // 若 IndexedDB 尚无主档但 localStorage 镜像里有有效存档，自动补回 IndexedDB
      if (!primaryRecord && hasLs) {
        const mirror = readLsPrimary();
        if (mirror) {
          const checked = await inspectSaveBytes(mirror.bytes);
          if (checked.ok) {
            mirror.summary = checked;
            primaryRecord = mirror;
            await savePrimaryToBackend(primaryRecord).catch(() => {});
          }
        }
      }
    } else if (hasLs) {
      primaryRecord = readLsPrimary();
      backupsCache = readLsBackups();
      sortBackupsDesc();
    }

    // 补齐老记录可能缺失的 summary
    if (primaryRecord && !primaryRecord.summary) {
      const checked = await inspectSaveBytes(primaryRecord.bytes);
      if (checked.ok) primaryRecord.summary = checked;
    }

    if (engine === 'memory') {
      emit('storage-warning', {
        message: '当前浏览器环境限制了本地存储，刷新页面后存档会丢失，请游玩后务必点击「导出 game_save.bin」保存进度。',
      });
    }

    return buildStatusSync();
  }

  function init() {
    if (!initPromise) initPromise = doInit();
    return initPromise;
  }

  async function getStatus() {
    await init();
    return buildStatusSync();
  }

  async function getPrimaryBytes() {
    await init();
    if (!primaryRecord || !primaryRecord.bytes) return null;
    return copyBytes(primaryRecord.bytes);
  }

  async function writePrimaryRecord(bytes, summary, source) {
    const record = {
      key: 'primary',
      bytes: copyBytes(bytes),
      updatedAt: new Date().toISOString(),
      source,
      sha256: summary.sha256,
      size: bytes.byteLength,
      summary,
    };
    await savePrimaryToBackend(record);
    primaryRecord = record;
    return record;
  }

  async function handleApiRequest(rawKey, rawMethod, rawBody) {
    const key = String(rawKey || '').replace(/^\/+/, '');
    const method = String(rawMethod || 'GET').toUpperCase();

    if (key === 'api/game-save') {
      await init();
      if (method === 'GET') {
        if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
          return {
            status: 200,
            type: 'application/octet-stream',
            bytes: copyBytes(primaryRecord.bytes),
          };
        }
        const tpl = copyBytes(await getEmptyTemplateBytes());
        if (!tpl || tpl.byteLength === 0) {
          return { status: 404, type: 'text/plain; charset=utf-8', text: '' };
        }
        return { status: 200, type: 'application/octet-stream', bytes: tpl };
      }

      if (method === 'POST') {
        if (writeBlockedReason) {
          emit('rejected', { error: writeBlockedReason });
          return {
            status: 423,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: writeBlockedReason }),
          };
        }
        const bytes = copyBytes(rawBody);
        if (!bytes || bytes.byteLength === 0) {
          emit('rejected', { error: '游戏提交了空存档数据，已拦截保护原有进度' });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: 'empty save payload' }),
          };
        }
        if (bytes.byteLength > MAX_SAVE_BYTES) {
          emit('rejected', { error: '存档体积超出上限，已拦截' });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: 'save payload too large' }),
          };
        }

        const summary = await inspectSaveBytes(bytes);
        if (!summary.ok) {
          emit('rejected', { error: `游戏写入的存档数据校验未通过：${summary.error}` });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: summary.error }),
          };
        }

        // 防角色意外减少护栏（对齐原版 Go 服务端 store.go）
        const currentRoles = primaryRecord?.summary?.activeRoleCount || 0;
        if (currentRoles > 0 && summary.activeRoleCount < currentRoles) {
          const msg = `检测到角色数量异常减少（${currentRoles} → ${summary.activeRoleCount}），已拒绝覆盖以保护现有存档`;
          emit('rejected', { error: msg });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: msg }),
          };
        }

        if (primaryRecord && primaryRecord.sha256 === summary.sha256) {
          return {
            status: 200,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: true, unchanged: true, size: bytes.byteLength, sha256: summary.sha256 }),
          };
        }

        if (primaryRecord && !primaryRecord.summary?.isBlankSave) {
          await createSnapshotFromRecord(primaryRecord, 'auto-save', { force: false });
        }

        await writePrimaryRecord(bytes, summary, 'game-save');
        emit('saved', { summary, size: bytes.byteLength, sha256: summary.sha256 });
        return {
          status: 200,
          type: 'application/json; charset=utf-8',
          text: JSON.stringify({
            ok: true,
            size: bytes.byteLength,
            sha256: summary.sha256,
            activeRoleCount: summary.activeRoleCount,
          }),
        };
      }
    }

    if (key === 'api/game-save/backup' && method === 'POST') {
      await init();
      if (!primaryRecord) {
        return {
          status: 404,
          type: 'application/json; charset=utf-8',
          text: JSON.stringify({ ok: false, error: '当前暂无主存档可备份' }),
        };
      }
      const backup = await createSnapshotFromRecord(primaryRecord, 'in-game', { force: true });
      emit('backed-up', { backup: stripBackupMeta(backup) });
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ ok: true, backup: stripBackupMeta(backup) }),
      };
    }

    return null;
  }

  async function inspectFileBytes(rawInput) {
    const bytes = copyBytes(rawInput);
    if (!bytes) return { ok: false, error: '无法读取文件内容' };
    return inspectSaveBytes(bytes);
  }

  async function importBytes(rawInput, filename = 'game_save.bin') {
    await init();
    const bytes = copyBytes(rawInput);
    const summary = await inspectSaveBytes(bytes);
    if (!summary.ok) {
      return { ok: false, error: summary.error };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-import', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(bytes, summary, `import:${filename}`);
    emit('imported', { filename, mode: 'full', summary, backupCreated, size: bytes.byteLength, sha256: summary.sha256 });
    return {
      ok: true,
      mode: 'full',
      filename,
      summary,
      backupCreated,
      size: bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  async function importSelectedSlots(rawInput, selections, filename = 'game_save.bin') {
    await init();
    const bytes = copyBytes(rawInput);
    if (!bytes || bytes.byteLength === 0) {
      return { ok: false, error: '导入文件为空' };
    }

    const merged = await mergeSaveSlots({
      baseBytes: primaryRecord?.bytes || null,
      incomingBytes: bytes,
      selections,
    });
    if (!merged.ok) {
      return { ok: false, error: merged.error };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-import', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(merged.bytes, merged.summary, `import-slots:${filename}`);
    emit('imported', {
      filename,
      mode: 'slots',
      summary: merged.summary,
      importedSlots: merged.importedSlots,
      backupCreated,
      size: merged.bytes.byteLength,
      sha256: merged.summary.sha256,
    });
    return {
      ok: true,
      mode: 'slots',
      filename,
      summary: merged.summary,
      importedSlots: merged.importedSlots,
      backupCreated,
      size: merged.bytes.byteLength,
      sha256: merged.summary.sha256,
    };
  }

  async function exportPrimary() {
    await init();
    if (!primaryRecord || !primaryRecord.bytes || primaryRecord.bytes.byteLength === 0) {
      return { ok: false, error: '当前还没有可导出的游戏存档，请先进入游戏并保存一次进度' };
    }
    const bytes = copyBytes(primaryRecord.bytes);
    const filename = 'game_save.bin';
    triggerFileDownload(new Blob([bytes], { type: 'application/octet-stream' }), filename, bytes);
    return {
      ok: true,
      filename,
      size: bytes.byteLength,
      sha256: primaryRecord.sha256,
      bytes,
    };
  }

  async function createBackup(reason = 'manual') {
    await init();
    if (!primaryRecord || !primaryRecord.bytes || primaryRecord.bytes.byteLength === 0) {
      return { ok: false, error: '当前没有主存档，无法创建备份' };
    }
    const bk = await createSnapshotFromRecord(primaryRecord, reason, { force: true });
    const meta = stripBackupMeta(bk);
    emit('backed-up', { backup: meta });
    return { ok: true, backup: meta };
  }

  async function listBackups() {
    await init();
    return backupsCache.map(stripBackupMeta);
  }

  async function getBackupBytes(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    return found ? copyBytes(found.bytes) : null;
  }

  async function restoreBackup(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    if (!found || !found.bytes) {
      return { ok: false, error: '未找到对应的历史备份' };
    }
    const summary = await inspectSaveBytes(found.bytes);
    if (!summary.ok) {
      return { ok: false, error: `该备份数据已损坏，无法回滚：${summary.error}` };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-restore', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(found.bytes, summary, `restore:${found.id}`);
    emit('restored', { restoredId: found.id, summary, backupCreated });
    return {
      ok: true,
      restoredId: found.id,
      summary,
      backupCreated,
      size: found.bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  async function downloadBackup(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    if (!found || !found.bytes) {
      return { ok: false, error: '未找到对应的历史备份' };
    }
    const bytes = copyBytes(found.bytes);
    const stamp = formatStampForFilename(new Date(found.createdAt || Date.now()));
    const filename = `game_save-backup-${stamp}.bin`;
    triggerFileDownload(new Blob([bytes], { type: 'application/octet-stream' }), filename, bytes);
    return {
      ok: true,
      filename,
      size: bytes.byteLength,
      sha256: found.sha256,
      bytes,
    };
  }

  async function deleteBackup(id) {
    await init();
    const idx = backupsCache.findIndex(b => b.id === id);
    if (idx === -1) return { ok: false, error: '未找到对应的历史备份' };
    backupsCache.splice(idx, 1);
    await deleteBackupsFromBackend([id]);
    emit('backup-deleted', { id });
    return { ok: true, id };
  }

  async function exportAllBackupsBundle() {
    await init();
    if (!primaryRecord && backupsCache.length === 0) {
      return { ok: false, error: '当前既没有主存档也没有历史备份，无需打包导出' };
    }
    const bundle = {
      format: 'mwt3-swf2es-vault-v1',
      exportedAt: new Date().toISOString(),
      storage: getStorageInfo(),
      primary: primaryRecord
        ? {
            ...stripPrimaryMeta(primaryRecord),
            b64: bytesToBase64(primaryRecord.bytes),
          }
        : null,
      backups: backupsCache.map(b => ({
        ...stripBackupMeta(b),
        b64: bytesToBase64(b.bytes),
      })),
    };
    const filename = `mwt3-save-vault-${formatStampForFilename()}.json`;
    const jsonText = JSON.stringify(bundle, null, 2);
    triggerFileDownload(new Blob([jsonText], { type: 'application/json; charset=utf-8' }), filename, jsonText);
    return {
      ok: true,
      filename,
      count: backupsCache.length,
      primaryIncluded: Boolean(primaryRecord),
    };
  }

  async function clearPrimary() {
    await init();
    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-clear', { force: true });
      backupCreated = stripBackupMeta(bk);
    }
    await savePrimaryToBackend(null);
    primaryRecord = null;
    emit('cleared', { backupCreated });
    return { ok: true, backupCreated };
  }

  function setWriteBlocked(reason = '') {
    writeBlockedReason = String(reason || '');
  }

  async function saveModifiedBytes(rawInput, { expectedSha256 = null, label = 'modifier' } = {}) {
    await init();
    if (writeBlockedReason) {
      return { ok: false, error: writeBlockedReason };
    }
    const bytes = copyBytes(rawInput);
    if (!bytes || bytes.byteLength === 0) {
      return { ok: false, error: '修改后的存档数据为空，已拒绝写入' };
    }
    if (expectedSha256 && primaryRecord && primaryRecord.sha256 && primaryRecord.sha256 !== expectedSha256) {
      return {
        ok: false,
        error: '检测到存档已被其他操作或标签页更新，请关闭重开修改器后再保存，防止覆盖最新进度。',
      };
    }

    const summary = await inspectSaveBytes(bytes);
    if (!summary.ok) {
      return { ok: false, error: `修改后存档校验未通过，已放弃写入：${summary.error}` };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-modifier', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(bytes, summary, `modifier:${label}`);
    emit('modified', { label, summary, backupCreated, size: bytes.byteLength, sha256: summary.sha256 });
    return {
      ok: true,
      label,
      summary,
      backupCreated,
      size: bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  return {
    init,
    getStorageInfo,
    getStatus,
    getPrimaryBytes,
    setWriteBlocked,
    handleApiRequest,
    inspectFileBytes,
    importBytes,
    importSelectedSlots,
    saveModifiedBytes,
    exportPrimary,
    createBackup,
    listBackups,
    getBackupBytes,
    restoreBackup,
    downloadBackup,
    deleteBackup,
    exportAllBackupsBundle,
    clearPrimary,
  };
}
