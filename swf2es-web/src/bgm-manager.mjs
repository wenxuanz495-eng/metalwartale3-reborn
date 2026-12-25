// 纯离线 /api/bgm/* 本地音乐后端 + 轻量「玩家曲库管理」导入弹窗。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_BGM_ / mwtBgm 前缀，仅导出工厂 createBgmManager。

const MWT_BGM_DB_NAME = 'mwt3-bgm-library-v1';
const MWT_BGM_DB_VERSION = 1;
const MWT_BGM_STORE_NAME = 'tracks';
const MWT_BGM_UI_STYLE_ID = 'mwt-bgm-ui-styles';
const MWT_BGM_MODAL_ID = 'mwt-bgm-modal';
const MWT_BGM_PERSIST_HINT = '当前环境不支持本地持久化，刷新后需重新导入';

function mwtBgmDefaultTrack(id, title, context, defaultMain, defaultBattle, mainOrder, battleOrder) {
  return {
    id,
    title,
    group: '默认推荐',
    context,
    default_main: defaultMain,
    default_battle: defaultBattle,
    main_order: mainOrder,
    battle_order: battleOrder,
    file: `${id}.mp3`,
    aliases: [`${id}.mp3`],
  };
}

const MWT_BGM_DEFAULT_TRACKS = [
  mwtBgmDefaultTrack('Finding_the_Balance', 'Finding the Balance', 'main', true, false, 1, 0),
  mwtBgmDefaultTrack('Decisions', 'Decisions', 'main', true, false, 2, 0),
  mwtBgmDefaultTrack('One_Sly_Move', 'One Sly Move', 'main', true, false, 3, 0),
  mwtBgmDefaultTrack('Presenterator', 'Presenterator', 'main', true, false, 4, 0),
  mwtBgmDefaultTrack('Shiny_Tech', 'Shiny Tech', 'both', true, true, 5, 1),
  mwtBgmDefaultTrack('Cut_and_Run', 'Cut and Run', 'battle', false, true, 0, 2),
  mwtBgmDefaultTrack('Junkyard_Tribe', 'Junkyard Tribe', 'battle', false, true, 0, 3),
  mwtBgmDefaultTrack('Latin_Industries', 'Latin Industries', 'battle', false, true, 0, 4),
  mwtBgmDefaultTrack('Rocket', 'Rocket', 'battle', false, true, 0, 5),
  mwtBgmDefaultTrack('Smash_Sketch', 'Smash Sketch', 'battle', false, true, 0, 6),
];

const MWT_BGM_UI_CSS = `
  .mwt-bgm-modal {
    position: fixed;
    inset: 0;
    z-index: 2147482650;
    background: rgba(4, 8, 14, 0.82);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 14px;
    color: #d6e2ec;
    font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
  }
  .mwt-bgm-modal[hidden] { display: none; }
  .mwt-bgm-dialog {
    width: min(680px, 100%);
    max-height: min(92dvh, 820px);
    display: flex;
    flex-direction: column;
    background: #0d1622;
    color: #d6e2ec;
    border: 1px solid #2f4a63;
    border-radius: 12px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(56, 242, 255, 0.08) inset;
    overflow: hidden;
  }
  .mwt-bgm-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 13px 18px;
    background: linear-gradient(90deg, #112132, #0f1a27);
    border-bottom: 1px solid #22384d;
  }
  .mwt-bgm-header h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #fff;
  }
  .mwt-bgm-header h2 b { color: #38f2ff; }
  .mwt-bgm-close {
    background: #202d3c;
    color: #c3d2de;
    border: 1px solid #3b5067;
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }
  .mwt-bgm-close:hover { border-color: #38f2ff; color: #fff; }
  .mwt-bgm-body {
    padding: 14px 18px 18px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .mwt-bgm-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .mwt-bgm-btn {
    background: #202d3c;
    color: #c3d2de;
    border: 1px solid #3b5067;
    border-radius: 6px;
    padding: 7px 12px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }
  .mwt-bgm-btn:hover:not(:disabled) { border-color: #38f2ff; color: #fff; }
  .mwt-bgm-btn:disabled { opacity: .45; cursor: not-allowed; }
  .mwt-bgm-btn.is-primary {
    background: #ff9d50;
    color: #101820;
    border-color: #ff9d50;
    font-weight: 700;
  }
  .mwt-bgm-btn.is-primary:hover:not(:disabled) { background: #ffb06c; border-color: #ffb06c; color: #101820; }
  .mwt-bgm-btn.is-danger { border-color: #6b3a3a; color: #ffb3b3; }
  .mwt-bgm-btn.is-danger:hover:not(:disabled) { border-color: #ff6b6b; color: #fff; }
  .mwt-bgm-hint {
    padding: 9px 11px;
    border-radius: 8px;
    background: #132334;
    border: 1px solid #2b455e;
    color: #8fa3b6;
    font-size: 12px;
  }
  .mwt-bgm-warning {
    padding: 9px 11px;
    border-radius: 8px;
    background: rgba(255, 157, 80, 0.14);
    border: 1px solid #ff9d50;
    color: #ffd7b5;
    font-size: 12px;
  }
  .mwt-bgm-warning[hidden] { display: none; }
  .mwt-bgm-status {
    padding: 8px 11px;
    border-radius: 7px;
    font-size: 12px;
    border: 1px solid #35526f;
    background: #162434;
    color: #b7f5cf;
  }
  .mwt-bgm-status[hidden] { display: none; }
  .mwt-bgm-status[data-tone="warn"] {
    background: rgba(243, 156, 18, 0.16);
    border-color: #f39c12;
    color: #ffe2ad;
  }
  .mwt-bgm-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 120px;
  }
  .mwt-bgm-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    background: #12202f;
    border: 1px solid #263d53;
    border-radius: 8px;
  }
  .mwt-bgm-row-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .mwt-bgm-row-title {
    color: #eaf4fc;
    font-size: 13.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mwt-bgm-row-meta {
    color: #8fa3b6;
    font-size: 11.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mwt-bgm-row-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
  .mwt-bgm-empty {
    padding: 26px 14px;
    text-align: center;
    color: #8fa3b6;
    font-size: 13px;
    background: #101c29;
    border: 1px dashed #2b455e;
    border-radius: 8px;
  }
`;

