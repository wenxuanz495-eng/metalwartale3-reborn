// M7 手机端触控手柄：4 种操控模式、键鼠共存、自定义按键布局与左摇杆下拉 S 键修复。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_TOUCH_ / mwtTouch 前缀避免与其他模块冲突。

const MWT_TOUCH_STORAGE_KEY = 'mwt3:touch-config-v1';
const MWT_TOUCH_STYLE_ID = 'mwt-touch-ui-styles';
const MWT_TOUCH_MODAL_ID = 'mwt-touch-modal';
const MWT_TOUCH_ROOT_ATTR = 'data-mwt-touch-root';

const MWT_TOUCH_KEYS = {
  left: { key: 'a', code: 'KeyA', keyCode: 65 },
  right: { key: 'd', code: 'KeyD', keyCode: 68 },
  jump: { key: 'w', code: 'KeyW', keyCode: 87 },
  interact: { key: 's', code: 'KeyS', keyCode: 83 },
  rocket: { key: 'q', code: 'KeyQ', keyCode: 81 },
  plasma: { key: 'e', code: 'KeyE', keyCode: 69 },
  change: { key: 'f', code: 'KeyF', keyCode: 70 },
  lighting: { key: ' ', code: 'Space', keyCode: 32 },
  weapon1: { key: '1', code: 'Digit1', keyCode: 49 },
  weapon2: { key: '2', code: 'Digit2', keyCode: 50 },
  weapon3: { key: '3', code: 'Digit3', keyCode: 51 },
  weapon4: { key: '4', code: 'Digit4', keyCode: 52 },
  weapon5: { key: '5', code: 'Digit5', keyCode: 53 },
  weapon6: { key: '6', code: 'Digit6', keyCode: 54 },
  weapon7: { key: '7', code: 'Digit7', keyCode: 55 },
  weapon8: { key: '8', code: 'Digit8', keyCode: 56 },
  menu: { key: 'Escape', code: 'Escape', keyCode: 27 },
};

const MWT_TOUCH_MODES = [
  { mode: 'dual-fixed', title: '1. 经典固定左右摇杆', desc: '左下固定移动摇杆 + 右下固定瞄准射击摇杆' },
  { mode: 'left-float', title: '2. 左半屏浮动摇杆 + 右固定摇杆', desc: '左半屏滑动唤出移动摇杆，轻点可穿透点击界面' },
  { mode: 'right-float', title: '3. 左固定摇杆 + 右半屏浮动摇杆', desc: '左固定移动摇杆 + 右半屏滑动瞄准，轻点可穿透点击界面' },
  { mode: 'full-aim', title: '4. 左摇杆 + 全屏直触瞄准射击', desc: '左固定移动摇杆，其余画面任意位置直触瞄准射击' },
];

const MWT_TOUCH_DEFAULT_POSITIONS = {
  leftStick: { x: 10, y: 74 },
  rightStick: { x: 90, y: 74 },
  jump: { x: 73, y: 82 },
  interact: { x: 26, y: 84 },
  rocket: { x: 73, y: 63 },
  plasma: { x: 81, y: 53 },
  change: { x: 90, y: 50 },
  lighting: { x: 65, y: 73 },
  weapon1: { x: 34, y: 12 },
  weapon2: { x: 41, y: 12 },
  weapon3: { x: 48, y: 12 },
  weapon4: { x: 55, y: 12 },
  weapon5: { x: 62, y: 12 },
  weapon6: { x: 69, y: 12 },
  weapon7: { x: 76, y: 12 },
  weapon8: { x: 83, y: 12 },
  menu: { x: 93, y: 10 },
  pill: { x: 50, y: 4.5 },
};

function mwtTouchClamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function mwtTouchDetectEnabled() {
  try {
    return Boolean((navigator.maxTouchPoints > 0) || window.matchMedia?.('(pointer: coarse)').matches);
  } catch {
    return false;
  }
}

function mwtTouchDefaultConfig() {
  return {
    enabled: mwtTouchDetectEnabled(),
    mode: 'dual-fixed',
    downTriggerS: false,
    showJumpBtn: true,
    showInteractBtn: true,
    upTriggerW: false,
    mouseSimulateTouch: false,
    hoverMode: false,
    backgroundRun: true,
    backgroundMute: true,
    scale: 1,
    opacity: 0.68,
    collapsed: false,
    positions: JSON.parse(JSON.stringify(MWT_TOUCH_DEFAULT_POSITIONS)),
  };
}

function mwtTouchReadConfig() {
  const base = mwtTouchDefaultConfig();
  try {
    const raw = window.localStorage.getItem(MWT_TOUCH_STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return base;
    if (typeof saved.enabled === 'boolean') base.enabled = saved.enabled;
    if (MWT_TOUCH_MODES.some(item => item.mode === saved.mode)) base.mode = saved.mode;
    for (const key of ['showJumpBtn', 'showInteractBtn', 'mouseSimulateTouch', 'collapsed', 'backgroundRun', 'backgroundMute']) {
      if (typeof saved[key] === 'boolean') base[key] = saved[key];
    }
    // 摇杆方向触发为派生字段：仅在不显示对应独立按键时启用，兼容旧存档并避免状态矛盾。
    base.upTriggerW = !base.showJumpBtn;
    base.downTriggerS = !base.showInteractBtn;
    if (Number.isFinite(Number(saved.scale))) base.scale = mwtTouchClamp(saved.scale, 0.7, 1.4);
    if (Number.isFinite(Number(saved.opacity))) base.opacity = mwtTouchClamp(saved.opacity, 0.25, 0.95);
    if (saved.positions && typeof saved.positions === 'object') {
      for (const id of Object.keys(base.positions)) {
        const pos = saved.positions[id];
        if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
          base.positions[id] = {
            x: mwtTouchClamp(pos.x, 2, 98),
            y: mwtTouchClamp(pos.y, 2, 98),
          };
        }
      }
    }
  } catch {}
  return base;
}

function mwtTouchWriteConfig(config) {
  try {
    // hoverMode 不持久化为开启状态，避免重载后卡在查看模式无法点击。
    const safe = {
      ...config,
      showJumpBtn: Boolean(config.showJumpBtn),
      showInteractBtn: Boolean(config.showInteractBtn),
      upTriggerW: Boolean(config.upTriggerW),
      downTriggerS: Boolean(config.downTriggerS),
      hoverMode: false,
    };
    window.localStorage.setItem(MWT_TOUCH_STORAGE_KEY, JSON.stringify(safe));
  } catch {}
}

