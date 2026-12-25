const MWT_HUD_STORAGE_KEY = 'mwt3.hudLayout.v2';
const MWT_HUD_STYLE_ID = 'mwt-hud-layout-style';
const MWT_HUD_MIN_SCALE = 0.4;
const MWT_HUD_MAX_SCALE = 1.5;
const MWT_HUD_MIN_ALPHA = 0.2;
const MWT_HUD_MAX_ALPHA = 1.0;
const MWT_HUD_EDGE_PAD = 36;

const MWT_HUD_IDS = [
  'status',
  'topInfo',
  'vipAuto',
  'vipAutoCont',
  'battleStats',
  'btn_volume',
  'btn_menu',
  'btn_bag',
  'btn_shop',
  'bossBar',
  'skill_0',
  'skill_1',
  'skill_2',
  'skill_3',
  'skill_4',
  'weapon_0',
  'weapon_1',
  'weapon_2',
  'weapon_3',
  'weapon_4',
  'weapon_5',
  'weapon_6',
  'weapon_7',
];

const MWT_HUD_LABELS = {
  status: '左上状态栏',
  topInfo: '时间与 G 币',
  vipAuto: 'VIP 托管按钮',
  vipAutoCont: '连续托管开关',
  battleStats: '命中率 / 被击中 / 积分',
  btn_volume: '声音按钮',
  btn_menu: '菜单按钮',
  btn_bag: '背包按钮',
  btn_shop: '商城按钮',
  bossBar: 'Boss 血条',
  skill_0: '技能 1 (空格)',
  skill_1: '技能 2 (Q)',
  skill_2: '技能 3 (E)',
  skill_3: '技能 4 (F)',
  skill_4: '技能 5 (B)',
  weapon_0: '武器 1',
  weapon_1: '武器 2',
  weapon_2: '武器 3',
  weapon_3: '武器 4',
  weapon_4: '武器 5',
  weapon_5: '武器 6',
  weapon_6: '武器 7',
  weapon_7: '武器 8',
};

const MWT_HUD_SHORT_LABELS = {
  status: '状态栏',
  topInfo: '时间/G币',
  vipAuto: 'VIP托管',
  vipAutoCont: '连续托管',
  battleStats: '统计三栏',
  btn_volume: '声音',
  btn_menu: '菜单',
  btn_bag: '背包',
  btn_shop: '商城',
  bossBar: 'Boss血条',
  skill_0: '技能1',
  skill_1: '技能2',
  skill_2: '技能3',
  skill_3: '技能4',
  skill_4: '技能5',
  weapon_0: '武器1',
  weapon_1: '武器2',
  weapon_2: '武器3',
  weapon_3: '武器4',
  weapon_4: '武器5',
  weapon_5: '武器6',
  weapon_6: '武器7',
  weapon_7: '武器8',
};

const MWT_HUD_FALLBACK_FRAMES = {
  status: { x: 10, y: 10, w: 266, h: 122 },
  topInfo: { x: 804, y: 12, w: 146, h: 62 },
  vipAuto: { x: 814, y: 78, w: 126, h: 38 },
  vipAutoCont: { x: 814, y: 122, w: 126, h: 38 },
  battleStats: { x: 646, y: 12, w: 146, h: 98 },
  btn_volume: { x: 12, y: 504, w: 40, h: 42 },
  btn_menu: { x: 58, y: 504, w: 50, h: 42 },
  btn_bag: { x: 114, y: 504, w: 50, h: 42 },
  btn_shop: { x: 170, y: 504, w: 50, h: 42 },
  bossBar: { x: 280, y: 24, w: 400, h: 44 },
  skill_0: { x: 227, y: 486, w: 60, h: 62 },
  skill_1: { x: 294, y: 486, w: 60, h: 62 },
  skill_2: { x: 361, y: 486, w: 60, h: 62 },
  skill_3: { x: 428, y: 486, w: 60, h: 62 },
  skill_4: { x: 495, y: 486, w: 60, h: 62 },
  weapon_0: { x: 562, y: 492, w: 46, h: 56 },
  weapon_1: { x: 610, y: 492, w: 46, h: 56 },
  weapon_2: { x: 658, y: 492, w: 46, h: 56 },
  weapon_3: { x: 706, y: 492, w: 46, h: 56 },
  weapon_4: { x: 754, y: 492, w: 46, h: 56 },
  weapon_5: { x: 802, y: 492, w: 46, h: 56 },
  weapon_6: { x: 850, y: 492, w: 46, h: 56 },
  weapon_7: { x: 898, y: 492, w: 46, h: 56 },
};

function mwtHudClamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function mwtHudRound2(value) {
  return Math.round(value * 100) / 100;
}

function mwtHudParseBool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function mwtHudDecodeBody(body) {
  if (body == null) return null;
  if (typeof body === 'object' && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer)) {
    return body;
  }
  try {
    let text = '';
    if (typeof body === 'string') {
      text = body;
    } else if (body instanceof Uint8Array) {
      text = new TextDecoder().decode(body);
    } else if (body instanceof ArrayBuffer) {
      text = new TextDecoder().decode(new Uint8Array(body));
    }
    if (!text) return null;
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function mwtHudPickFinite(...values) {
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function mwtHudReadStorage() {
  const result = {};
  try {
    const raw = window.localStorage.getItem(MWT_HUD_STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    const items = parsed && typeof parsed.items === 'object' && parsed.items ? parsed.items : {};
    for (const id of MWT_HUD_IDS) {
      const it = items[id];
      if (!it || typeof it !== 'object') continue;
      result[id] = {
        dx: mwtHudRound2(mwtHudClamp(it.dx, -2000, 2000, 0)),
        dy: mwtHudRound2(mwtHudClamp(it.dy, -2000, 2000, 0)),
        scale: mwtHudRound2(mwtHudClamp(it.scale, MWT_HUD_MIN_SCALE, MWT_HUD_MAX_SCALE, 1)),
        alpha: mwtHudRound2(mwtHudClamp(it.alpha, MWT_HUD_MIN_ALPHA, MWT_HUD_MAX_ALPHA, 1)),
      };
    }
  } catch {
    // 忽略损坏或禁用存储
  }
  return result;
}

function mwtHudWriteStorage(items) {
  try {
    window.localStorage.setItem(
      MWT_HUD_STORAGE_KEY,
      JSON.stringify({ version: 1, items })
    );
  } catch {
    // 忽略配额或隐私模式异常
  }
}

function mwtHudEnsureStyle() {
  if (document.getElementById(MWT_HUD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_HUD_STYLE_ID;
  style.textContent = `
    .mwt-hud-layout-overlay[hidden],
    .mwt-hud-layout-panel [hidden],
    .mwt-hud-toast[hidden] { display: none !important; }
    .mwt-hud-layout-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147482710;
      background: rgba(4, 10, 18, 0.28);
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, "Microsoft YaHei", sans-serif;
    }
    .mwt-hud-layout-stage-frame {
      position: fixed;
      box-sizing: border-box;
      border: 1px dashed rgba(94, 214, 255, 0.45);
      pointer-events: auto;
      overflow: visible;
    }
    .mwt-hud-box {
      position: absolute;
      box-sizing: border-box;
      border: 1.5px dashed rgba(112, 214, 255, 0.85);
      background: rgba(14, 46, 74, 0.22);
      border-radius: 5px;
      cursor: grab;
      touch-action: none;
      display: flex;
      align-items: flex-start;
      justify-content: flex-start;
      padding: 2px;
      transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
    }
    .mwt-hud-box:hover {
      border-color: rgba(160, 236, 255, 0.98);
      background: rgba(24, 78, 118, 0.3);
    }
    .mwt-hud-box.is-selected {
      border: 2px solid #ffd25a;
      background: rgba(255, 206, 72, 0.18);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.65), 0 0 12px rgba(255, 210, 90, 0.55);
      z-index: 5;
    }
    .mwt-hud-box.is-dragging {
      cursor: grabbing;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.75), 0 0 18px rgba(84, 224, 255, 0.75);
      z-index: 8;
    }
    .mwt-hud-box-tag {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 10px;
      line-height: 1.25;
      font-weight: 700;
      color: #eef9ff;
      background: rgba(5, 16, 28, 0.84);
      border: 1px solid rgba(120, 206, 255, 0.45);
      pointer-events: none;
    }
    .mwt-hud-box.is-selected .mwt-hud-box-tag {
      color: #ffe38e;
      border-color: rgba(255, 210, 90, 0.8);
    }
    .mwt-hud-layout-panel {
      position: fixed;
      top: 155px;
      left: 50%;
      transform: translateX(-50%);
      width: min(350px, calc(100vw - 24px));
      z-index: 2147482715;
      background: linear-gradient(180deg, rgba(14, 24, 38, 0.96), rgba(9, 15, 24, 0.96));
      border: 1px solid rgba(102, 198, 255, 0.45);
      border-radius: 10px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
      color: #e8f4ff;
      font-size: 12px;
      overflow: hidden;
    }
    .mwt-hud-layout-panel.is-moved {
      transform: none;
    }
    .mwt-hud-layout-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: linear-gradient(90deg, rgba(22, 56, 86, 0.9), rgba(14, 32, 52, 0.9));
      border-bottom: 1px solid rgba(102, 198, 255, 0.28);
      cursor: move;
      touch-action: none;
    }
    .mwt-hud-layout-panel-title {
      font-weight: 700;
      font-size: 13px;
      color: #9ce6ff;
      letter-spacing: 0.3px;
    }
    .mwt-hud-layout-panel-hint {
      font-size: 11px;
      color: rgba(210, 232, 248, 0.75);
    }
    .mwt-hud-layout-panel-body {
      padding: 10px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .mwt-hud-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-hud-row label {
      color: #b7d7ef;
      white-space: nowrap;
      font-size: 12px;
    }
    .mwt-hud-select {
      flex: 1;
      min-width: 0;
      background: rgba(6, 14, 24, 0.92);
      color: #f0f8ff;
      border: 1px solid rgba(108, 192, 248, 0.45);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 12px;
      outline: none;
    }
    .mwt-hud-slider-wrap {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .mwt-hud-slider {
      flex: 1;
      accent-color: #46c8ff;
      cursor: pointer;
    }
    .mwt-hud-val {
      width: 42px;
      text-align: right;
      font-variant-numeric: tabular-nums;
      color: #ffe28c;
      font-weight: 700;
    }
    .mwt-hud-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 2px;
    }
    .mwt-hud-btn {
      flex: 1;
      min-width: 82px;
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid rgba(114, 198, 255, 0.4);
      background: rgba(22, 48, 72, 0.85);
      color: #eaf6ff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease;
    }
    .mwt-hud-btn:hover {
      background: rgba(34, 72, 108, 0.95);
      border-color: rgba(152, 224, 255, 0.78);
    }
    .mwt-hud-btn-sync {
      flex-basis: 100%;
      background: rgba(28, 78, 86, 0.88);
      border-color: rgba(94, 232, 214, 0.55);
      color: #c8fff6;
    }
    .mwt-hud-btn-sync:hover {
      background: rgba(36, 104, 114, 0.95);
    }
    .mwt-hud-btn-danger {
      background: rgba(88, 32, 36, 0.85);
      border-color: rgba(255, 130, 130, 0.45);
      color: #ffd8d8;
    }
    .mwt-hud-btn-danger:hover {
      background: rgba(122, 40, 46, 0.95);
    }
    .mwt-hud-btn-primary {
      background: linear-gradient(180deg, #1d7cc2, #145b92);
      border-color: rgba(142, 226, 255, 0.78);
      color: #ffffff;
    }
    .mwt-hud-btn-primary:hover {
      background: linear-gradient(180deg, #2591df, #196dad);
    }
    .mwt-hud-toast {
      position: fixed;
      top: 56px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147482720;
      padding: 8px 16px;
      border-radius: 8px;
      background: rgba(12, 22, 34, 0.94);
      border: 1px solid rgba(255, 206, 84, 0.65);
      color: #ffe9a8;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      pointer-events: none;
      white-space: nowrap;
      max-width: calc(100vw - 32px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;
  document.head.appendChild(style);
}

export function createHudLayoutControl({ stageEl, getPlayer, statusEl, state } = {}) {
  mwtHudEnsureStyle();

  const stored = mwtHudReadStorage();
  const items = {};
  for (const id of MWT_HUD_IDS) {
    items[id] = stored[id]
      ? { ...stored[id] }
      : { dx: 0, dy: 0, scale: 1, alpha: 1 };
  }

  const battleState = {
    inBattle: false,
    isArena: false,
    stageW: 960,
    stageH: 560,
    defaults: {},
  };

  let rev = 1;
  let editMode = false;
  let selectedId = 'status';
  let saveTimer = null;
  let toastTimer = null;
  let boxDrag = null;
  let panelDrag = null;
  let stageRect = { left: 0, top: 0, width: 960, height: 560 };

  function getFrame(id) {
    const reported = battleState.defaults[id];
    const fb = MWT_HUD_FALLBACK_FRAMES[id] || { x: 0, y: 0, w: 80, h: 40 };
    if (reported && reported.w > 0 && reported.h > 0) {
      return {
        x: reported.x,
        y: reported.y,
        w: reported.w,
        h: reported.h,
        label: reported.label || MWT_HUD_LABELS[id] || id,
      };
    }
    return {
      x: fb.x,
      y: fb.y,
      w: fb.w,
      h: fb.h,
      label: (reported && reported.label) || MWT_HUD_LABELS[id] || id,
    };
  }

  function clampItem(id, raw) {
    const frame = getFrame(id);
    const scale = mwtHudRound2(mwtHudClamp(raw?.scale, MWT_HUD_MIN_SCALE, MWT_HUD_MAX_SCALE, 1));
    const alpha = mwtHudRound2(mwtHudClamp(raw?.alpha, MWT_HUD_MIN_ALPHA, MWT_HUD_MAX_ALPHA, 1));
    const rawDx = Number(raw?.dx);
    const rawDy = Number(raw?.dy);
    if ((!Number.isFinite(rawDx) || rawDx === 0) && (!Number.isFinite(rawDy) || rawDy === 0) && scale === 1) {
      return { dx: 0, dy: 0, scale: 1, alpha };
    }
    const sw = Math.max(100, battleState.stageW || 960);
    const sh = Math.max(100, battleState.stageH || 560);
    const scaledW = Math.min(sw, Math.max(12, frame.w * scale));
    const scaledH = Math.min(sh, Math.max(12, frame.h * scale));
    const padX = Math.min(MWT_HUD_EDGE_PAD, Math.max(12, scaledW * 0.55));
    const padY = Math.min(MWT_HUD_EDGE_PAD, Math.max(12, scaledH * 0.55));
    const minDx = -frame.x - padX;
    const maxDx = sw - scaledW - frame.x + padX;
    const minDy = -frame.y - padY;
    const maxDy = sh - scaledH - frame.y + padY;
    const dx = mwtHudRound2(mwtHudClamp(rawDx, Math.min(minDx, maxDx), Math.max(minDx, maxDx), 0));
    const dy = mwtHudRound2(mwtHudClamp(rawDy, Math.min(minDy, maxDy), Math.max(minDy, maxDy), 0));
    return { dx, dy, scale, alpha };
  }

  function getNormalizedItems() {
    const out = {};
    for (const id of MWT_HUD_IDS) {
      out[id] = clampItem(id, items[id]);
    }
    return out;
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      mwtHudWriteStorage(getNormalizedItems());
    }, 150);
  }

  function flushSave() {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    mwtHudWriteStorage(getNormalizedItems());
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      toastEl.hidden = true;
    }, 2500);
  }

  function syncPillActive() {
    const pill = document.querySelector('[data-mwt-touch-pill="hud-layout"]');
    if (pill) pill.classList.toggle('is-active', editMode);
  }

  // ---- Build DOM ----
  const overlayEl = document.createElement('div');
  overlayEl.className = 'mwt-hud-layout-overlay';
  overlayEl.hidden = true;

  const stageFrameEl = document.createElement('div');
  stageFrameEl.className = 'mwt-hud-layout-stage-frame';
  overlayEl.appendChild(stageFrameEl);

  const boxMap = new Map();
  for (const id of MWT_HUD_IDS) {
    const box = document.createElement('div');
    box.className = 'mwt-hud-box';
    box.dataset.hudId = id;
    const tag = document.createElement('span');
    tag.className = 'mwt-hud-box-tag';
    tag.textContent = MWT_HUD_SHORT_LABELS[id] || id;
    box.appendChild(tag);
    stageFrameEl.appendChild(box);
    boxMap.set(id, box);
  }

  const panelEl = document.createElement('div');
  panelEl.className = 'mwt-hud-layout-panel';
  panelEl.innerHTML = `
    <div class="mwt-hud-layout-panel-head">
      <span class="mwt-hud-layout-panel-title">战斗界面布局编辑</span>
      <span class="mwt-hud-layout-panel-hint">拖动选框 · Esc退出</span>
    </div>
    <div class="mwt-hud-layout-panel-body">
      <div class="mwt-hud-row">
        <label for="mwt-hud-select">当前区块</label>
        <select id="mwt-hud-select" class="mwt-hud-select"></select>
      </div>
      <div class="mwt-hud-row">
        <label for="mwt-hud-scale">缩放大小</label>
        <div class="mwt-hud-slider-wrap">
          <input id="mwt-hud-scale" class="mwt-hud-slider" type="range" min="0.4" max="1.5" step="0.05" value="1" />
          <span class="mwt-hud-val" data-hud-val="scale">100%</span>
        </div>
      </div>
      <div class="mwt-hud-row">
        <label for="mwt-hud-alpha">不透明度</label>
        <div class="mwt-hud-slider-wrap">
          <input id="mwt-hud-alpha" class="mwt-hud-slider" type="range" min="0.2" max="1" step="0.05" value="1" />
          <span class="mwt-hud-val" data-hud-val="alpha">100%</span>
        </div>
      </div>
      <div class="mwt-hud-actions">
        <button type="button" class="mwt-hud-btn mwt-hud-btn-sync" data-hud-act="sync" hidden>同步大小/透明</button>
        <button type="button" class="mwt-hud-btn" data-hud-act="reset-one">重置当前项</button>
        <button type="button" class="mwt-hud-btn mwt-hud-btn-danger" data-hud-act="reset-all">全部默认</button>
        <button type="button" class="mwt-hud-btn mwt-hud-btn-primary" data-hud-act="done">保存并退出</button>
      </div>
    </div>
  `;
  overlayEl.appendChild(panelEl);

  const toastEl = document.createElement('div');
  toastEl.className = 'mwt-hud-toast';
  toastEl.hidden = true;

  document.body.appendChild(overlayEl);
  document.body.appendChild(toastEl);

  const panelHeadEl = panelEl.querySelector('.mwt-hud-layout-panel-head');
  const selectEl = panelEl.querySelector('#mwt-hud-select');
  const scaleInput = panelEl.querySelector('#mwt-hud-scale');
  const alphaInput = panelEl.querySelector('#mwt-hud-alpha');
  const scaleValEl = panelEl.querySelector('[data-hud-val="scale"]');
  const alphaValEl = panelEl.querySelector('[data-hud-val="alpha"]');
  const syncBtn = panelEl.querySelector('[data-hud-act="sync"]');
  const resetOneBtn = panelEl.querySelector('[data-hud-act="reset-one"]');
  const resetAllBtn = panelEl.querySelector('[data-hud-act="reset-all"]');
  const doneBtn = panelEl.querySelector('[data-hud-act="done"]');

  function buildSelectOptions() {
    selectEl.innerHTML = '';
    for (const id of MWT_HUD_IDS) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = getFrame(id).label;
      selectEl.appendChild(opt);
    }
    selectEl.value = selectedId;
  }

  function measureCanvasRect() {
    const player = typeof getPlayer === 'function' ? getPlayer() : null;
    const canvas = player?.shadowRoot?.querySelector?.('canvas') || player?.querySelector?.('canvas');
    const target = canvas || stageEl;
    if (target && typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        stageRect = { left: r.left, top: r.top, width: r.width, height: r.height };
        stageFrameEl.style.left = `${r.left}px`;
        stageFrameEl.style.top = `${r.top}px`;
        stageFrameEl.style.width = `${r.width}px`;
        stageFrameEl.style.height = `${r.height}px`;
        return;
      }
    }
    stageRect = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    stageFrameEl.style.left = '0px';
    stageFrameEl.style.top = '0px';
    stageFrameEl.style.width = `${window.innerWidth}px`;
    stageFrameEl.style.height = `${window.innerHeight}px`;
  }

  function refreshBox(id) {
    const box = boxMap.get(id);
    if (!box) return;
    const frame = getFrame(id);
    const it = clampItem(id, items[id]);
    items[id] = it;
    const sw = battleState.stageW || 960;
    const sh = battleState.stageH || 560;
    box.style.left = `${((frame.x + it.dx) / sw) * 100}%`;
    box.style.top = `${((frame.y + it.dy) / sh) * 100}%`;
    box.style.width = `${((frame.w * it.scale) / sw) * 100}%`;
    box.style.height = `${((frame.h * it.scale) / sh) * 100}%`;
    box.classList.toggle('is-selected', id === selectedId);
  }

  function getSyncGroup(id) {
    if (id.startsWith('weapon_')) {
      return {
        label: '同步大小/透明到8武器',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('weapon_')),
      };
    }
    if (id.startsWith('skill_')) {
      return {
        label: '同步大小/透明到5技能',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('skill_')),
      };
    }
    if (id.startsWith('btn_')) {
      return {
        label: '同步大小/透明到4菜单按钮',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('btn_')),
      };
    }
    return null;
  }

  function refreshPanel() {
    const it = clampItem(selectedId, items[selectedId]);
    items[selectedId] = it;
    selectEl.value = selectedId;
    scaleInput.value = String(it.scale);
    alphaInput.value = String(it.alpha);
    scaleValEl.textContent = `${Math.round(it.scale * 100)}%`;
    alphaValEl.textContent = `${Math.round(it.alpha * 100)}%`;
    const group = getSyncGroup(selectedId);
    if (group) {
      syncBtn.hidden = false;
      syncBtn.textContent = group.label;
    } else {
      syncBtn.hidden = true;
    }
  }

  function refreshAll() {
    for (const id of MWT_HUD_IDS) refreshBox(id);
    refreshPanel();
  }

  function selectItem(id) {
    if (!MWT_HUD_IDS.includes(id)) return;
    selectedId = id;
    refreshAll();
  }

  function open() {
    if (editMode) return true;
    if (battleState.isArena) {
      showToast('竞技场暂不支持自定义战斗布局');
      return false;
    }
    if (!battleState.inBattle) {
      showToast('请先进入普通关卡战斗画面，再点击「布局」调整界面');
      return false;
    }
    window.__mwtTouch?.exitEditMode?.();
    window.__mwtCrosshairControl?.close?.();
    editMode = true;
    rev++;
    overlayEl.hidden = false;
    measureCanvasRect();
    buildSelectOptions();
    refreshAll();
    syncPillActive();
    if (statusEl) statusEl.textContent = '已进入战斗界面布局编辑模式';
    return true;
  }

  function close() {
    if (!editMode) return false;
    editMode = false;
    boxDrag = null;
    panelDrag = null;
    overlayEl.hidden = true;
    rev++;
    flushSave();
    syncPillActive();
    if (statusEl) statusEl.textContent = '战斗界面布局已保存';
    return true;
  }

  function toggle() {
    return editMode ? close() : open();
  }

  function resetAll() {
    for (const id of MWT_HUD_IDS) {
      items[id] = { dx: 0, dy: 0, scale: 1, alpha: 1 };
    }
    rev++;
    refreshAll();
    flushSave();
    showToast('已恢复全部默认战斗布局');
  }

  function applyDefaultEntry(id, raw) {
    if (!raw || typeof raw !== 'object' || !MWT_HUD_IDS.includes(id)) return;
    const x = mwtHudPickFinite(raw.x, raw.bx, raw.left);
    const y = mwtHudPickFinite(raw.y, raw.by, raw.top);
    const w = mwtHudPickFinite(raw.w, raw.bw, raw.width);
    const h = mwtHudPickFinite(raw.h, raw.bh, raw.height);
    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : '';
    const prev = battleState.defaults[id] || {};
    battleState.defaults[id] = {
      x: x !== null ? x : prev.x,
      y: y !== null ? y : prev.y,
      w: w !== null && w > 0 ? w : prev.w,
      h: h !== null && h > 0 ? h : prev.h,
      label: label || prev.label || '',
    };
  }

  function handleApiRequest(key, method, body) {
    if (key === 'api/hud-layout/state') {
      const parsed = mwtHudDecodeBody(body);
      if (parsed && typeof parsed === 'object') {
        const data = parsed.battleState && typeof parsed.battleState === 'object' ? parsed.battleState : parsed;
        if ('inBattle' in data) battleState.inBattle = mwtHudParseBool(data.inBattle);
        if ('isArena' in data) battleState.isArena = mwtHudParseBool(data.isArena);
        const sw = mwtHudPickFinite(data.stageW, data.stageWidth);
        const sh = mwtHudPickFinite(data.stageH, data.stageHeight);
        if (sw && sw > 100) battleState.stageW = sw;
        if (sh && sh > 100) battleState.stageH = sh;
        if (data.defaults && typeof data.defaults === 'object') {
          for (const id of MWT_HUD_IDS) {
            applyDefaultEntry(id, data.defaults[id]);
          }
        }
        if (Array.isArray(data.groups)) {
          for (const entry of data.groups) {
            if (entry && typeof entry.id === 'string') {
              applyDefaultEntry(entry.id, entry);
            }
          }
        }
        if (!battleState.inBattle && editMode) {
          close();
        } else if (editMode) {
          measureCanvasRect();
          buildSelectOptions();
          refreshAll();
        }
      }
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ rev, edit: editMode, items: getNormalizedItems() }),
      };
    }
    if (key === 'api/hud-layout/poll') {
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ rev, edit: editMode, items: getNormalizedItems() }),
      };
    }
    return null;
  }

  // ---- Events & anti-leak ----
  for (const evtName of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) {
    overlayEl.addEventListener(evtName, e => {
      e.stopPropagation();
    });
  }

  stageFrameEl.addEventListener('pointerdown', e => {
    const target = e.target instanceof Element ? e.target.closest('.mwt-hud-box') : null;
    if (!target) return;
    const id = target.dataset.hudId;
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    selectItem(id);
    measureCanvasRect();
    const cur = clampItem(id, items[id]);
    boxDrag = {
      id,
      box: target,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: cur.dx,
      startDy: cur.dy,
    };
    target.classList.add('is-dragging');
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  stageFrameEl.addEventListener('pointermove', e => {
    if (!boxDrag || boxDrag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const sw = battleState.stageW || 960;
    const sh = battleState.stageH || 560;
    const scaleX = stageRect.width > 0 ? sw / stageRect.width : 1;
    const scaleY = stageRect.height > 0 ? sh / stageRect.height : 1;
    const nextDx = boxDrag.startDx + (e.clientX - boxDrag.startX) * scaleX;
    const nextDy = boxDrag.startDy + (e.clientY - boxDrag.startY) * scaleY;
    const cur = items[boxDrag.id];
    items[boxDrag.id] = clampItem(boxDrag.id, {
      ...cur,
      dx: nextDx,
      dy: nextDy,
    });
    rev++;
    refreshBox(boxDrag.id);
    scheduleSave();
  });

  function endBoxDrag(e) {
    if (!boxDrag || boxDrag.pointerId !== e.pointerId) return;
    boxDrag.box.classList.remove('is-dragging');
    try {
      boxDrag.box.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    boxDrag = null;
    flushSave();
  }
  stageFrameEl.addEventListener('pointerup', endBoxDrag);
  stageFrameEl.addEventListener('pointercancel', endBoxDrag);

  // Panel header drag
  panelHeadEl.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const rect = panelEl.getBoundingClientRect();
    panelEl.classList.add('is-moved');
    panelEl.style.left = `${rect.left}px`;
    panelEl.style.top = `${rect.top}px`;
    panelDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    try {
      panelHeadEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  panelHeadEl.addEventListener('pointermove', e => {
    if (!panelDrag || panelDrag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = panelEl.getBoundingClientRect();
    const maxL = Math.max(8, window.innerWidth - rect.width - 8);
    const maxT = Math.max(8, window.innerHeight - rect.height - 8);
    const nextL = mwtHudClamp(panelDrag.startLeft + (e.clientX - panelDrag.startX), 8, maxL, 8);
    const nextT = mwtHudClamp(panelDrag.startTop + (e.clientY - panelDrag.startY), 8, maxT, 8);
    panelEl.style.left = `${nextL}px`;
    panelEl.style.top = `${nextT}px`;
  });

  function endPanelDrag(e) {
    if (!panelDrag || panelDrag.pointerId !== e.pointerId) return;
    try {
      panelHeadEl.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    panelDrag = null;
  }
  panelHeadEl.addEventListener('pointerup', endPanelDrag);
  panelHeadEl.addEventListener('pointercancel', endPanelDrag);

  // Controls
  selectEl.addEventListener('change', () => {
    selectItem(selectEl.value);
  });

  scaleInput.addEventListener('input', () => {
    const cur = items[selectedId];
    items[selectedId] = clampItem(selectedId, { ...cur, scale: Number(scaleInput.value) });
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    scheduleSave();
  });
  scaleInput.addEventListener('change', flushSave);

  alphaInput.addEventListener('input', () => {
    const cur = items[selectedId];
    items[selectedId] = clampItem(selectedId, { ...cur, alpha: Number(alphaInput.value) });
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    scheduleSave();
  });
  alphaInput.addEventListener('change', flushSave);

  syncBtn.addEventListener('click', () => {
    const group = getSyncGroup(selectedId);
    if (!group) return;
    const src = clampItem(selectedId, items[selectedId]);
    for (const id of group.ids) {
      items[id] = clampItem(id, { ...items[id], scale: src.scale, alpha: src.alpha });
    }
    rev++;
    refreshAll();
    flushSave();
    showToast(`已将缩放 ${Math.round(src.scale * 100)}% 与透明度 ${Math.round(src.alpha * 100)}% 同步至同组`);
  });

  resetOneBtn.addEventListener('click', () => {
    items[selectedId] = { dx: 0, dy: 0, scale: 1, alpha: 1 };
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    flushSave();
  });

  resetAllBtn.addEventListener('click', resetAll);
  doneBtn.addEventListener('click', close);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && editMode) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }, true);

  window.addEventListener('resize', () => {
    if (editMode) measureCanvasRect();
  });
  document.addEventListener('fullscreenchange', () => {
    if (editMode) measureCanvasRect();
  });

  buildSelectOptions();
  refreshAll();

  const controller = {
    modalEl: overlayEl,
    isOpen: () => editMode,
    open,
    close,
    toggle,
    resetAll,
    handleApiRequest,
    getState: () => ({
      rev,
      editMode,
      selectedId,
      battleState: { ...battleState },
      items: getNormalizedItems(),
    }),
  };

  if (window.MwtHudLayout) {
    window.MwtHudLayout.controller = controller;
  }
  return controller;
}