function mwtBgmMetaFromTrack(track) {
  const meta = {
    id: String(track.id),
    title: String(track.title || track.id),
    group: String(track.group || ''),
    context: String(track.context || ''),
    default_main: Boolean(track.default_main),
    default_battle: Boolean(track.default_battle),
    main_order: Number(track.main_order) || 0,
    battle_order: Number(track.battle_order) || 0,
    aliases: Array.isArray(track.aliases) ? track.aliases.map(String) : [],
  };
  if (track.file != null) meta.file = String(track.file);
  if (track.fileName != null) meta.fileName = String(track.fileName);
  if (track.mimeType != null) meta.mimeType = String(track.mimeType);
  if (track.size != null) meta.size = Number(track.size) || 0;
  if (track.createdAt != null) meta.createdAt = Number(track.createdAt) || 0;
  return meta;
}

function mwtBgmIndexedDbSupported() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB != null;
  } catch {
    return false;
  }
}

function mwtBgmOpenDb() {
  return new Promise((resolve, reject) => {
    if (!mwtBgmIndexedDbSupported()) {
      reject(new Error('indexeddb unavailable'));
      return;
    }
    let request = null;
    try {
      request = indexedDB.open(MWT_BGM_DB_NAME, MWT_BGM_DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { request.result?.close?.(); } catch {}
      reject(new Error('indexeddb open timeout'));
    }, 2000);
    request.onupgradeneeded = () => {
      try {
        const db = request.result;
        if (db && !db.objectStoreNames.contains(MWT_BGM_STORE_NAME)) {
          db.createObjectStore(MWT_BGM_STORE_NAME, { keyPath: 'id' });
        }
      } catch {}
    };
    request.onsuccess = () => {
      if (settled) {
        try { request.result?.close?.(); } catch {}
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(request.error || new Error('indexeddb open error'));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('indexeddb blocked'));
    };
  });
}

function mwtBgmIdbReadAll(db) {
  return new Promise((resolve, reject) => {
    let tx = null;
    try {
      tx = db.transaction(MWT_BGM_STORE_NAME, 'readonly');
    } catch (err) {
      reject(err);
      return;
    }
    const store = tx.objectStore(MWT_BGM_STORE_NAME);
    const out = [];
    let request = null;
    try {
      if (typeof store.getAll === 'function') {
        request = store.getAll();
        request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
        request.onerror = () => reject(request.error || new Error('indexeddb getAll failed'));
      } else {
        request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            out.push(cursor.value);
            cursor.continue();
          } else {
            resolve(out);
          }
        };
        request.onerror = () => reject(request.error || new Error('indexeddb cursor failed'));
      }
    } catch (err) {
      reject(err);
      return;
    }
    tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb transaction aborted'));
  });
}

function mwtBgmIdbRunTransaction(db, mode, action) {
  return new Promise((resolve, reject) => {
    let tx = null;
    try {
      tx = db.transaction(MWT_BGM_STORE_NAME, mode);
    } catch (err) {
      reject(err);
      return;
    }
    try {
      action(tx.objectStore(MWT_BGM_STORE_NAME));
    } catch (err) {
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb transaction aborted'));
  });
}

function mwtBgmNormalizePlayerRecord(record) {
  if (!record || !record.id) return null;
  return {
    id: String(record.id),
    title: String(record.title || record.fileName || record.id),
    group: '玩家导入',
    context: 'player',
    default_main: false,
    default_battle: false,
    main_order: 0,
    battle_order: 0,
    aliases: Array.isArray(record.aliases) ? record.aliases.map(String) : [],
    fileName: String(record.fileName || ''),
    mimeType: String(record.mimeType || (record.blob && record.blob.type) || 'audio/mpeg'),
    size: Number(record.size) || 0,
    createdAt: Number(record.createdAt) || 0,
    blob: record.blob || null,
  };
}

function mwtBgmGuessMimeType(fileName) {
  const name = String(fileName || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot) : '';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.ogg' || ext === '.oga') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a' || ext === '.mp4' || ext === '.aac') return 'audio/mp4';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.opus') return 'audio/ogg';
  return 'audio/mpeg';
}