function mwtTouchInjectStyles() {
  if (document.getElementById(MWT_TOUCH_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_TOUCH_STYLE_ID;
  style.textContent = `
    .mwt-touch-root {
      position: fixed; inset: 0; z-index: 50;
      pointer-events: none; touch-action: none;
      user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none;
      font: 12px/1.2 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      --mwt-touch-scale: 1; --mwt-touch-opacity: 0.68;
    }
    .mwt-touch-btn {
      position: absolute; transform: translate(-50%, -50%);
      width: calc(58px * var(--mwt-touch-scale));
      height: calc(58px * var(--mwt-touch-scale));
      display: flex; align-items: center; justify-content: center;
      text-align: center; border-radius: 50%;
      background: rgba(16, 25, 36, var(--mwt-touch-opacity));
      border: 1px solid rgba(255, 157, 80, 0.55);
      color: #fff; pointer-events: auto; touch-action: none;
      -webkit-touch-callout: none;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
      font-size: calc(11px * var(--mwt-touch-scale));
      line-height: 1.15; padding: 2px;
    }
    .mwt-touch-btn.is-compact {
      width: calc(38px * var(--mwt-touch-scale));
      height: calc(32px * var(--mwt-touch-scale));
      border-radius: 8px;
    }
    .mwt-touch-btn.is-active { background: rgba(255, 157, 80, 0.35); border-color: #ff9d50; }
    .mwt-touch-btn.is-editing { border-color: #7fd4ff; box-shadow: 0 0 0 2px rgba(127, 212, 255, 0.5); }
    .mwt-touch-stick {
      width: calc(112px * var(--mwt-touch-scale));
      height: calc(112px * var(--mwt-touch-scale));
      background: radial-gradient(circle, rgba(16, 25, 36, 0.55) 0%, rgba(16, 25, 36, var(--mwt-touch-opacity)) 70%);
      border-width: 2px;
    }
    .mwt-touch-knob {
      position: absolute; width: 42%; height: 42%; border-radius: 50%;
      background: rgba(255, 157, 80, 0.72); border: 1px solid rgba(255, 255, 255, 0.35);
      pointer-events: none;
    }
    .mwt-touch-cap {
      position: absolute; bottom: -16px; left: 50%; transform: translateX(-50%);
      white-space: nowrap; font-size: 10px; color: #d6e2ec;
      text-shadow: 0 1px 2px #000; pointer-events: none;
    }
    .mwt-touch-zone { position: absolute; top: 0; bottom: 0; pointer-events: auto; touch-action: none; }
    .mwt-touch-pill {
      position: absolute; transform: translate(-50%, -50%);
      display: flex; gap: 4px; pointer-events: auto; touch-action: none;
    }
    .mwt-touch-pill > div {
      padding: 4px 8px; border-radius: 999px;
      background: rgba(16, 25, 36, 0.82); border: 1px solid rgba(255, 157, 80, 0.55);
      color: #ffd7b5; font-size: 11px; white-space: nowrap; cursor: pointer;
    }
    .mwt-touch-pill > div.is-active {
      background: rgba(255, 157, 80, 0.42); border-color: #ff9d50;
      color: #fff; box-shadow: 0 0 8px rgba(255, 157, 80, 0.55);
    }
    .mwt-touch-banner {
      position: absolute; top: 6px; left: 50%; transform: translateX(-50%);
      display: flex; align-items: center; gap: 8px; padding: 5px 10px;
      border-radius: 8px; background: rgba(16, 25, 36, 0.92);
      border: 1px solid #ff9d50; color: #ffd7b5; font-size: 12px;
      pointer-events: auto; touch-action: none; z-index: 5;
    }
    .mwt-touch-banner[hidden] { display: none; }
    .mwt-touch-banner > div {
      padding: 3px 8px; border-radius: 5px; background: #242f3c;
      border: 1px solid #445970; color: #fff; cursor: pointer; white-space: nowrap;
    }
    .mwt-touch-backdrop {
      position: fixed; inset: 0; z-index: 2147482650;
      background: rgba(6, 10, 16, 0.78); backdrop-filter: blur(3px);
      display: grid; place-items: center; padding: 16px;
    }
    .mwt-touch-backdrop[hidden] { display: none; }
    .mwt-touch-dialog {
      width: min(760px, 100%); max-height: min(90dvh, 860px);
      display: flex; flex-direction: column;
      background: #101924; color: #d6e2ec;
      border: 1px solid #30455c; border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65); overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-touch-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; padding: 14px 18px; background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-touch-header h2 { margin: 0; font-size: 16px; font-weight: 700; color: #fff; }
    .mwt-touch-header h2 b { color: #ff9d50; }
    .mwt-touch-close {
      background: #202d3c; color: #c3d2de; border: 1px solid #3b5067;
      border-radius: 6px; padding: 4px 10px; cursor: pointer; font-size: 13px;
    }
    .mwt-touch-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-touch-body {
      padding: 16px 18px 20px; overflow-y: auto;
      display: flex; flex-direction: column; gap: 10px;
    }
    .mwt-touch-section-title { margin-top: 4px; font-size: 12px; font-weight: 700; color: #ffb27a; letter-spacing: .5px; }
    .mwt-touch-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #d6e2ec; cursor: pointer; }
    .mwt-touch-row input { accent-color: #ff9d50; width: 16px; height: 16px; }
    .mwt-touch-row[hidden] { display: none; }
    .mwt-touch-select {
      width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 6px;
      background: #141f2d; color: #d6e2ec; border: 1px solid #2b3f55;
      font: inherit; font-size: 13px; cursor: pointer;
    }
    .mwt-touch-select:hover, .mwt-touch-select:focus { border-color: #4d6b89; outline: none; }
    .mwt-touch-gfx-diag { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .mwt-touch-gfx-diag code {
      flex: 1 1 260px; min-width: 0; padding: 7px 10px; border-radius: 6px;
      background: #0c141d; border: 1px solid #26384b; color: #9fd0f5;
      font: 11px/1.4 ui-monospace, Consolas, monospace; word-break: break-all;
      user-select: all; -webkit-user-select: all;
    }
    .mwt-touch-gfx-tip { flex: 1 1 220px; font-size: 12px; color: #ffcf9e; }
    .mwt-touch-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
    .mwt-touch-mode {
      display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
      text-align: left; background: #141f2d; color: #d6e2ec;
      border: 1px solid #2b3f55; border-radius: 8px; padding: 10px 12px;
      cursor: pointer; font: inherit;
    }
    .mwt-touch-mode:hover { border-color: #4d6b89; }
    .mwt-touch-mode.is-active {
      border-color: #ff9d50; background: rgba(255, 157, 80, 0.12);
      box-shadow: 0 0 0 1px rgba(255, 157, 80, 0.35) inset;
    }
    .mwt-touch-mode b { font-size: 13px; color: #fff; }
    .mwt-touch-mode.is-active b { color: #ffb27a; }
    .mwt-touch-mode span { font-size: 11px; color: #93a7ba; line-height: 1.4; }
    .mwt-touch-slider { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
    .mwt-touch-slider span { display: flex; justify-content: space-between; color: #c3d2de; }
    .mwt-touch-slider b { color: #ffb27a; font: 600 13px/1.4 ui-monospace, Consolas, monospace; }
    .mwt-touch-slider input { width: 100%; accent-color: #ff9d50; }
    .mwt-touch-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding-top: 4px; }
    .mwt-touch-btn2 {
      background: #242f3c; color: #fff; border: 1px solid #445970;
      padding: 6px 14px; border-radius: 5px; cursor: pointer; font: inherit; font-size: 13px;
    }
    .mwt-touch-btn2:hover { border-color: #ff9d50; }
  `;
  document.head.append(style);
}

function mwtTouchDispatchKey(player, type, info) {
  if (!info) return;
  const target = player || window;
  const ev = new KeyboardEvent(type, {
    key: info.key,
    code: info.code,
    keyCode: info.keyCode,
    which: info.keyCode,
    bubbles: true,
    cancelable: true,
  });
  try {
    Object.defineProperty(ev, 'keyCode', { get: () => info.keyCode });
    Object.defineProperty(ev, 'which', { get: () => info.keyCode });
  } catch {}
  target.dispatchEvent(ev);
}

function mwtTouchCanvasInfo(player) {
  const canvas = player?.shadowRoot?.querySelector('canvas') || null;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return { canvas, rect };
}

function mwtTouchDispatchCanvasPointer(player, type, clientX, clientY, buttons) {
  const info = mwtTouchCanvasInfo(player);
  if (!info) return false;
  const { canvas, rect } = info;
  const x = Math.min(Math.max(Number(clientX) || 0, rect.left + 2), rect.right - 2);
  const y = Math.min(Math.max(Number(clientY) || 0, rect.top + 2), rect.bottom - 2);
  const isMove = type === 'pointermove';
  const isDown = type === 'pointerdown';
  const ev = new PointerEvent(type, {
    pointerType: 'mouse',
    pointerId: 9901,
    isPrimary: true,
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: isMove ? -1 : 0,
    buttons: buttons ?? (isDown ? 1 : 0),
  });
  try {
    Object.defineProperty(ev, '__mwtSynth', { value: true });
  } catch {}
  canvas.dispatchEvent(ev);
  return true;
}

function mwtTouchDispatchCanvasNorm(player, type, normX, normY, buttons) {
  const info = mwtTouchCanvasInfo(player);
  if (!info) return false;
  const { rect } = info;
  const nx = mwtTouchClamp(normX, 0.03, 0.97);
  const ny = mwtTouchClamp(normY, 0.03, 0.97);
  return mwtTouchDispatchCanvasPointer(
    player,
    type,
    rect.left + nx * rect.width,
    rect.top + ny * rect.height,
    buttons,
  );
}

export function mountTouchControls(options = {}) {
  const { button, stageEl, getPlayer, statusEl, state } = options || {};
  void statusEl;
  void state;
  if (!stageEl) return null;
  mwtTouchInjectStyles();

  const previous = window.__mwtTouch;
  if (previous?.rootEl?.parentNode) {
    try { previous.rootEl.remove(); } catch {}
  }
  if (previous?.modalEl?.parentNode) {
    try { previous.modalEl.remove(); } catch {}
  }

  let config = mwtTouchReadConfig();
  let editMode = false;
  let aiming = false;
  let aimPointerId = null;
  let aimNorm = { x: 0.5, y: 0.55 };
  let sPulseActive = false;
  let sPulseTimer = 0;
  let dragState = null;
  let modalOpenedAt = 0;
  let hoverPointerId = null;
  let hoverStartX = 0;
  let hoverStartY = 0;
  let hoverStartTime = 0;
  let hoverLastX = 0;
  let hoverLastY = 0;
  let hoverTriggered = false;
  let hoverTimer = 0;
  const keySources = new Map();
  const controls = {};
  const stickState = {
    left: { pointerId: null, cx: 0, cy: 0, radius: 40, nx: 0, ny: 0 },
    right: { pointerId: null, cx: 0, cy: 0, radius: 40, nx: 0, ny: 0 },
  };
  const floatState = { left: null, right: null };

  const getPlayerSafe = () => (typeof getPlayer === 'function' ? getPlayer() : null);
  const focusPlayer = () => {
    try { getPlayerSafe()?.focus?.({ preventScroll: true }); } catch {}
  };

  function pressKey(name, source) {
    const info = MWT_TOUCH_KEYS[name];
    if (!info) return;
    let set = keySources.get(name);
    if (!set) {
      set = new Set();
      keySources.set(name, set);
    }
    if (set.has(source)) return;
    const wasEmpty = set.size === 0;
    set.add(source);
    if (wasEmpty) mwtTouchDispatchKey(getPlayerSafe(), 'keydown', info);
  }

  function releaseKey(name, source) {
    const set = keySources.get(name);
    if (!set || !set.has(source)) return;
    set.delete(source);
    if (set.size === 0) {
      keySources.delete(name);
      mwtTouchDispatchKey(getPlayerSafe(), 'keyup', MWT_TOUCH_KEYS[name]);
    }
  }

  function pulseS() {
    pressKey('interact', 's-pulse');
    window.setTimeout(() => releaseKey('interact', 's-pulse'), 55);
  }

  function startSPulse() {
    if (sPulseActive) return;
    sPulseActive = true;
    pulseS();
    sPulseTimer = window.setInterval(pulseS, 400);
  }

  function stopSPulse() {
    if (!sPulseActive) return;
    sPulseActive = false;
    if (sPulseTimer) window.clearInterval(sPulseTimer);
    sPulseTimer = 0;
    releaseKey('interact', 's-pulse');
  }

  function releaseAim() {
    if (!aiming) return;
    aiming = false;
    mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointerup', aimNorm.x, aimNorm.y, 0);
  }

  function resetStickVisual(side) {
    const st = stickState[side];
    st.pointerId = null;
    st.nx = 0;
    st.ny = 0;
    const ctrl = controls[side === 'left' ? 'leftStick' : 'rightStick'];
    if (ctrl?.knob) ctrl.knob.style.transform = '';
    if (ctrl?.el) ctrl.el.classList.remove('is-active');
  }

  function releaseAll() {
    stopSPulse();
    releaseAim();
    for (const [name, set] of Array.from(keySources.entries())) {
      set.clear();
      mwtTouchDispatchKey(getPlayerSafe(), 'keyup', MWT_TOUCH_KEYS[name]);
    }
    keySources.clear();
    resetStickVisual('left');
    resetStickVisual('right');
    for (const side of ['left', 'right']) {
      const fs = floatState[side];
      if (fs?.timer) window.clearTimeout(fs.timer);
      floatState[side] = null;
    }
    if (dragState?.el) dragState.el.classList.remove('is-editing');
    dragState = null;
    aimPointerId = null;
    hoverPointerId = null;
    if (hoverTimer) window.clearTimeout(hoverTimer);
    hoverTimer = 0;
    hoverTriggered = false;
  }

  const rootEl = document.createElement('div');
  rootEl.setAttribute(MWT_TOUCH_ROOT_ATTR, '');
  rootEl.className = 'mwt-touch-root';

  const leftZone = document.createElement('div');
  leftZone.className = 'mwt-touch-zone';
  leftZone.dataset.mwtTouchZone = 'left';
  leftZone.style.left = '0';
  leftZone.style.width = '48%';
  rootEl.append(leftZone);

  const rightZone = document.createElement('div');
  rightZone.className = 'mwt-touch-zone';
  rightZone.dataset.mwtTouchZone = 'right';
  rightZone.style.left = '52%';
  rightZone.style.width = '48%';
  rootEl.append(rightZone);

  function createStick(id, label) {
    const el = document.createElement('div');
    el.className = 'mwt-touch-btn mwt-touch-stick';
    el.setAttribute('role', 'button');
    el.dataset.mwtTouchId = id;
    const knob = document.createElement('div');
    knob.className = 'mwt-touch-knob';
    const cap = document.createElement('span');
    cap.className = 'mwt-touch-cap';
    cap.textContent = label;
    el.append(knob, cap);
    rootEl.append(el);
    controls[id] = { el, knob, kind: 'stick' };
    return el;
  }

  function createButton(id, label) {
    const el = document.createElement('div');
    el.className = 'mwt-touch-btn';
    if (/^weapon[1-8]$/.test(id) || id === 'menu') el.classList.add('is-compact');
    el.setAttribute('role', 'button');
    el.dataset.mwtTouchId = id;
    el.textContent = label;
    rootEl.append(el);
    controls[id] = { el, kind: 'button' };
    return el;
  }

  createStick('leftStick', '移动');
  createStick('rightStick', '瞄准');
  const BUTTON_DEFS = [
    ['jump', '跳/反重力 W'],
    ['interact', '互动 S'],
    ['rocket', '推进 Q'],
    ['plasma', '护盾 E'],
    ['change', '机甲 F'],
    ['lighting', '闪电 空格'],
    ['weapon1', '武1'],
    ['weapon2', '武2'],
    ['weapon3', '武3'],
    ['weapon4', '武4'],
    ['weapon5', '武5'],
    ['weapon6', '武6'],
    ['weapon7', '武7'],
    ['weapon8', '武8'],
    ['menu', '暂停 Esc'],
  ];
  for (const [id, label] of BUTTON_DEFS) createButton(id, label);

  const pillEl = document.createElement('div');
  pillEl.className = 'mwt-touch-pill';
  pillEl.innerHTML =
    '<div data-mwt-touch-pill="toggle">收起</div>' +
    '<div data-mwt-touch-pill="hover">🔍 查看</div>' +
    '<div data-mwt-touch-pill="fullscreen">全屏</div>' +
    '<div data-mwt-touch-pill="fps">-- FPS</div>' +
    '<div data-mwt-touch-pill="crosshair">准星</div>' +
    '<div data-mwt-touch-pill="hud-layout" title="自定义战斗界面布局">布局</div>' +
    '<div data-mwt-touch-pill="settings">⚙</div>';
  rootEl.append(pillEl);
  const pillToggle = pillEl.querySelector('[data-mwt-touch-pill="toggle"]');
  const pillHover = pillEl.querySelector('[data-mwt-touch-pill="hover"]');
  const pillFullscreen = pillEl.querySelector('[data-mwt-touch-pill="fullscreen"]');
  const pillFps = pillEl.querySelector('[data-mwt-touch-pill="fps"]');
  const pillCrosshair = pillEl.querySelector('[data-mwt-touch-pill="crosshair"]');

  const bannerEl = document.createElement('div');
  bannerEl.className = 'mwt-touch-banner';
  bannerEl.hidden = true;
  bannerEl.innerHTML =
    '<span>正在编辑按键布局：直接拖动摇杆或按键调整位置</span>' +
    '<div data-mwt-touch-banner-action="save">保存退出</div>' +
    '<div data-mwt-touch-banner-action="reset">恢复默认位置</div>';
  rootEl.append(bannerEl);

  document.body.append(rootEl);

  const modalEl = document.createElement('div');
  modalEl.id = MWT_TOUCH_MODAL_ID;
  modalEl.className = 'mwt-touch-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-touch-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-touch-title">
      <div class="mwt-touch-header">
        <h2 id="mwt-touch-title">触屏虚拟手柄设置（<b>M7</b>）</h2>
        <button type="button" class="mwt-touch-close" data-touch-action="close">关闭</button>
      </div>
      <div class="mwt-touch-body">
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="enabled"><span>启用屏幕虚拟触控手柄</span></label>
        <div class="mwt-touch-section-title">操控模式</div>
        <div class="mwt-touch-modes">
          ${MWT_TOUCH_MODES.map(item => `
            <button type="button" class="mwt-touch-mode" data-touch-mode="${item.mode}">
              <b>${item.title}</b><span>${item.desc}</span>
            </button>
          `).join('')}
        </div>
        <div class="mwt-touch-section-title">功能开关</div>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="showJumpBtn"><span>独立「跳跃/反重力 W」按键（不勾选则左摇杆向上推触发）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="showInteractBtn"><span>独立「互动 S」按键（不勾选则左摇杆向下拉触发）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="mouseSimulateTouch"><span>允许电脑鼠标在画面空白处模拟全屏直触射击</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="hoverMode"><span>悬停查看模式（单击正常交互，长按或滑动看物品介绍）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="backgroundRun"><span>后台运行（切后台保持 30 帧省电托管；取消则自动暂停）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="backgroundMute"><span>后台静音（零音量保活静音，不影响后台托管刷关）</span></label>
        <div class="mwt-touch-section-title">图形渲染兼容（防部分手机背景黑墙）</div>
        <select class="mwt-touch-select" data-touch-gfx-mode>
          <option value="standard">标准（默认，满速 + 自动防黑墙兜底）</option>
          <option value="compat">兼容模式（关闭批量绘制，防背景黑墙）</option>
          <option value="high-compat">高兼容模式（深度防黑墙，关闭额外扩展）</option>
        </select>
        <div class="mwt-touch-row" data-touch-gfx-reload hidden>
          <span class="mwt-touch-gfx-tip">已保存，刷新后生效</span>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-reload">立即应用并刷新</button>
        </div>
        <div class="mwt-touch-gfx-diag">
          <code data-touch-gfx-code></code>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-copy">复制诊断码</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-reset">清零统计</button>
        </div>
        <div class="mwt-touch-section-title">外观</div>
        <label class="mwt-touch-slider"><span>按键缩放大小 <b data-touch-value="scale">1.00</b></span><input type="range" min="0.70" max="1.40" step="0.05" data-touch-slider="scale"></label>
        <label class="mwt-touch-slider"><span>按键不透明度 <b data-touch-value="opacity">0.68</b></span><input type="range" min="0.25" max="0.95" step="0.05" data-touch-slider="opacity"></label>
        <div class="mwt-touch-footer">
          <button type="button" class="mwt-touch-btn2" data-touch-action="edit">自定义拖拽按键位置</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="reset">恢复全部默认设置</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="close">关闭</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  function syncBackgroundPolicy() {
    try {
      window.__mwtStabilityGuard?.setBackgroundPolicy?.({
        backgroundRun: Boolean(config.backgroundRun),
        backgroundMute: Boolean(config.backgroundMute),
      });
    } catch {}
  }

  function syncGfxModal() {
    const gfx = window.__mwtGfx;
    let savedMode = 'standard';
    try { savedMode = gfx?.getMode?.() || 'standard'; } catch {}
    if (!['standard', 'compat', 'high-compat'].includes(savedMode)) savedMode = 'standard';
    const select = modalEl.querySelector('[data-touch-gfx-mode]');
    if (select) select.value = savedMode;
    let activeMode = savedMode;
    try {
      activeMode = gfx?.getActiveMode?.() || window.__mwtGfxCompat?.mode || savedMode;
    } catch {}
    if (!['standard', 'compat', 'high-compat'].includes(activeMode)) activeMode = 'standard';
    const reloadRow = modalEl.querySelector('[data-touch-gfx-reload]');
    if (reloadRow) reloadRow.hidden = savedMode === activeMode;
    const codeEl = modalEl.querySelector('[data-touch-gfx-code]');
    if (codeEl) {
      let code = '';
      try { code = gfx?.getDiagCode?.() || ''; } catch {}
      codeEl.textContent = code || 'GL2-未初始化';
    }
  }

  function syncModal() {
    for (const key of ['enabled', 'showJumpBtn', 'showInteractBtn', 'mouseSimulateTouch', 'hoverMode', 'backgroundRun', 'backgroundMute']) {
      const input = modalEl.querySelector(`[data-touch-toggle="${key}"]`);
      if (input) input.checked = Boolean(config[key]);
    }
    for (const key of ['scale', 'opacity']) {
      const input = modalEl.querySelector(`[data-touch-slider="${key}"]`);
      const label = modalEl.querySelector(`[data-touch-value="${key}"]`);
      if (input) input.value = String(config[key]);
      if (label) label.textContent = Number(config[key]).toFixed(2);
    }
    for (const card of modalEl.querySelectorAll('[data-touch-mode]')) {
      const active = card.dataset.touchMode === config.mode;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    syncGfxModal();
  }

  function applyConfig() {
    // 顶部悬浮药丸栏始终可见（电脑端窗口化/全屏均可一键打开准星设置）；
    // 触控按键与摇杆仍严格受 config.enabled / collapsed 控制。
    rootEl.style.display = '';
    rootEl.style.setProperty('--mwt-touch-scale', String(config.scale));
    rootEl.style.setProperty('--mwt-touch-opacity', String(config.opacity));
    const collapsed = Boolean(config.collapsed);
    const mode = config.mode;
    const hoverActive = Boolean(config.enabled && config.hoverMode && !editMode);
    for (const [id, ctrl] of Object.entries(controls)) {
      const pos = config.positions[id] || { x: 50, y: 50 };
      ctrl.el.style.left = `${pos.x}%`;
      ctrl.el.style.top = `${pos.y}%`;
      let show = config.enabled && !collapsed && !hoverActive;
      if (id === 'leftStick') show = show && (mode !== 'left-float' || editMode);
      if (id === 'rightStick') show = show && (mode === 'dual-fixed' || mode === 'left-float' || editMode);
      if (id === 'jump') show = show && config.showJumpBtn;
      if (id === 'interact') show = show && config.showInteractBtn;
      if (editMode && (id === 'leftStick' || id === 'rightStick')) show = config.enabled && !collapsed;
      ctrl.el.style.display = show ? 'flex' : 'none';
    }
    leftZone.style.display = config.enabled && !collapsed && !editMode && !hoverActive && mode === 'left-float' ? 'block' : 'none';
    rightZone.style.display = config.enabled && !collapsed && !editMode && !hoverActive && mode === 'right-float' ? 'block' : 'none';
    pillEl.style.display = 'flex';
    const pillPos = config.positions.pill || { x: 50, y: 6 };
    pillEl.style.left = `${pillPos.x}%`;
    pillEl.style.top = `${pillPos.y}%`;
    pillToggle.textContent = (!config.enabled || collapsed) ? '🎮 触控' : '收起';
    if (pillHover) {
      pillHover.classList.toggle('is-active', hoverActive);
      pillHover.textContent = hoverActive ? '🔍 查看中' : '🔍 查看';
    }
    if (pillCrosshair) {
      const crosshairCfg = window.__mwtCrosshair?.getConfig?.();
      pillCrosshair.classList.toggle('is-active', Boolean(crosshairCfg && crosshairCfg.style !== 'off'));
    }
    bannerEl.hidden = !editMode;
    if (button) button.textContent = config.enabled ? '触控 ✓' : '触控';
    syncModal();
    syncBackgroundPolicy();
  }

  function updateLeftStick(nx, ny) {
    if (nx <= -0.24) {
      pressKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
    } else if (nx >= 0.24) {
      pressKey('right', 'stick-left');
      releaseKey('left', 'stick-left');
    } else {
      releaseKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
    }
    if (config.upTriggerW) {
      if (ny <= -0.52) pressKey('jump', 'stick-left');
      else if (ny > -0.42) releaseKey('jump', 'stick-left');
    } else {
      releaseKey('jump', 'stick-left');
    }
    if (config.downTriggerS) {
      if (ny >= 0.52) startSPulse();
      else if (ny < 0.45) stopSPulse();
    } else {
      stopSPulse();
    }
  }

  function updateRightStick(nx, ny) {
    const mag = Math.hypot(nx, ny);
    if (mag >= 0.22) {
      aimNorm = {
        x: mwtTouchClamp(0.5 + nx * 0.28, 0.03, 0.97),
        y: mwtTouchClamp(0.55 + ny * 0.30, 0.03, 0.97),
      };
      if (!aiming) {
        aiming = true;
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointermove', aimNorm.x, aimNorm.y, 0);
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointerdown', aimNorm.x, aimNorm.y, 1);
      } else {
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointermove', aimNorm.x, aimNorm.y, 1);
      }
    } else {
      releaseAim();
    }
  }

  function updateStick(side, clientX, clientY) {
    const st = stickState[side];
    const nx = mwtTouchClamp((clientX - st.cx) / st.radius, -1, 1);
    const ny = mwtTouchClamp((clientY - st.cy) / st.radius, -1, 1);
    st.nx = nx;
    st.ny = ny;
    const ctrl = controls[side === 'left' ? 'leftStick' : 'rightStick'];
    if (ctrl?.knob) ctrl.knob.style.transform = `translate(${nx * 42}%, ${ny * 42}%)`;
    if (side === 'left') updateLeftStick(nx, ny);
    else updateRightStick(nx, ny);
  }

  function startStick(side, el, e) {
    const st = stickState[side];
    if (st.pointerId != null) return;
    st.pointerId = e.pointerId;
    const rect = el.getBoundingClientRect();
    st.cx = rect.left + rect.width / 2;
    st.cy = rect.top + rect.height / 2;
    st.radius = Math.max(24, rect.width * 0.42);
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('is-active');
    updateStick(side, e.clientX, e.clientY);
  }

  function endStick(side) {
    const st = stickState[side];
    if (st.pointerId == null) return;
    if (side === 'left') {
      releaseKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
      releaseKey('jump', 'stick-left');
      stopSPulse();
    } else {
      releaseAim();
    }
    resetStickVisual(side);
  }

  function activateFloat(side, fs) {
    if (fs.active) return;
    fs.active = true;
    if (fs.timer) window.clearTimeout(fs.timer);
    fs.timer = 0;
    const stickId = side === 'left' ? 'leftStick' : 'rightStick';
    const ctrl = controls[stickId];
    const rootRect = rootEl.getBoundingClientRect();
    const px = mwtTouchClamp(((fs.startX - rootRect.left) / rootRect.width) * 100, 2, 98);
    const py = mwtTouchClamp(((fs.startY - rootRect.top) / rootRect.height) * 100, 2, 98);
    ctrl.el.style.left = `${px}%`;
    ctrl.el.style.top = `${py}%`;
    ctrl.el.style.display = 'flex';
    ctrl.el.classList.add('is-active');
    fs.stickId = stickId;
    const st = stickState[side];
    st.pointerId = fs.pointerId;
    st.cx = fs.startX;
    st.cy = fs.startY;
    st.radius = Math.max(28, rootRect.width * 0.06);
    updateStick(side, fs.startX, fs.startY);
  }

  function onZoneDown(zone, e) {
    const side = zone.dataset.mwtTouchZone;
    if (!side || floatState[side]) return;
    const fs = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      active: false,
      timer: 0,
      zone,
      stickId: '',
    };
    floatState[side] = fs;
    try { zone.setPointerCapture(e.pointerId); } catch {}
    fs.timer = window.setTimeout(() => {
      if (floatState[side] === fs && !fs.active) activateFloat(side, fs);
    }, 190);
  }

  function onFloatMove(side, e) {
    const fs = floatState[side];
    if (!fs) return;
    if (!fs.active) {
      if (Math.hypot(e.clientX - fs.startX, e.clientY - fs.startY) >= 10) activateFloat(side, fs);
    }
    if (fs.active) updateStick(side, e.clientX, e.clientY);
  }

  function onFloatUp(side, e) {
    const fs = floatState[side];
    if (!fs) return;
    if (fs.timer) window.clearTimeout(fs.timer);
    const elapsed = performance.now() - fs.startTime;
    const dist = Math.hypot(e.clientX - fs.startX, e.clientY - fs.startY);
    if (fs.active) {
      endStick(side);
      floatState[side] = null;
      applyConfig();
      return;
    }
    floatState[side] = null;
    if (e.type === 'pointerup' && elapsed < 180 && dist < 10) {
      const player = getPlayerSafe();
      mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
      mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
      mwtTouchDispatchCanvasPointer(player, 'pointerup', e.clientX, e.clientY, 0);
    }
  }

  function startEditDrag(id, el, e) {
    const pos = config.positions[id] || { x: 50, y: 50 };
    dragState = {
      id,
      el,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      posX: pos.x,
      posY: pos.y,
      rootRect: rootEl.getBoundingClientRect(),
    };
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('is-editing');
  }

  function updateEditDrag(e) {
    const d = dragState;
    if (!d) return;
    const x = mwtTouchClamp(d.posX + ((e.clientX - d.startX) / d.rootRect.width) * 100, 2, 98);
    const y = mwtTouchClamp(d.posY + ((e.clientY - d.startY) / d.rootRect.height) * 100, 2, 98);
    config.positions[d.id] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    d.el.style.left = `${config.positions[d.id].x}%`;
    d.el.style.top = `${config.positions[d.id].y}%`;
  }

  function finishEditDrag() {
    if (!dragState) return;
    dragState.el.classList.remove('is-editing');
    dragState = null;
    mwtTouchWriteConfig(config);
  }

  rootEl.addEventListener('pointerdown', e => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const pillBtn = target.closest('[data-mwt-touch-pill]');
    if (pillBtn) {
      e.preventDefault();
      e.stopPropagation();
      const action = pillBtn.dataset.mwtTouchPill;
      if (action === 'toggle') {
        if (!config.enabled) {
          config.enabled = true;
          config.collapsed = false;
        } else {
          config.collapsed = !config.collapsed;
        }
        releaseAll();
        mwtTouchWriteConfig(config);
        applyConfig();
      } else if (action === 'hover') {
        if (!config.enabled) {
          config.enabled = true;
          config.collapsed = false;
        }
        config.hoverMode = !config.hoverMode;
        releaseAll();
        mwtTouchWriteConfig(config);
        applyConfig();
      } else if (action === 'fullscreen') {
        if (window.__mwtFullscreen?.toggle) {
          window.__mwtFullscreen.toggle();
        } else if (document.fullscreenElement || document.webkitFullscreenElement) {
          try {
            if (typeof document.exitFullscreen === 'function') {
              document.exitFullscreen().catch(() => {});
            } else if (typeof document.webkitExitFullscreen === 'function') {
              document.webkitExitFullscreen();
            }
          } catch {}
        } else {
          try {
            if (typeof document.documentElement.requestFullscreen === 'function') {
              document.documentElement.requestFullscreen().catch(() => {});
            } else if (typeof document.documentElement.webkitRequestFullscreen === 'function') {
              document.documentElement.webkitRequestFullscreen();
            }
          } catch {}
        }
      } else if (action === 'fps') {
        window.__mwtFps?.open?.();
      } else if (action === 'crosshair') {
        window.__mwtCrosshair?.open?.();
      } else if (action === 'hud-layout') {
        if (window.__mwtHudLayoutControl?.toggle) {
          window.__mwtHudLayoutControl.toggle();
        } else {
          window.__mwtHudLayoutControl?.open?.();
        }
      } else if (action === 'settings') {
        open();
      }
      return;
    }
    if (!config.enabled) return;
    const bannerBtn = target.closest('[data-mwt-touch-banner-action]');
    if (bannerBtn) {
      e.preventDefault();
      e.stopPropagation();
      if (bannerBtn.dataset.mwtTouchBannerAction === 'save') exitEditMode();
      else resetLayout();
      return;
    }
    const zone = target.closest('[data-mwt-touch-zone]');
    if (zone) {
      e.preventDefault();
      e.stopPropagation();
      onZoneDown(zone, e);
      return;
    }
    const ctrlEl = target.closest('[data-mwt-touch-id]');
    if (!ctrlEl) return;
    e.preventDefault();
    e.stopPropagation();
    const id = ctrlEl.dataset.mwtTouchId;
    if (editMode) {
      startEditDrag(id, ctrlEl, e);
      return;
    }
    focusPlayer();
    if (id === 'leftStick') {
      startStick('left', ctrlEl, e);
      return;
    }
    if (id === 'rightStick') {
      startStick('right', ctrlEl, e);
      return;
    }
    try { ctrlEl.setPointerCapture(e.pointerId); } catch {}
    ctrlEl.classList.add('is-active');
    pressKey(id, `btn:${e.pointerId}`);
  });

  rootEl.addEventListener('pointermove', e => {
    if (dragState && dragState.pointerId === e.pointerId) {
      updateEditDrag(e);
      return;
    }
    if (floatState.left && floatState.left.pointerId === e.pointerId) {
      onFloatMove('left', e);
      return;
    }
    if (floatState.right && floatState.right.pointerId === e.pointerId) {
      onFloatMove('right', e);
      return;
    }
    const ctrlEl = e.target instanceof Element ? e.target.closest('[data-mwt-touch-id]') : null;
    if (!ctrlEl) return;
    const id = ctrlEl.dataset.mwtTouchId;
    if (id === 'leftStick' && stickState.left.pointerId === e.pointerId) {
      updateStick('left', e.clientX, e.clientY);
    } else if (id === 'rightStick' && stickState.right.pointerId === e.pointerId) {
      updateStick('right', e.clientX, e.clientY);
    }
  });

  function onRootPointerEnd(e) {
    if (dragState && dragState.pointerId === e.pointerId) {
      finishEditDrag();
      return;
    }
    if (floatState.left && floatState.left.pointerId === e.pointerId) {
      onFloatUp('left', e);
      return;
    }
    if (floatState.right && floatState.right.pointerId === e.pointerId) {
      onFloatUp('right', e);
      return;
    }
    const ctrlEl = e.target instanceof Element ? e.target.closest('[data-mwt-touch-id]') : null;
    if (!ctrlEl) return;
    const id = ctrlEl.dataset.mwtTouchId;
    if (id === 'leftStick') {
      endStick('left');
    } else if (id === 'rightStick') {
      endStick('right');
    } else {
      ctrlEl.classList.remove('is-active');
      releaseKey(id, `btn:${e.pointerId}`);
    }
  }
  rootEl.addEventListener('pointerup', onRootPointerEnd);
  rootEl.addEventListener('pointercancel', onRootPointerEnd);

  function updateAimNormFromClient(clientX, clientY) {
    const info = mwtTouchCanvasInfo(getPlayerSafe());
    if (!info) return;
    const { rect } = info;
    aimNorm = {
      x: mwtTouchClamp((clientX - rect.left) / rect.width, 0.03, 0.97),
      y: mwtTouchClamp((clientY - rect.top) / rect.height, 0.03, 0.97),
    };
  }

  function onStagePointerDown(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode) {
      if (hoverPointerId !== null && hoverPointerId !== e.pointerId) return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverPointerId = e.pointerId;
      hoverStartX = e.clientX;
      hoverStartY = e.clientY;
      hoverStartTime = performance.now();
      hoverLastX = e.clientX;
      hoverLastY = e.clientY;
      hoverTriggered = false;
      try { stageEl.setPointerCapture(e.pointerId); } catch {}
      hoverTimer = window.setTimeout(() => {
        if (hoverPointerId !== e.pointerId) return;
        hoverTriggered = true;
        hoverTimer = 0;
        mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', hoverLastX, hoverLastY, 0);
      }, 260);
      return;
    }
    if (!config.enabled || config.collapsed || editMode || config.mode !== 'full-aim') return;
    if (aimPointerId !== null && aimPointerId !== e.pointerId) return;
    if (e.pointerType !== 'touch' && !config.mouseSimulateTouch) return;
    e.preventDefault();
    e.stopPropagation();
    aimPointerId = e.pointerId;
    updateAimNormFromClient(e.clientX, e.clientY);
    try { stageEl.setPointerCapture(e.pointerId); } catch {}
    const player = getPlayerSafe();
    mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
    mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
    aiming = true;
    focusPlayer();
  }

  function onStagePointerMove(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode && hoverPointerId === e.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      hoverLastX = e.clientX;
      hoverLastY = e.clientY;
      if (!hoverTriggered && Math.hypot(e.clientX - hoverStartX, e.clientY - hoverStartY) >= 12) {
        hoverTriggered = true;
        if (hoverTimer) window.clearTimeout(hoverTimer);
        hoverTimer = 0;
      }
      if (hoverTriggered) {
        mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', e.clientX, e.clientY, 0);
      }
      return;
    }
    if (aimPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateAimNormFromClient(e.clientX, e.clientY);
    mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', e.clientX, e.clientY, 1);
  }

  function onStagePointerEnd(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode && hoverPointerId === e.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverTimer = 0;
      hoverPointerId = null;
      const wasTriggered = hoverTriggered;
      hoverTriggered = false;
      if (e.type === 'pointerup' && !wasTriggered && (performance.now() - hoverStartTime) < 260) {
        const player = getPlayerSafe();
        mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
        mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
        mwtTouchDispatchCanvasPointer(player, 'pointerup', e.clientX, e.clientY, 0);
      }
      return;
    }
    if (aimPointerId !== e.pointerId) return;
    aimPointerId = null;
    aiming = false;
    updateAimNormFromClient(e.clientX, e.clientY);
    mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointerup', e.clientX, e.clientY, 0);
  }

  stageEl.addEventListener('pointerdown', onStagePointerDown, true);
  stageEl.addEventListener('pointermove', onStagePointerMove);
  stageEl.addEventListener('pointerup', onStagePointerEnd);
  stageEl.addEventListener('pointercancel', onStagePointerEnd);

  function open() {
    releaseAll();
    modalOpenedAt = performance.now();
    modalEl.hidden = false;
    syncModal();
  }

  function close() {
    modalEl.hidden = true;
    focusPlayer();
  }

  function setMode(mode) {
    if (!MWT_TOUCH_MODES.some(item => item.mode === mode)) return config.mode;
    config.mode = mode;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return config.mode;
  }

  function setEnabled(enabled) {
    config.enabled = Boolean(enabled);
    if (!config.enabled) releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return config.enabled;
  }

  function enterEditMode() {
    if (window.__mwtHudLayoutControl?.isOpen?.()) window.__mwtHudLayoutControl.close?.();
    config.enabled = true;
    config.collapsed = false;
    editMode = true;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return true;
  }

  function exitEditMode() {
    if (!editMode) return false;
    editMode = false;
    mwtTouchWriteConfig(config);
    applyConfig();
    return true;
  }

  function resetLayout() {
    config.positions = JSON.parse(JSON.stringify(MWT_TOUCH_DEFAULT_POSITIONS));
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function resetAll() {
    config = mwtTouchDefaultConfig();
    editMode = false;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function getConfig() {
    return JSON.parse(JSON.stringify(config));
  }

  function setConfig(partial) {
    if (partial && typeof partial === 'object') {
      if (typeof partial.enabled === 'boolean') config.enabled = partial.enabled;
      if (MWT_TOUCH_MODES.some(item => item.mode === partial.mode)) config.mode = partial.mode;
      for (const key of ['mouseSimulateTouch', 'hoverMode', 'collapsed', 'backgroundRun', 'backgroundMute']) {
        if (typeof partial[key] === 'boolean') config[key] = partial[key];
      }
      if (typeof partial.showJumpBtn === 'boolean') {
        config.showJumpBtn = partial.showJumpBtn;
        if (typeof partial.upTriggerW !== 'boolean') config.upTriggerW = !partial.showJumpBtn;
      }
      if (typeof partial.upTriggerW === 'boolean') config.upTriggerW = partial.upTriggerW;
      if (typeof partial.showInteractBtn === 'boolean') {
        config.showInteractBtn = partial.showInteractBtn;
        if (typeof partial.downTriggerS !== 'boolean') config.downTriggerS = !partial.showInteractBtn;
      }
      if (typeof partial.downTriggerS === 'boolean') config.downTriggerS = partial.downTriggerS;
      if (Number.isFinite(Number(partial.scale))) config.scale = mwtTouchClamp(partial.scale, 0.7, 1.4);
      if (Number.isFinite(Number(partial.opacity))) config.opacity = mwtTouchClamp(partial.opacity, 0.25, 0.95);
      if (partial.positions && typeof partial.positions === 'object') {
        for (const id of Object.keys(config.positions)) {
          const pos = partial.positions[id];
          if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
            config.positions[id] = {
              x: mwtTouchClamp(pos.x, 2, 98),
              y: mwtTouchClamp(pos.y, 2, 98),
            };
          }
        }
      }
    }
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function getDebugState() {
    return {
      enabled: Boolean(config.enabled),
      visible: Boolean(config.enabled && !config.collapsed),
      collapsed: Boolean(config.collapsed),
      editMode: Boolean(editMode),
      mode: config.mode,
      activeKeys: Array.from(keySources.keys()),
      aiming: Boolean(aiming),
      scale: config.scale,
      opacity: config.opacity,
      showJumpBtn: Boolean(config.showJumpBtn),
      upTriggerW: Boolean(config.upTriggerW),
      showInteractBtn: Boolean(config.showInteractBtn),
      downTriggerS: Boolean(config.downTriggerS),
      hoverMode: Boolean(config.hoverMode),
      backgroundRun: Boolean(config.backgroundRun),
      backgroundMute: Boolean(config.backgroundMute),
      gfxCompatMode: window.__mwtGfx?.getMode?.() || 'standard',
      positions: JSON.parse(JSON.stringify(config.positions)),
    };
  }

  modalEl.addEventListener('click', e => {
    const target = e.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;
    const modeBtn = target.closest('[data-touch-mode]');
    if (modeBtn) {
      setMode(modeBtn.dataset.touchMode);
      return;
    }
    const actionBtn = target.closest('[data-touch-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.touchAction;
    if (action === 'close') close();
    else if (action === 'edit') {
      close();
      enterEditMode();
    } else if (action === 'reset') resetAll();
    else if (action === 'gfx-reload') {
      try { window.location.reload(); } catch {}
    } else if (action === 'gfx-copy') {
      const markCopied = ok => {
        if (ok === false) return;
        actionBtn.textContent = '已复制 ✓';
        window.setTimeout(() => {
          try { actionBtn.textContent = '复制诊断码'; } catch {}
        }, 1600);
      };
      try {
        const res = window.__mwtGfx?.copyDiag?.();
        if (res && typeof res.then === 'function') res.then(markCopied).catch(() => {});
        else markCopied(res);
      } catch {}
    } else if (action === 'gfx-reset') {
      let latest = '';
      try { latest = window.__mwtGfx?.resetDiag?.() || ''; } catch {}
      const codeEl = modalEl.querySelector('[data-touch-gfx-code]');
      if (codeEl) codeEl.textContent = latest || 'GL2-未初始化';
      actionBtn.textContent = '已清零';
      window.setTimeout(() => {
        try { actionBtn.textContent = '清零统计'; } catch {}
      }, 1200);
    }
  });

  modalEl.addEventListener('change', e => {
    const target = e.target;
    if (target instanceof HTMLSelectElement && target.matches('[data-touch-gfx-mode]')) {
      let result = null;
      try { result = window.__mwtGfx?.setMode?.(target.value) || null; } catch {}
      const reloadRow = modalEl.querySelector('[data-touch-gfx-reload]');
      if (reloadRow) reloadRow.hidden = !(result && result.needsReload);
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    const toggle = target.dataset.touchToggle;
    if (!toggle) return;
    if (toggle === 'enabled') {
      setEnabled(target.checked);
      return;
    }
    if (toggle === 'showJumpBtn' || toggle === 'showInteractBtn') {
      config[toggle] = target.checked;
      if (toggle === 'showJumpBtn') {
        config.upTriggerW = !config.showJumpBtn;
        releaseKey('jump', 'stick-left');
      } else {
        config.downTriggerS = !config.showInteractBtn;
        stopSPulse();
      }
      mwtTouchWriteConfig(config);
      applyConfig();
      syncModal();
      return;
    }
    config[toggle] = target.checked;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
  });

  modalEl.addEventListener('input', e => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    const slider = target.dataset.touchSlider;
    if (!slider) return;
    const value = Number(target.value);
    if (slider === 'scale') config.scale = mwtTouchClamp(value, 0.7, 1.4);
    else if (slider === 'opacity') config.opacity = mwtTouchClamp(value, 0.25, 0.95);
    mwtTouchWriteConfig(config);
    applyConfig();
  });

  if (button) {
    button.addEventListener('click', () => {
      if (modalEl.hidden) open();
      else close();
    });
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });
  function syncFullscreenPill() {
    if (!pillFullscreen) return;
    let fullscreen = false;
    try {
      fullscreen = Boolean(
        window.__mwtFullscreen?.isFullscreen?.() ||
        document.fullscreenElement ||
        document.webkitFullscreenElement
      );
    } catch {
      fullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }
    pillFullscreen.textContent = fullscreen ? '退出全屏' : '全屏';
    pillFullscreen.classList.toggle('is-active', fullscreen);
  }
  document.addEventListener('fullscreenchange', syncFullscreenPill);
  document.addEventListener('webkitfullscreenchange', syncFullscreenPill);
  window.addEventListener('mwt-fullscreenchange', syncFullscreenPill);
  syncFullscreenPill();
  const updatePillFps = () => {
    if (!config.enabled) return;
    const rFps = Number(state?.renderFps || state?.fps || 0);
    pillFps.textContent = rFps > 0 ? Math.round(rFps) + ' FPS' : '-- FPS';
  };
  updatePillFps();
  setInterval(updatePillFps, 500);
  window.addEventListener('contextmenu', e => {
    if (config.enabled && modalEl.hidden) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  const controller = {
    modalEl,
    rootEl,
    open,
    close,
    getConfig,
    setConfig,
    setMode,
    setEnabled,
    enterEditMode,
    exitEditMode,
    resetLayout,
    resetAll,
    releaseAll,
    getDebugState,
  };

  window.__mwtTouch = controller;
  applyConfig();
  syncBackgroundPolicy();
  return controller;
}
