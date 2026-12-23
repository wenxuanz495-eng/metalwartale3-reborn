// M2 官方存档管理与历史备份保险箱 UI 弹窗
// 全部使用页面内确认条（不调用 window.confirm / window.alert），全中文通俗文案。

const SAVE_UI_STYLE_ID = 'mwt-save-ui-styles';

function formatBytesHuman(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatTimeShort(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function describeStorageEngine(engine) {
  if (engine === 'indexeddb+mirror') return '本地浏览器保险箱（双保险镜像）';
  if (engine === 'indexeddb') return '本地浏览器保险箱（IndexedDB）';
  if (engine === 'localstorage') return '本地浏览器兼容存储（localStorage）';
  return '临时内存模式（刷新后丢失，请及时导出）';
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectSaveUiStyles() {
  if (document.getElementById(SAVE_UI_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SAVE_UI_STYLE_ID;
  style.textContent = `
    .mwt-save-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(6, 10, 16, 0.78);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-save-backdrop[hidden] { display: none; }
    .mwt-save-dialog {
      width: min(760px, 100%);
      max-height: min(88dvh, 820px);
      display: flex;
      flex-direction: column;
      background: #101924;
      color: #d6e2ec;
      border: 1px solid #30455c;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-save-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-save-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-save-header h2 b { color: #ff9d50; }
    .mwt-save-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-save-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-save-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-save-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: rgba(255, 157, 80, 0.14);
      border: 1px solid #ff9d50;
      color: #ffd7b5;
    }
    .mwt-save-banner[hidden] { display: none; }
    .mwt-save-toast {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      border: 1px solid #35526f;
      background: #162434;
      color: #cde3f7;
    }
    .mwt-save-toast[hidden] { display: none; }
    .mwt-save-toast[data-tone="ok"] {
      background: rgba(34, 153, 84, 0.16);
      border-color: #2ecc71;
      color: #b7f5cf;
    }
    .mwt-save-toast[data-tone="warn"] {
      background: rgba(243, 156, 18, 0.16);
      border-color: #f39c12;
      color: #ffe2ad;
    }
    .mwt-save-toast[data-tone="error"] {
      background: rgba(231, 76, 60, 0.18);
      border-color: #e74c3c;
      color: #ffc5bf;
    }
    .mwt-save-card {
      background: #141f2d;
      border: 1px solid #26384c;
      border-radius: 8px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mwt-save-card-title {
      font-weight: 700;
      color: #fff;
      font-size: 14px;
    }
    .mwt-save-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      background: #203144;
      color: #9dc0dd;
      border: 1px solid #334c66;
    }
    .mwt-save-pill.is-active {
      background: rgba(46, 204, 113, 0.16);
      color: #9bf3bd;
      border-color: #2ecc71;
    }
    .mwt-save-pill.is-protect {
      background: rgba(255, 157, 80, 0.15);
      color: #ffbe88;
      border-color: #c9793a;
    }
    .mwt-save-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      font-size: 12.5px;
      color: #8fa3b4;
    }
    .mwt-save-slots {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-slot {
      padding: 6px 10px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #283a4e;
      font-size: 12.5px;
      color: #d7e4ef;
    }
    .mwt-save-slot strong { color: #ff9d50; }
    .mwt-save-tip {
      font-size: 12px;
      color: #8ea5b9;
      background: #0d1520;
      border-left: 3px solid #446484;
      padding: 8px 10px;
      border-radius: 4px;
    }
    .mwt-save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-btn {
      background: #243242;
      color: #fff;
      border: 1px solid #425a74;
      padding: 7px 13px;
      border-radius: 6px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-save-btn:hover:not(:disabled) { border-color: #ff9d50; background: #2c3d50; }
    .mwt-save-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-save-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      color: #fff;
      font-weight: 600;
    }
    .mwt-save-btn.is-primary:hover:not(:disabled) { background: #e88337; }
    .mwt-save-btn.is-danger {
      background: #3b2024;
      border-color: #8c3d44;
      color: #ffb8bd;
    }
    .mwt-save-btn.is-danger:hover:not(:disabled) { border-color: #e74c3c; background: #52282d; }
    .mwt-save-btn.is-sm { padding: 4px 9px; font-size: 12px; }
    .mwt-save-confirm-box {
      padding: 12px;
      border-radius: 7px;
      background: #1a2433;
      border: 1px solid #c9793a;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-confirm-box[hidden] { display: none; }
    .mwt-save-backup-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mwt-save-backup-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #243547;
    }
    .mwt-save-backup-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1 1 280px;
    }
    .mwt-save-backup-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .mwt-save-backup-sub {
      font-size: 12px;
      color: #8fa3b4;
      word-break: break-word;
    }
    .mwt-save-empty {
      padding: 18px 12px;
      text-align: center;
      color: #7f95a9;
      font-size: 13px;
      background: #0e1620;
      border: 1px dashed #2b3e52;
      border-radius: 7px;
    }
  `;
  document.head.append(style);
}

export function mountSaveUI({ button, saveManager, statusEl, onRequestReload } = {}) {
  injectSaveUiStyles();
  const reloadFn = typeof onRequestReload === 'function' ? onRequestReload : () => location.reload();

  if (button) {
    button.disabled = false;
    button.title = '打开官方存档管理与备份保险箱';
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'mwt-save-modal';
  backdrop.className = 'mwt-save-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="mwt-save-dialog" role="dialog" aria-modal="true" aria-label="存档管理与备份保险箱">
      <div class="mwt-save-header">
        <h2>官方存档管理 <b>· 备份保险箱</b></h2>
        <button type="button" class="mwt-save-close" data-action="close">关闭 (Esc)</button>
      </div>
      <div class="mwt-save-body">
        <div id="mwt-save-reload-banner" class="mwt-save-banner" hidden>
          <span>存档已更新！点击右侧按钮刷新页面，游戏将立刻载入最新存档。</span>
          <button type="button" class="mwt-save-btn is-primary" data-action="reload-now">立即刷新并载入</button>
        </div>
        <div id="mwt-save-toast" class="mwt-save-toast" hidden></div>

        <section id="mwt-save-current" class="mwt-save-card"></section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title">快捷操作（与端游 game_save.bin 100% 互通）</span>
          </div>
          <div class="mwt-save-actions">
            <button type="button" class="mwt-save-btn is-primary" data-action="export">导出 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="import">导入 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="backup-now">立即手动备份</button>
            <button type="button" class="mwt-save-btn" data-action="export-vault">打包下载全部备份</button>
            <button type="button" class="mwt-save-btn is-danger" data-action="clear-primary">重置为初始空档</button>
          </div>
          <input type="file" id="mwt-save-file-input" accept=".bin,application/octet-stream,*/*" hidden>

          <div id="mwt-save-import-preview" class="mwt-save-confirm-box" hidden></div>
          <div id="mwt-save-inline-confirm" class="mwt-save-confirm-box" hidden></div>
        </section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title" id="mwt-save-backups-title">历史备份保险箱</span>
            <span class="mwt-save-pill">每次导入 / 回滚 / 清空前自动保护</span>
          </div>
          <div id="mwt-save-backups" class="mwt-save-backup-list"></div>
        </section>
      </div>
    </div>
  `;
  document.body.append(backdrop);

  const reloadBanner = backdrop.querySelector('#mwt-save-reload-banner');
  const toastEl = backdrop.querySelector('#mwt-save-toast');
  const currentEl = backdrop.querySelector('#mwt-save-current');
  const fileInput = backdrop.querySelector('#mwt-save-file-input');
  const importPreviewEl = backdrop.querySelector('#mwt-save-import-preview');
  const inlineConfirmEl = backdrop.querySelector('#mwt-save-inline-confirm');
  const backupsTitleEl = backdrop.querySelector('#mwt-save-backups-title');
  const backupsEl = backdrop.querySelector('#mwt-save-backups');

  let pendingImport = null; // { filename, bytes, summary }
  let pendingConfirm = null; // { type: 'clear' | 'restore' | 'delete', backupId?, label }

  function showToast(message, tone = 'ok') {
    toastEl.dataset.tone = tone;
    toastEl.textContent = message;
    toastEl.hidden = false;
  }

  function clearToast() {
    toastEl.hidden = true;
    toastEl.textContent = '';
  }

  function hideConfirmPanels() {
    pendingImport = null;
    pendingConfirm = null;
    importPreviewEl.hidden = true;
    importPreviewEl.innerHTML = '';
    inlineConfirmEl.hidden = true;
    inlineConfirmEl.innerHTML = '';
  }

  function renderSlotsHtml(summary) {
    const slots = summary?.slots || [];
    if (!slots.length) {
      return '<div class="mwt-save-slot">当前暂无已创建的角色（完成新手教程并存档后会自动显示）</div>';
    }
    return slots
      .map(
        s =>
          `<div class="mwt-save-slot">槽位 ${s.index + 1} · <strong>${escapeHtml(s.playerName)}</strong> · Lv.${s.level}` +
          (s.datetime ? ` · ${escapeHtml(s.datetime)}` : '') +
          '</div>',
      )
      .join('');
  }

  async function render() {
    const [status, backups] = await Promise.all([
      saveManager.getStatus(),
      saveManager.listBackups(),
    ]);

    const hasPrimary = status.hasPrimary;
    const meta = status.primaryMeta;
    const summary = meta?.summary;

    currentEl.innerHTML = `
      <div class="mwt-save-card-head">
        <span class="mwt-save-card-title">当前游戏存档状态</span>
        <span class="mwt-save-pill ${hasPrimary ? 'is-active' : ''}">${hasPrimary ? '已保存进度' : '初始空档'}</span>
      </div>
      <div class="mwt-save-meta">
        <span>存储位置：${escapeHtml(describeStorageEngine(status.storage.engine))}</span>
        <span>文件大小：${hasPrimary ? formatBytesHuman(meta.size) : '尚未生成'}</span>
        <span>最近保存：${hasPrimary ? formatDateTime(meta.updatedAt) : '暂无'}</span>
        ${hasPrimary && meta.sha256 ? `<span>校验前缀：<code>${meta.sha256.slice(0, 12)}</code></span>` : ''}
      </div>
      <div class="mwt-save-slots">${renderSlotsHtml(summary)}</div>
      <div class="mwt-save-tip">
        提示：游戏内保存进度时会自动存入当前浏览器的本地保险箱；如果你要更换电脑、换浏览器、移动 HTML 文件位置或清理浏览器数据，请先点「导出 game_save.bin」备份到电脑文件夹。
      </div>
    `;

    const exportBtn = backdrop.querySelector('[data-action="export"]');
    const backupBtn = backdrop.querySelector('[data-action="backup-now"]');
    const clearBtn = backdrop.querySelector('[data-action="clear-primary"]');
    const vaultBtn = backdrop.querySelector('[data-action="export-vault"]');
    if (exportBtn) exportBtn.disabled = !hasPrimary;
    if (backupBtn) backupBtn.disabled = !hasPrimary;
    if (clearBtn) clearBtn.disabled = !hasPrimary;
    if (vaultBtn) vaultBtn.disabled = !hasPrimary && backups.length === 0;

    backupsTitleEl.textContent = `历史备份保险箱（${backups.length} / ${status.maxBackups} 份）`;

    if (!backups.length) {
      backupsEl.innerHTML = '<div class="mwt-save-empty">还没有历史备份。你每次自动存盘、手动备份，或在导入/回滚存档前，系统都会在这里自动留一份恢复点。</div>';
    } else {
      backupsEl.innerHTML = backups
        .map(b => {
          const isProtect = b.reason !== 'auto-save';
          const summaryText = b.summary?.summaryText || '有效存档';
          return `
            <div class="mwt-save-backup-item" data-backup-row="${escapeHtml(b.id)}">
              <div class="mwt-save-backup-info">
                <div class="mwt-save-backup-top">
                  <span class="mwt-save-pill ${isProtect ? 'is-protect' : ''}">${escapeHtml(b.reasonLabel)}</span>
                  <strong>${formatDateTime(b.createdAt)}</strong>
                  <span>${formatBytesHuman(b.size)}</span>
                </div>
                <div class="mwt-save-backup-sub">${escapeHtml(summaryText)} · 校验 ${escapeHtml((b.sha256 || '').slice(0, 10))}</div>
              </div>
              <div class="mwt-save-actions">
                <button type="button" class="mwt-save-btn is-sm" data-action="restore" data-backup-id="${escapeHtml(b.id)}">回滚到此备份</button>
                <button type="button" class="mwt-save-btn is-sm" data-action="download-backup" data-backup-id="${escapeHtml(b.id)}">下载 .bin</button>
                <button type="button" class="mwt-save-btn is-sm is-danger" data-action="delete-backup" data-backup-id="${escapeHtml(b.id)}">删除</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  function showImportPreview(filename, bytes, summary) {
    hideConfirmPanels();
    pendingImport = { filename, bytes, summary };
    importPreviewEl.innerHTML = `
      <div><strong>准备导入存档：${escapeHtml(filename)}</strong>（${formatBytesHuman(bytes.byteLength)}）</div>
      <div class="mwt-save-slots">${renderSlotsHtml(summary)}</div>
      <div style="font-size:12.5px;color:#ffd7b5;">
        安全保障：点击确认导入前，系统会先把你当前的浏览器存档自动存成一份「导入前自动保护」恢复点，随时可以一键回滚。
      </div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn is-primary" data-action="confirm-import">确认导入并覆盖当前存档</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    importPreviewEl.hidden = false;
  }

  function showInlineConfirm(config) {
    hideConfirmPanels();
    pendingConfirm = config;
    inlineConfirmEl.innerHTML = `
      <div><strong>${escapeHtml(config.title)}</strong></div>
      <div style="font-size:12.5px;color:#ffd7b5;">${escapeHtml(config.detail)}</div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn ${config.danger ? 'is-danger' : 'is-primary'}" data-action="confirm-inline">${escapeHtml(config.confirmText)}</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    inlineConfirmEl.hidden = false;
  }

  async function open() {
    clearToast();
    hideConfirmPanels();
    backdrop.hidden = false;
    await render();
  }

  function close() {
    hideConfirmPanels();
    backdrop.hidden = true;
  }

  if (button) {
    button.addEventListener('click', () => {
      open();
    });
  }

  backdrop.addEventListener('click', async event => {
    if (event.target === backdrop) {
      close();
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'close') {
      close();
      return;
    }
    if (action === 'reload-now') {
      reloadFn();
      return;
    }
    if (action === 'cancel-confirm') {
      hideConfirmPanels();
      return;
    }
    if (action === 'export') {
      const res = await saveManager.exportPrimary();
      if (res.ok) showToast(`已导出 ${res.filename}（${formatBytesHuman(res.size)}），可直接放到端游存档目录使用。`, 'ok');
      else showToast(res.error || '导出失败', 'warn');
      return;
    }
    if (action === 'import') {
      clearToast();
      fileInput.value = '';
      fileInput.click();
      return;
    }
    if (action === 'confirm-import' && pendingImport) {
      const { filename, bytes } = pendingImport;
      const res = await saveManager.importBytes(bytes, filename);
      hideConfirmPanels();
      if (res.ok) {
        reloadBanner.hidden = false;
        showToast(
          `已成功导入 ${filename}（${res.summary.summaryText}）` +
            (res.backupCreated ? '，并已为旧进度创建恢复点。' : '。'),
          'ok',
        );
        await render();
      } else {
        showToast(`导入失败：${res.error}`, 'error');
      }
      return;
    }
    if (action === 'backup-now') {
      const res = await saveManager.createBackup('manual');
      if (res.ok) {
        showToast(`已创建手动备份（${formatDateTime(res.backup.createdAt)}）。`, 'ok');
        await render();
      } else {
        showToast(res.error || '创建备份失败', 'warn');
      }
      return;
    }
    if (action === 'export-vault') {
      const res = await saveManager.exportAllBackupsBundle();
      if (res.ok) {
        showToast(`已打包下载 ${res.filename}（含 ${res.count} 份历史备份${res.primaryIncluded ? '与当前主存档' : ''}）。`, 'ok');
      } else {
        showToast(res.error || '打包导出失败', 'warn');
      }
      return;
    }
    if (action === 'clear-primary') {
      showInlineConfirm({
        type: 'clear',
        title: '确认重置为初始空档？',
        detail: '重置后当前进度会恢复为新号，但历史备份保险箱不会被删除，且系统会先为当前进度拍一份「清空前自动保护」恢复点。',
        confirmText: '确认重置',
        danger: true,
      });
      return;
    }
    if (action === 'restore') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'restore',
        backupId: id,
        title: '确认回滚到这份历史备份？',
        detail: '回滚前系统会先把当前进度存成一份「回滚前自动保护」恢复点，回滚后点击刷新即可载入该备份。',
        confirmText: '确认回滚',
        danger: false,
      });
      return;
    }
    if (action === 'download-backup') {
      const id = target.dataset.backupId;
      const res = await saveManager.downloadBackup(id);
      if (res.ok) showToast(`已下载备份 ${res.filename}（改名为 game_save.bin 即可直接给端游使用）。`, 'ok');
      else showToast(res.error || '下载失败', 'error');
      return;
    }
    if (action === 'delete-backup') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'delete',
        backupId: id,
        title: '确认删除这条历史备份？',
        detail: '删除后仅移除这一条历史记录，不影响当前正在游玩的主存档。',
        confirmText: '确认删除',
        danger: true,
      });
      return;
    }
    if (action === 'confirm-inline' && pendingConfirm) {
      const job = pendingConfirm;
      hideConfirmPanels();
      if (job.type === 'clear') {
        const res = await saveManager.clearPrimary();
        if (res.ok) {
          reloadBanner.hidden = false;
          showToast('已重置为初始空档，旧进度已自动存入历史备份保险箱。', 'ok');
          await render();
        }
      } else if (job.type === 'restore') {
        const res = await saveManager.restoreBackup(job.backupId);
        if (res.ok) {
          reloadBanner.hidden = false;
          showToast(`已回滚到历史备份（${res.summary.summaryText}），请点击上方按钮刷新生效。`, 'ok');
          await render();
        } else {
          showToast(res.error || '回滚失败', 'error');
        }
      } else if (job.type === 'delete') {
        const res = await saveManager.deleteBackup(job.backupId);
        if (res.ok) {
          showToast('已删除该条历史备份。', 'ok');
          await render();
        }
      }
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const checked = await saveManager.inspectFileBytes(bytes);
      if (!checked.ok) {
        hideConfirmPanels();
        showToast(`文件校验未通过，已拦截（未修改现有存档）：${checked.error}`, 'error');
        return;
      }
      clearToast();
      showImportPreview(file.name, bytes, checked);
    } catch (err) {
      showToast(`读取文件失败：${err?.message || err}`, 'error');
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !backdrop.hidden) {
      close();
    }
  });

  function handleSaveEvent(evt) {
    if (!evt) return;
    if (evt.type === 'saved' && statusEl && !String(statusEl.textContent || '').startsWith('错误：')) {
      const roles = evt.summary?.activeRoleCount ?? 0;
      statusEl.textContent = `已自动存档（${formatTimeShort()} · ${roles} 个角色）`;
    } else if (evt.type === 'rejected' && statusEl) {
      statusEl.textContent = `存档保护拦截：${evt.error || '数据异常'}`;
    } else if (evt.type === 'storage-warning' && statusEl) {
      statusEl.textContent = evt.message;
    }
    if (!backdrop.hidden) {
      render().catch(() => {});
    }
  }

  return {
    open,
    close,
    refresh: render,
    handleSaveEvent,
    modalEl: backdrop,
  };
}