function mwtBgmIsAudioFile(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('audio/')) return true;
  const name = String(file.name || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot) : '';
  return ['.mp3', '.ogg', '.oga', '.wav', '.m4a', '.mp4', '.flac', '.aac', '.opus'].includes(ext);
}

function mwtBgmTitleFromFileName(fileName) {
  const raw = String(fileName || '').trim();
  if (!raw) return '未命名歌曲';
  const dot = raw.lastIndexOf('.');
  const base = dot > 0 ? raw.slice(0, dot) : raw;
  return base.trim() || raw;
}

function mwtBgmFormatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0.00 MiB';
  return `${(n / 1024 / 1024).toFixed(2)} MiB`;
}

function mwtBgmEscapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mwtBgmEnsureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(MWT_BGM_UI_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_BGM_UI_STYLE_ID;
  style.textContent = MWT_BGM_UI_CSS;
  (document.head || document.documentElement)?.append(style);
}

function mwtBgmExtractQuery(requestUrl, apiPath) {
  const sources = [requestUrl, apiPath];
  for (const source of sources) {
    const text = String(source == null ? '' : source);
    const q = text.indexOf('?');
    if (q < 0) continue;
    try {
      return new URLSearchParams(text.slice(q + 1));
    } catch {}
  }
  try {
    return new URLSearchParams();
  } catch {
    return { get: () => null };
  }
}

function mwtBgmNormalizeMode(rawMode) {
  const mode = String(rawMode == null ? 'sequence' : rawMode).trim().toLowerCase();
  if (mode === 'random') return 'random';
  if (mode === 'single') return 'single';
  return 'sequence';
}

function mwtBgmParseTrackIds(raw, findTrack) {
  if (raw == null) return [];
  const out = [];
  for (const part of String(raw).split(',')) {
    const key = part.trim();
    if (!key) continue;
    const track = typeof findTrack === 'function' ? findTrack(key) : null;
    if (!track) continue;
    const id = String(track.id);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function createBgmManager(options = {}) {
  const readDefaultTrackBlob = typeof options.readDefaultTrackBlob === 'function'
    ? options.readDefaultTrackBlob
    : async rel => {
        const res = await fetch(rel);
        if (!res.ok) throw new Error('missing ' + rel);
        return res.blob();
      };

  const defaultTracks = MWT_BGM_DEFAULT_TRACKS.map(track => ({
    ...track,
    aliases: track.aliases.slice(),
  }));
  const playerTracks = new Map();
  const objectUrls = new Map();
  let dbPromise = null;
  let dbOpenFailed = false;
  let persistenceAvailable = mwtBgmIndexedDbSupported();
  let playerLoadPromise = null;
  let playerLoaded = false;
  let currentTrackId = '';
  let singleLoop = false;
  let playToken = 0;
  let lastOrderedSeq = 0;
  let pendingAutoplayRetry = false;
  const playlist = {
    context: '',
    mode: 'sequence',
    trackIds: [],
    index: -1,
  };

  mwtBgmEnsureStyles();

  // HTML5 音频播放器（挂在 document.body 下，stability-guard 会按 audio 标签联动后台静音）。
  const audio = document.createElement('audio');
  audio.setAttribute('data-mwt-bgm-audio', '');
  audio.preload = 'auto';
  audio.style.display = 'none';
  const mountAudio = () => {
    try {
      if (document.body && !audio.isConnected) document.body.append(audio);
    } catch {}
  };
  if (document.body) mountAudio();
  else window.addEventListener('DOMContentLoaded', mountAudio, { once: true });

  audio.addEventListener('ended', () => {
    handleEnded();
  });
  audio.addEventListener('error', () => {
    // 曲目损坏或缺失时静默失败，保持壳层稳定。
  });

  function allTracks() {
    return defaultTracks.concat(Array.from(playerTracks.values()));
  }

  function findTrack(rawKey) {
    const key = String(rawKey == null ? '' : rawKey).trim();
    if (!key) return null;
    for (const track of defaultTracks) {
      if (track.id === key) return track;
      if (Array.isArray(track.aliases) && track.aliases.includes(key)) return track;
    }
    const direct = playerTracks.get(key);
    if (direct) return direct;
    for (const track of playerTracks.values()) {
      if (Array.isArray(track.aliases) && track.aliases.includes(key)) return track;
    }
    return null;
  }

  function getDb() {
    if (!mwtBgmIndexedDbSupported() || dbOpenFailed) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = mwtBgmOpenDb().then(
        db => {
          persistenceAvailable = true;
          return db;
        },
        () => {
          dbOpenFailed = true;
          persistenceAvailable = false;
          return null;
        },
      );
    }
    return dbPromise;
  }

  function revokeObjectUrl(id) {
    const url = objectUrls.get(id);
    if (!url) return;
    try { URL.revokeObjectURL(url); } catch {}
    objectUrls.delete(id);
  }

  async function getTrackUrl(track) {
    if (!track) throw new Error('missing track');
    const id = String(track.id);
    const cached = objectUrls.get(id);
    if (cached) return cached;
    let blob = null;
    if (track.context === 'player' || id.startsWith('player:')) {
      const record = playerTracks.get(id) || track;
      blob = record && record.blob ? record.blob : null;
      if (!blob) throw new Error('missing player track blob: ' + id);
    } else {
      const rel = 'bgm/default/' + String(track.file || `${id}.mp3`);
      blob = await readDefaultTrackBlob(rel);
      if (!blob) throw new Error('missing ' + rel);
    }
    const url = URL.createObjectURL(blob);
    objectUrls.set(id, url);
    return url;
  }

  function isPlayingNow() {
    return !audio.paused && !audio.ended && Boolean(currentTrackId);
  }

  function bindGestureResume() {
    if (bindGestureResume.bound) return;
    bindGestureResume.bound = true;
    const retry = () => {
      if (!pendingAutoplayRetry || !currentTrackId) return;
      pendingAutoplayRetry = false;
      if (audio.paused && !audio.ended) safePlay(playToken);
    };
    window.addEventListener('pointerdown', retry, true);
    window.addEventListener('keydown', retry, true);
  }

  function safePlay(token) {
    if (token != null && token !== playToken) return Promise.resolve(false);
    let result = null;
    try {
      result = audio.play();
    } catch {
      if (token == null || token === playToken) {
        pendingAutoplayRetry = true;
        bindGestureResume();
      }
      return Promise.resolve(false);
    }
    if (!result || typeof result.then !== 'function') {
      pendingAutoplayRetry = false;
      return Promise.resolve(true);
    }
    return result.then(
      () => {
        if (token == null || token === playToken) pendingAutoplayRetry = false;
        return true;
      },
      err => {
        if (token != null && token !== playToken) return false;
        if (err && err.name === 'AbortError') return false;
        pendingAutoplayRetry = true;
        bindGestureResume();
        return false;
      },
    );
  }

  async function playTrack(track, playOptions = {}) {
    if (!track) return false;
    const token = playOptions.token != null ? playOptions.token : ++playToken;
    if (token !== playToken) return false;
    currentTrackId = String(track.id);
    singleLoop = Boolean(playOptions.single);
    pendingAutoplayRetry = false;
    let url = '';
    try {
      url = await getTrackUrl(track);
    } catch (err) {
      if (token === playToken) currentTrackId = '';
      try { console.warn('[MWT-BGM] 无法加载曲目：', track.id, err); } catch {}
      return false;
    }
    if (token !== playToken) return false;
    try {
      audio.src = url;
      audio.load();
    } catch {}
    return safePlay(token);
  }

  function playPlaylistIndex(index) {
    const ids = playlist.trackIds;
    if (!ids.length) return Promise.resolve(false);
    const len = ids.length;
    const safeIndex = ((Number(index) % len) + len) % len;
    const track = findTrack(ids[safeIndex]);
    if (!track) return Promise.resolve(false);
    playlist.index = safeIndex;
    singleLoop = false;
    const token = ++playToken;
    return playTrack(track, { single: false, token });
  }

  function pickRandomPlaylistIndex(avoidCurrent) {
    const ids = playlist.trackIds;
    const len = ids.length;
    if (len <= 0) return -1;
    if (len === 1) return 0;
    let current = playlist.index;
    if (current < 0 || current >= len) current = ids.indexOf(currentTrackId);
    if (!avoidCurrent || current < 0) return Math.floor(Math.random() * len);
    let next = Math.floor(Math.random() * (len - 1));
    if (next >= current) next += 1;
    return next;
  }

  function handleEnded() {
    if (!currentTrackId) return;
    if (singleLoop) {
      try { audio.currentTime = 0; } catch {}
      safePlay(playToken);
      return;
    }
    const ids = playlist.trackIds;
    if (!ids.length) {
      try { audio.currentTime = 0; } catch {}
      safePlay(playToken);
      return;
    }
    if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= ids.length) current = ids.indexOf(currentTrackId);
      playPlaylistIndex(current >= 0 ? current : 0);
      return;
    }
    let nextIndex = -1;
    if (playlist.mode === 'random') {
      nextIndex = pickRandomPlaylistIndex(true);
    } else {
      let current = playlist.index;
      if (current < 0 || current >= ids.length) current = ids.indexOf(currentTrackId);
      nextIndex = current < 0 ? 0 : (current + 1) % ids.length;
    }
    if (nextIndex >= 0) playPlaylistIndex(nextIndex);
  }

  function stopInternal(clearPlaylist = true) {
    playToken++;
    pendingAutoplayRetry = false;
    currentTrackId = '';
    singleLoop = false;
    if (clearPlaylist) {
      playlist.context = '';
      playlist.mode = 'sequence';
      playlist.trackIds = [];
      playlist.index = -1;
    }
    try { audio.pause(); } catch {}
    try {
      audio.removeAttribute('src');
      audio.load();
    } catch {}
  }

  async function restartCurrentIfAny() {
    if (!currentTrackId) return false;
    const track = findTrack(currentTrackId);
    if (!track) return false;
    const token = ++playToken;
    return playTrack(track, { single: singleLoop, token });
  }

  function tvGetStatus() {
    return {
      ready: true,
      playing: !audio.paused && !audio.ended && Boolean(currentTrackId),
      paused: Boolean(audio.paused),
      label: currentTrackId || '',
      position: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    };
  }

  function acceptOrderedSeq(parameters) {
    const raw = parameters && typeof parameters.get === 'function' ? parameters.get('seq') : null;
    if (raw == null || raw === '') return true;
    const seq = Number(raw);
    if (!Number.isFinite(seq)) return true;
    if (seq < lastOrderedSeq) return false;
    lastOrderedSeq = seq;
    return true;
  }

  async function startPlaylist(parameters) {
    const context = String(parameters.get('context') || 'main');
    const mode = mwtBgmNormalizeMode(parameters.get('mode'));
    const trackIds = mwtBgmParseTrackIds(parameters.get('tracks'), findTrack);
    const forceRaw = String(parameters.get('force') || '');
    const force = /^(1|true|yes)$/i.test(forceRaw);
    const wasPlaying = isPlayingNow();
    const previousCurrent = currentTrackId;
    playlist.context = context;
    playlist.mode = mode;
    playlist.trackIds = trackIds;
    if (!trackIds.length) {
      stopInternal(true);
      return;
    }
    const previousIndex = previousCurrent ? trackIds.indexOf(previousCurrent) : -1;
    const shouldSwitch = force || !wasPlaying || previousIndex < 0;
    if (!shouldSwitch) {
      playlist.index = previousIndex;
      singleLoop = false;
      return;
    }
    singleLoop = false;
    let startIndex = 0;
    if (mode === 'random') {
      startIndex = Math.floor(Math.random() * trackIds.length);
    } else if (!force && previousIndex >= 0) {
      startIndex = previousIndex;
    }
    await playPlaylistIndex(startIndex);
  }

  async function updatePlaylist(parameters) {
    const context = String(parameters.get('context') || playlist.context || 'main');
    const mode = mwtBgmNormalizeMode(parameters.get('mode'));
    const trackIds = mwtBgmParseTrackIds(parameters.get('tracks'), findTrack);
    if (!trackIds.length) {
      stopInternal(true);
      return;
    }
    playlist.context = context;
    playlist.mode = mode;
    playlist.trackIds = trackIds;
    const index = currentTrackId ? trackIds.indexOf(currentTrackId) : -1;
    if (index >= 0) {
      playlist.index = index;
      singleLoop = false;
    } else {
      playlist.index = -1;
    }
  }

  async function nextTrack() {
    if (!playlist.trackIds.length) {
      await restartCurrentIfAny();
      return;
    }
    let nextIndex = 0;
    if (playlist.mode === 'random') {
      nextIndex = pickRandomPlaylistIndex(true);
    } else if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      nextIndex = current >= 0 ? current : 0;
    } else {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      nextIndex = current < 0 ? 0 : (current + 1) % playlist.trackIds.length;
    }
    await playPlaylistIndex(nextIndex);
  }

  async function previousTrack() {
    if (!playlist.trackIds.length) {
      await restartCurrentIfAny();
      return;
    }
    let previousIndex = 0;
    if (playlist.mode === 'random') {
      previousIndex = pickRandomPlaylistIndex(true);
    } else if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      previousIndex = current >= 0 ? current : 0;
    } else {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      previousIndex = current < 0 ? playlist.trackIds.length - 1 : (current - 1 + playlist.trackIds.length) % playlist.trackIds.length;
    }
    await playPlaylistIndex(previousIndex);
  }

  function getCatalogMetadata() {
    return allTracks().map(mwtBgmMetaFromTrack);
  }

  async function ensurePlayerLibraryLoaded() {
    if (!playerLoadPromise) playerLoadPromise = loadPlayerLibrary();
    return playerLoadPromise;
  }

  async function loadPlayerLibrary() {
    if (!mwtBgmIndexedDbSupported()) {
      persistenceAvailable = false;
      dbOpenFailed = true;
      playerLoaded = true;
      renderLibraryList();
      return;
    }
    const db = await getDb();
    if (!db) {
      persistenceAvailable = false;
      playerLoaded = true;
      renderLibraryList();
      return;
    }
    try {
      const records = await mwtBgmIdbReadAll(db);
      for (const raw of records) {
        const record = mwtBgmNormalizePlayerRecord(raw);
        if (record && !playerTracks.has(record.id)) playerTracks.set(record.id, record);
      }
      persistenceAvailable = true;
    } catch {
      persistenceAvailable = false;
    }
    playerLoaded = true;
    renderLibraryList();
  }

  // ---- 玩家曲库管理弹窗 ----
  const modalEl = document.createElement('div');
  modalEl.id = MWT_BGM_MODAL_ID;
  modalEl.className = 'mwt-bgm-modal';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-bgm-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-bgm-title">
      <div class="mwt-bgm-header">
        <h2 id="mwt-bgm-title">玩家曲库管理（<b>本地导入歌曲</b>）</h2>
        <button type="button" class="mwt-bgm-close" data-bgm-action="close">关闭</button>
      </div>
      <div class="mwt-bgm-body">
        <div class="mwt-bgm-toolbar">
          <button type="button" class="mwt-bgm-btn is-primary" data-bgm-action="import">+ 导入本地音频（支持多选 MP3/OGG/WAV/M4A）</button>
          <button type="button" class="mwt-bgm-btn is-danger" data-bgm-action="clear">清空全部导入歌曲</button>
          <input type="file" multiple accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac,.aac" data-bgm-file-input hidden>
        </div>
        <div class="mwt-bgm-hint">导入完成后关闭本窗口，在游戏内歌单界面点一次「刷新曲库」即可看到新歌并勾选加入歌单。</div>
        <div class="mwt-bgm-warning" data-bgm-persistence-warning hidden>${MWT_BGM_PERSIST_HINT}</div>
        <div class="mwt-bgm-status" data-bgm-status hidden></div>
        <div class="mwt-bgm-list" data-bgm-list></div>
      </div>
    </div>
  `;
  document.body?.append(modalEl);

  const modalListEl = modalEl.querySelector('[data-bgm-list]');
  const modalStatusEl = modalEl.querySelector('[data-bgm-status]');
  const fileInput = modalEl.querySelector('[data-bgm-file-input]');

  function showModalStatus(text, tone) {
    if (!modalStatusEl) return;
    modalStatusEl.textContent = text || '';
    modalStatusEl.hidden = !text;
    if (tone) modalStatusEl.dataset.tone = tone;
    else delete modalStatusEl.dataset.tone;
  }

  function renderLibraryList() {
    if (!modalListEl) return;
    const tracks = Array.from(playerTracks.values()).sort((a, b) => {
      const at = Number(a.createdAt) || 0;
      const bt = Number(b.createdAt) || 0;
      if (at !== bt) return at - bt;
      return String(a.id).localeCompare(String(b.id));
    });
    if (!tracks.length) {
      modalListEl.innerHTML = '<div class="mwt-bgm-empty">尚未导入本地歌曲。点击上方「+ 导入本地音频」添加你的 MP3 / OGG / WAV / M4A 文件，导入后可在此试听或删除。</div>';
    } else {
      modalListEl.innerHTML = tracks.map(record => {
        const idAttr = mwtBgmEscapeHtml(record.id);
        const title = mwtBgmEscapeHtml(record.title || record.fileName || record.id);
        const fileName = mwtBgmEscapeHtml(record.fileName || '');
        const metaParts = [];
        if (fileName && fileName !== title) metaParts.push(fileName);
        metaParts.push(mwtBgmFormatSize(record.size));
        if (record.mimeType) metaParts.push(mwtBgmEscapeHtml(record.mimeType));
        return `
          <div class="mwt-bgm-row" data-bgm-track-id="${idAttr}">
            <div class="mwt-bgm-row-main">
              <b class="mwt-bgm-row-title">${title}</b>
              <span class="mwt-bgm-row-meta">${metaParts.join(' · ')}</span>
            </div>
            <div class="mwt-bgm-row-actions">
              <button type="button" class="mwt-bgm-btn" data-bgm-preview="${idAttr}">试听</button>
              <button type="button" class="mwt-bgm-btn is-danger" data-bgm-delete="${idAttr}">删除</button>
            </div>
          </div>
        `;
      }).join('');
    }
    const warningEl = modalEl.querySelector('[data-bgm-persistence-warning]');
    if (warningEl) warningEl.hidden = persistenceAvailable;
  }

  function openLibraryModal() {
    try {
      if (document.body && !modalEl.isConnected) document.body.append(modalEl);
    } catch {}
    modalEl.hidden = false;
    renderLibraryList();
  }

  function closeLibraryModal() {
    modalEl.hidden = true;
  }

  function previewPlayerTrack(id) {
    const track = findTrack(id);
    if (!track) return;
    singleLoop = true;
    const token = ++playToken;
    playTrack(track, { single: true, token });
  }

  async function importFiles(fileList) {
    const incoming = [];
    if (fileList) {
      if (typeof fileList.length === 'number') {
        for (let i = 0; i < fileList.length; i++) incoming.push(fileList[i]);
      } else if (typeof fileList === 'object' && typeof fileList.name === 'string') {
        incoming.push(fileList);
      } else if (typeof fileList[Symbol.iterator] === 'function') {
        for (const file of fileList) incoming.push(file);
      }
    }
    const accepted = [];
    let skipped = 0;
    for (const file of incoming) {
      if (!file) continue;
      if (mwtBgmIsAudioFile(file)) accepted.push(file);
      else skipped++;
    }
    const now = Date.now();
    const added = [];
    for (let idx = 0; idx < accepted.length; idx++) {
      const file = accepted[idx];
      let suffix = idx;
      let id = 'player:' + now + '_' + suffix;
      while (playerTracks.has(id)) {
        suffix++;
        id = 'player:' + now + '_' + suffix;
      }
      const fileName = String(file.name || ('track_' + suffix + '.mp3'));
      const record = {
        id,
        title: mwtBgmTitleFromFileName(fileName),
        group: '玩家导入',
        context: 'player',
        default_main: false,
        default_battle: false,
        main_order: 0,
        battle_order: 0,
        aliases: [],
        fileName,
        mimeType: String(file.type || mwtBgmGuessMimeType(fileName)),
        size: Number(file.size) || 0,
        createdAt: now,
        blob: file,
      };
      playerTracks.set(id, record);
      added.push(record);
    }
    if (added.length) {
      const db = await getDb();
      if (db) {
        try {
          await mwtBgmIdbRunTransaction(db, 'readwrite', store => {
            for (const record of added) store.put(record);
          });
          persistenceAvailable = true;
        } catch {
          persistenceAvailable = false;
        }
      } else {
        persistenceAvailable = false;
      }
    }
    renderLibraryList();
    return {
      ok: true,
      added: added.length,
      skipped,
      tracks: added.map(mwtBgmMetaFromTrack),
    };
  }

  async function deleteTrack(id) {
    const key = String(id == null ? '' : id);
    if (!playerTracks.has(key)) return { ok: false, error: 'track not found' };
    if (currentTrackId === key) stopInternal(false);
    playerTracks.delete(key);
    playlist.trackIds = playlist.trackIds.filter(tid => tid !== key);
    if (currentTrackId) {
      const idx = playlist.trackIds.indexOf(currentTrackId);
      playlist.index = idx >= 0 ? idx : -1;
    } else if (playlist.index >= playlist.trackIds.length) {
      playlist.index = -1;
    }
    revokeObjectUrl(key);
    const db = await getDb();
    if (db) {
      try {
        await mwtBgmIdbRunTransaction(db, 'readwrite', store => store.delete(key));
        persistenceAvailable = true;
      } catch {
        persistenceAvailable = false;
      }
    } else {
      persistenceAvailable = false;
    }
    renderLibraryList();
    return { ok: true };
  }

  async function clearAllPlayerTracks() {
    const ids = Array.from(playerTracks.keys());
    if (currentTrackId && ids.includes(currentTrackId)) stopInternal(false);
    for (const id of ids) {
      playerTracks.delete(id);
      revokeObjectUrl(id);
    }
    playlist.trackIds = playlist.trackIds.filter(tid => !ids.includes(tid));
    if (playlist.index >= playlist.trackIds.length) playlist.index = -1;
    if (ids.length) {
      const db = await getDb();
      if (db) {
        try {
          await mwtBgmIdbRunTransaction(db, 'readwrite', store => store.clear());
          persistenceAvailable = true;
        } catch {
          persistenceAvailable = false;
        }
      } else {
        persistenceAvailable = false;
      }
    }
    renderLibraryList();
    return { ok: true, removed: ids.length };
  }

  modalEl.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    const actionEl = target ? target.closest('[data-bgm-action]') : null;
    if (actionEl) {
      const action = actionEl.getAttribute('data-bgm-action');
      if (action === 'close') {
        closeLibraryModal();
        return;
      }
      if (action === 'import') {
        try { fileInput?.click(); } catch {}
        return;
      }
      if (action === 'clear') {
        clearAllPlayerTracks().then(res => {
          showModalStatus(res.removed > 0 ? `已清空 ${res.removed} 首导入歌曲` : '当前没有导入歌曲', res.removed > 0 ? 'ok' : 'warn');
        }).catch(() => {});
        return;
      }
    }
    const previewEl = target ? target.closest('[data-bgm-preview]') : null;
    if (previewEl) {
      previewPlayerTrack(previewEl.getAttribute('data-bgm-preview'));
      return;
    }
    const deleteEl = target ? target.closest('[data-bgm-delete]') : null;
    if (deleteEl) {
      deleteTrack(deleteEl.getAttribute('data-bgm-delete')).then(res => {
        if (res && res.ok) showModalStatus('已删除该导入歌曲', 'ok');
      }).catch(() => {});
      return;
    }
    if (event.target === modalEl) closeLibraryModal();
  });

  fileInput?.addEventListener('change', () => {
    const files = fileInput.files ? Array.from(fileInput.files) : [];
    fileInput.value = '';
    if (!files.length) return;
    importFiles(files).then(res => {
      if (res.added > 0) {
        const skippedText = res.skipped > 0 ? `，跳过 ${res.skipped} 个非音频文件` : '';
        showModalStatus(`已导入 ${res.added} 首歌曲${skippedText}`, 'ok');
      } else {
        showModalStatus('未发现可导入的音频文件（支持 MP3 / OGG / WAV / M4A）', 'warn');
      }
    }).catch(() => {});
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) {
      event.preventDefault();
      closeLibraryModal();
    }
  });

  // ---- /api/bgm/* ----
  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }

  async function handleApi(apiPath, requestUrl, init) {
    const rawPath = String(apiPath == null ? '' : apiPath).replace(/^\/+/, '');
    const question = rawPath.indexOf('?');
    const endpoint = question >= 0 ? rawPath.slice(0, question) : rawPath;
    const parameters = mwtBgmExtractQuery(requestUrl, apiPath);

    if (endpoint === 'api/bgm/status') {
      return jsonResponse(tvGetStatus());
    }
    if (endpoint === 'api/bgm/catalog' || endpoint === 'api/bgm/catalog/rescan') {
      await ensurePlayerLibraryLoaded();
      return jsonResponse({ tracks: getCatalogMetadata() });
    }
    if (endpoint === 'api/bgm/player-library/open') {
      openLibraryModal();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/play') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      const track = findTrack(parameters.get('label'));
      if (!track) return jsonResponse({ ok: false }, 404);
      playlist.context = '';
      playlist.mode = 'sequence';
      playlist.trackIds = [];
      playlist.index = -1;
      singleLoop = true;
      const token = ++playToken;
      await playTrack(track, { single: true, token });
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/track/play') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      const track = findTrack(parameters.get('id'));
      if (!track) return jsonResponse({ ok: false }, 404);
      const playlistIndex = playlist.trackIds.indexOf(track.id);
      if (playlistIndex >= 0) {
        playlist.index = playlistIndex;
        singleLoop = false;
        const token = ++playToken;
        await playTrack(track, { single: false, token });
      } else {
        singleLoop = true;
        const token = ++playToken;
        await playTrack(track, { single: true, token });
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/playlist/start') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      await startPlaylist(parameters);
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/playlist/update') {
      await updatePlaylist(parameters);
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/volume') {
      const value = Number(parameters.get('value'));
      if (Number.isFinite(value)) audio.volume = Math.max(0, Math.min(1, value));
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/seek') {
      const seconds = Number(parameters.get('seconds'));
      if (Number.isFinite(seconds)) {
        try { audio.currentTime = Math.max(0, seconds); } catch {}
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/pause') {
      pendingAutoplayRetry = false;
      try { audio.pause(); } catch {}
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/resume') {
      if (currentTrackId) {
        if (audio.ended) {
          try { audio.currentTime = 0; } catch {}
        }
        safePlay(playToken);
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/previous') {
      await previousTrack();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/next') {
      await nextTrack();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/stop') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      stopInternal(true);
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ ok: false, error: 'unknown endpoint' }, 404);
  }

  const controller = {
    modalEl,
    audio,
    handleApi,
    openLibraryModal,
    closeLibraryModal,
    importFiles,
    deleteTrack,
    getCatalog: async () => {
      await ensurePlayerLibraryLoaded();
      const tracks = getCatalogMetadata();
      // 兼容直接遍历数组与读取 .tracks 两种用法（非枚举，避免影响序列化/深比较）。
      try {
        Object.defineProperty(tracks, 'tracks', { value: tracks, enumerable: false, configurable: true });
      } catch {}
      return tracks;
    },
    getStatus: tvGetStatus,
    getDebugState: () => ({
      playerLoaded,
      persistenceAvailable,
      playerTrackCount: playerTracks.size,
      defaultTrackCount: defaultTracks.length,
      modalOpen: !modalEl.hidden,
      playlist: {
        context: playlist.context,
        mode: playlist.mode,
        index: playlist.index,
        trackIds: playlist.trackIds.slice(),
      },
      currentTrackId,
      singleLoop,
      lastOrderedSeq,
      pendingAutoplayRetry,
    }),
  };

  window.__mwtBgm = controller;
  // 启动时自动异步读取 IndexedDB 里的玩家曲库。
  ensurePlayerLibraryLoaded();
  return controller;
}

export { createBgmManager };
