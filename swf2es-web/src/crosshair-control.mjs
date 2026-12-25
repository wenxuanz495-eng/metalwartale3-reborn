// 电脑端准星设置：6 种准星样式、尺寸/配色/透明度持久化、暗黑科技风弹窗与实时 1:1 预览，
// 并统一接管 #mwt-crosshair 浮层与“真可见才隐藏系统鼠标”双保险。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_CROSSHAIR_ / mwtCrosshair 前缀避免与其他模块冲突。

const MWT_CROSSHAIR_STORAGE_KEY = 'mwt3.crosshair.v1';
const MWT_CROSSHAIR_STYLE_ID = 'mwt-crosshair-ui-styles';
const MWT_CROSSHAIR_MODAL_ID = 'mwt-crosshair-modal';

const MWT_CROSSHAIR_DEFAULT_CONFIG = Object.freeze({
  style: 'tech',
  size: 44,
  color: '#38f2ff',
  opacity: 0.95,
});

const MWT_CROSSHAIR_STYLES = [
  { style: 'tech', title: '科技十字', desc: '深色描边 + 亮色四向十字 + 外圈虚线刻度 + 中心红点' },
  { style: 'dot', title: '红点圆环', desc: '干净单环 + 醒目中心点' },
  { style: 'sniper', title: '狙击细十字', desc: '细长十字刻度线 + 精准中心点' },
  { style: 'bold', title: '醒目粗十字', desc: '加粗高对比十字，满屏弹幕不丢' },
  { style: 'triangle', title: '战术三角', desc: '三向缺口战术准星 + 中心点' },
  { style: 'off', title: '关闭（系统鼠标）', desc: '不显示准星，使用系统默认鼠标指针' },
];

const MWT_CROSSHAIR_COLORS = [
  { color: '#38f2ff', name: '科技青' },
  { color: '#ff3b30', name: '战术红' },
  { color: '#22c55e', name: '荧光绿' },
  { color: '#facc15', name: '亮金黄' },
  { color: '#ffffff', name: '纯白' },
];

const MWT_CROSSHAIR_MODAL_SELECTOR =
  '.mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-save-guard-backdrop, .mwt-lock-overlay, #boot';
const MWT_CROSSHAIR_BLOCK_SELECTOR =
  '.mwt-touch-pill, .mwt-touch-btn, .mwt-touch-banner, #controls, footer, button, a, input, select, textarea, label, .mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-save-guard-backdrop, .mwt-lock-overlay';

function mwtCrosshairFindStyle(style) {
  return MWT_CROSSHAIR_STYLES.find(item => item.style === style) || null;
}

function mwtCrosshairFindColor(color) {
  return MWT_CROSSHAIR_COLORS.find(item => item.color.toLowerCase() === String(color).toLowerCase()) || null;
}

function mwtCrosshairClampSize(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.size) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(72, Math.max(24, n));
  return Math.round(clamped / 2) * 2;
}

function mwtCrosshairClampOpacity(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.opacity) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(1, Math.max(0.35, n));
  return Math.round(clamped * 20) / 20;
}

function mwtCrosshairNormalizeConfig(raw) {
  const base = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
  if (!raw || typeof raw !== 'object') return base;
  const style = mwtCrosshairFindStyle(raw.style);
  if (style) base.style = style.style;
  base.size = mwtCrosshairClampSize(raw.size, base.size);
  const color = mwtCrosshairFindColor(raw.color);
  if (color) base.color = color.color;
  base.opacity = mwtCrosshairClampOpacity(raw.opacity, base.opacity);
  return base;
}

function mwtCrosshairReadConfig() {
  try {
    const raw = window.localStorage.getItem(MWT_CROSSHAIR_STORAGE_KEY);
    if (!raw) return { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
    return mwtCrosshairNormalizeConfig(JSON.parse(raw));
  } catch {
    return { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
  }
}

function mwtCrosshairWriteConfig(config) {
  try {
    window.localStorage.setItem(MWT_CROSSHAIR_STORAGE_KEY, JSON.stringify(mwtCrosshairNormalizeConfig(config)));
  } catch {}
}

function mwtCrosshairSvgMarkup(style, color) {
  const c = mwtCrosshairFindColor(color)?.color || MWT_CROSSHAIR_DEFAULT_CONFIG.color;
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true">';
  if (style === 'tech') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <circle cx="16" cy="16" r="12.4" stroke="${c}" stroke-opacity=".5" stroke-width=".8" stroke-dasharray="1.6 2.8"/>
        <path d="M16 2V30M2 16H30" stroke="#030a12" stroke-opacity=".85" stroke-width="3.6"/>
        <circle cx="16" cy="16" r="9.4" stroke="#030a12" stroke-opacity=".85" stroke-width="2.4"/>
        <path d="M16 2.6V11M16 21V29.4M2.6 16H11M21 16H29.4" stroke="${c}" stroke-width="1.7"/>
        <path d="M16 5.2V10.4M16 21.6V26.8M5.2 16H10.4M21.6 16H26.8" stroke="#eaffff" stroke-width=".9"/>
        <circle cx="16" cy="16" r="9.4" stroke="${c}" stroke-opacity=".75" stroke-width=".8"/>
        <circle cx="16" cy="16" r="2.1" fill="#030a12" fill-opacity=".88"/>
        <circle cx="16" cy="16" r="1" fill="#ff3b30"/>
      </g>
    </svg>`;
  }
  if (style === 'dot') {
    return `${open}
      <g fill="none">
        <circle cx="16" cy="16" r="11.4" stroke="#030a12" stroke-opacity=".8" stroke-width="2.8"/>
        <circle cx="16" cy="16" r="11.4" stroke="${c}" stroke-width="1.5"/>
        <circle cx="16" cy="16" r="3.1" fill="#030a12" fill-opacity=".8"/>
        <circle cx="16" cy="16" r="2" fill="${c}"/>
      </g>
    </svg>`;
  }
  if (style === 'sniper') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <path d="M16 2V30M2 16H30" stroke="#030a12" stroke-opacity=".82" stroke-width="2.2"/>
        <path d="M16 3V29M3 16H29" stroke="${c}" stroke-width=".9"/>
        <path d="M16 8V12M16 20V24M8 16H12M20 16H24" stroke="${c}" stroke-width="1.25"/>
        <circle cx="16" cy="16" r="2.2" fill="#030a12" fill-opacity=".82"/>
        <circle cx="16" cy="16" r="1.3" fill="${c}"/>
      </g>
    </svg>`;
  }
  if (style === 'bold') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <path d="M16 2V30M2 16H30" stroke="#030a12" stroke-opacity=".88" stroke-width="6.2"/>
        <path d="M16 3V29M3 16H29" stroke="${c}" stroke-width="3.2"/>
        <circle cx="16" cy="16" r="2.7" fill="#030a12" fill-opacity=".86"/>
        <circle cx="16" cy="16" r="1.5" fill="${c}"/>
      </g>
    </svg>`;
  }
  if (style === 'triangle') {
    const shape = 'M13.9 7.8L7.6 19.2M18.1 7.8L24.4 19.2M8.6 23H23.4';
    return `${open}
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="${shape}" stroke="#030a12" stroke-opacity=".85" stroke-width="3.4"/>
        <path d="${shape}" stroke="${c}" stroke-width="1.7"/>
        <circle cx="16" cy="16" r="2.5" fill="#030a12" fill-opacity=".85"/>
        <circle cx="16" cy="16" r="1.5" fill="${c}"/>
      </g>
    </svg>`;
  }
  return '';
}

function mwtCrosshairInjectStyles() {
  if (document.getElementById(MWT_CROSSHAIR_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_CROSSHAIR_STYLE_ID;
  style.textContent = `
    #mwt-crosshair {
      position: fixed;
      left: 0;
      top: 0;
      pointer-events: none;
      z-index: 99999;
      display: none;
      will-change: transform;
    }
    #mwt-crosshair.is-visible { display: block; }
    #mwt-crosshair svg { display: block; width: 100%; height: 100%; }
    #stage.mwt-crosshair-active,
    #stage.mwt-crosshair-active swf2es-player,
    #stage.mwt-crosshair-active canvas {
      cursor: none !important;
    }
    .mwt-crosshair-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147482700;
      background: rgba(4, 8, 14, 0.82);
      backdrop-filter: blur(4px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-crosshair-backdrop[hidden] { display: none; }
    .mwt-crosshair-dialog {
      width: min(700px, 100%);
      max-height: min(92dvh, 860px);
      display: flex;
      flex-direction: column;
      background: #0d1622;
      color: #d6e2ec;
      border: 1px solid #2f4a63;
      border-radius: 12px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(56, 242, 255, 0.08) inset;
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-crosshair-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: linear-gradient(90deg, #112132, #0f1a27);
      border-bottom: 1px solid #22384d;
    }
    .mwt-crosshair-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-crosshair-header h2 b { color: #38f2ff; }
    .mwt-crosshair-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-crosshair-close:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .mwt-crosshair-section-title {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 700;
      color: #7fd4ff;
      letter-spacing: .5px;
    }
    .mwt-crosshair-preview {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .mwt-crosshair-preview-pane {
      position: relative;
      height: 132px;
      border-radius: 8px;
      border: 1px solid #2b4258;
      display: grid;
      place-items: center;
      overflow: hidden;
    }
    .mwt-crosshair-preview-pane.is-dark {
      background: radial-gradient(circle at 50% 50%, #121d2a 0%, #05090f 78%);
    }
    .mwt-crosshair-preview-pane.is-light {
      background: radial-gradient(circle at 50% 50%, #ffffff 0%, #cfdae3 80%);
      border-color: #8fa6b8;
    }
    .mwt-crosshair-preview-label {
      position: absolute;
      top: 6px;
      left: 8px;
      font-size: 10px;
      letter-spacing: .4px;
      color: #7f97ab;
      pointer-events: none;
    }
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-preview-label { color: #4b6172; }
    .mwt-crosshair-preview-aim {
      display: grid;
      place-items: center;
      flex: none;
    }
    .mwt-crosshair-preview-aim svg { display: block; width: 100%; height: 100%; }
    .mwt-crosshair-preview-aim.is-off {
      width: auto !important;
      height: auto !important;
      opacity: 1 !important;
    }
    .mwt-crosshair-off-label {
      font-size: 12px;
      color: #8fa3b6;
      white-space: nowrap;
    }
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-off-label { color: #4b6172; }
    .mwt-crosshair-styles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 560px) {
      .mwt-crosshair-styles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .mwt-crosshair-preview-pane { height: 110px; }
    }
    .mwt-crosshair-style {
      display: flex;
      align-items: center;
      gap: 9px;
      text-align: left;
      background: #111c2a;
      color: #d6e2ec;
      border: 1px solid #263b50;
      border-radius: 8px;
      padding: 9px 10px;
      cursor: pointer;
      font: inherit;
      min-width: 0;
    }
    .mwt-crosshair-style:hover { border-color: #4d6b89; }
    .mwt-crosshair-style.is-active {
      border-color: #38f2ff;
      background: rgba(56, 242, 255, 0.1);
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.35) inset;
    }
    .mwt-crosshair-style-thumb {
      flex: none;
      width: 34px;
      height: 34px;
      display: grid;
      place-items: center;
      border-radius: 6px;
      background: radial-gradient(circle at 50% 50%, #12202e 0%, #070c12 82%);
      border: 1px solid #24394d;
    }
    .mwt-crosshair-style-thumb svg { display: block; width: 100%; height: 100%; }
    .mwt-crosshair-thumb-off { font-size: 17px; color: #7e91a2; }
    .mwt-crosshair-style-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .mwt-crosshair-style-text b { font-size: 13px; color: #fff; }
    .mwt-crosshair-style.is-active .mwt-crosshair-style-text b { color: #7fd4ff; }
    .mwt-crosshair-style-text i {
      font-style: normal;
      font-size: 11px;
      line-height: 1.35;
      color: #8fa3b6;
    }
    .mwt-crosshair-slider {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 13px;
    }
    .mwt-crosshair-slider span { display: flex; justify-content: space-between; color: #c3d2de; }
    .mwt-crosshair-slider b {
      color: #7fd4ff;
      font: 600 13px/1.4 ui-monospace, Consolas, monospace;
    }
    .mwt-crosshair-slider input { width: 100%; accent-color: #38f2ff; }
    .mwt-crosshair-colors { display: flex; flex-wrap: wrap; gap: 8px; }
    .mwt-crosshair-color {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #111c2a;
      color: #c3d2de;
      border: 1px solid #2b4157;
      border-radius: 999px;
      padding: 5px 10px 5px 6px;
      cursor: pointer;
      font: inherit;
      font-size: 12px;
    }
    .mwt-crosshair-color:hover { border-color: #4d6b89; }
    .mwt-crosshair-color.is-active {
      border-color: #38f2ff;
      color: #fff;
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.35) inset;
    }
    .mwt-crosshair-color i {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.45);
    }
    .mwt-crosshair-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-crosshair-btn {
      background: #242f3c;
      color: #fff;
      border: 1px solid #445970;
      padding: 6px 14px;
      border-radius: 5px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-crosshair-btn:hover { border-color: #38f2ff; }
  `;
  document.head.append(style);
}

function createCrosshairControl(options = {}) {
  const previous = window.__mwtCrosshair;
  if (previous?.destroy) {
    try { previous.destroy(); } catch {}
  }

  const stage = options.stageEl || document.getElementById('stage');
  if (!stage) return null;

  const getPlayerSafe = () => {
    const internal = typeof options.getPlayer === 'function' ? options.getPlayer() : null;
    return internal || stage.querySelector('swf2es-player');
  };

  mwtCrosshairInjectStyles();

  let config = mwtCrosshairReadConfig();
  mwtCrosshairWriteConfig(config);

  const crosshair = options.crosshairEl || document.getElementById('mwt-crosshair') || (() => {
    const el = document.createElement('div');
    el.id = 'mwt-crosshair';
    el.setAttribute('aria-hidden', 'true');
    return el;
  })();
  if (!crosshair.isConnected) stage.append(crosshair);

  const modalEl = document.createElement('div');
  modalEl.id = MWT_CROSSHAIR_MODAL_ID;
  modalEl.className = 'mwt-crosshair-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-crosshair-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-crosshair-title">
      <div class="mwt-crosshair-header">
        <h2 id="mwt-crosshair-title">准星设置（<b>电脑端</b>）</h2>
        <button type="button" class="mwt-crosshair-close" data-crosshair-action="close">关闭</button>
      </div>
      <div class="mwt-crosshair-body">
        <div class="mwt-crosshair-preview">
          <div class="mwt-crosshair-preview-pane is-dark">
            <span class="mwt-crosshair-preview-label">暗底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
          </div>
          <div class="mwt-crosshair-preview-pane is-light">
            <span class="mwt-crosshair-preview-label">亮底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
          </div>
        </div>
        <div class="mwt-crosshair-section-title">准星样式</div>
        <div class="mwt-crosshair-styles">
          ${MWT_CROSSHAIR_STYLES.map(item => `
            <button type="button" class="mwt-crosshair-style" data-crosshair-style="${item.style}" aria-pressed="false">
              <span class="mwt-crosshair-style-thumb" data-crosshair-thumb="${item.style}"></span>
              <span class="mwt-crosshair-style-text">
                <b>${item.title}</b>
                <i>${item.desc}</i>
              </span>
            </button>
          `).join('')}
        </div>
        <label class="mwt-crosshair-slider">
          <span>准星大小 <b data-crosshair-value="size">44 px</b></span>
          <input type="range" min="24" max="72" step="2" data-crosshair-slider="size" aria-label="准星大小">
        </label>
        <div class="mwt-crosshair-section-title">配色</div>
        <div class="mwt-crosshair-colors">
          ${MWT_CROSSHAIR_COLORS.map(item => `
            <button type="button" class="mwt-crosshair-color" data-crosshair-color="${item.color}" aria-pressed="false" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>
          `).join('')}
        </div>
        <label class="mwt-crosshair-slider">
          <span>准星不透明度 <b data-crosshair-value="opacity">95%</b></span>
          <input type="range" min="0.35" max="1.0" step="0.05" data-crosshair-slider="opacity" aria-label="准星不透明度">
        </label>
        <div class="mwt-crosshair-footer">
          <button type="button" class="mwt-crosshair-btn" data-crosshair-action="reset">恢复默认</button>
          <button type="button" class="mwt-crosshair-btn" data-crosshair-action="close">关闭 (Esc)</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  let active = false;
  let cursorHidden = false;
  let lastPlayer = null;
  let modalOpenedAt = 0;

  const lifetime = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const bind = (target, type, handler, opts) => {
    const normalized = typeof opts === 'boolean' ? { capture: opts } : (opts || {});
    if (lifetime) target.addEventListener(type, handler, { ...normalized, signal: lifetime.signal });
    else target.addEventListener(type, handler, opts);
  };

  function isTouchUiActive() {
    try {
      const dbg = window.__mwtTouch?.getDebugState?.();
      if (dbg) return Boolean(dbg.enabled && !dbg.collapsed);
      const touchState = window.MwtTouch?.getState?.();
      if (touchState) return Boolean(touchState.enabled) && !touchState.collapsed;
    } catch {}
    const touchRoot = document.querySelector('[data-mwt-touch-root], .mwt-touch-root');
    if (!touchRoot || touchRoot.hidden) return false;
    const rootStyle = getComputedStyle(touchRoot);
    if (rootStyle.display === 'none' || rootStyle.visibility === 'hidden' || rootStyle.opacity === '0') return false;
    for (const el of touchRoot.querySelectorAll('.mwt-touch-btn, .mwt-touch-zone')) {
      if (el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    return false;
  }

  function hasModal() {
    if (!modalEl.hidden) {
      const cs = getComputedStyle(modalEl);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    if (isTouchUiActive()) return true;
    for (const el of document.querySelectorAll(MWT_CROSSHAIR_MODAL_SELECTOR)) {
      if (el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    return false;
  }

  function setCursorHidden(hidden) {
    const next = Boolean(hidden);
    if (cursorHidden === next && !next) return;
    cursorHidden = next;
    stage.classList.toggle('mwt-crosshair-active', next);
    const player = getPlayerSafe();
    if (lastPlayer && lastPlayer !== player) {
      try { lastPlayer.classList.remove('mwt-hide-cursor'); } catch {}
    }
    if (!player) { lastPlayer = null; return; }
    const root = player.shadowRoot;
    if (root) {
      let style = null;
      try { style = root.querySelector('#mwt-hide-cursor-style'); } catch {}
      if (!style) {
        style = document.createElement('style');
        style.id = 'mwt-hide-cursor-style';
        style.textContent = ':host(.mwt-hide-cursor), :host(.mwt-hide-cursor) canvas { cursor: none !important; }';
        root.append(style);
      }
    }
    player.classList.toggle('mwt-hide-cursor', next);
    lastPlayer = player;
  }

  function hide() {
    if (active) {
      active = false;
      crosshair.classList.remove('is-visible');
    }
    setCursorHidden(false);
  }

  function isCrosshairVisible() {
    if (config.style === 'off' || !active) return false;
    if (!crosshair.isConnected) return false;
    const cs = getComputedStyle(crosshair);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const rect = crosshair.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function paintPreview() {
    const svg = mwtCrosshairSvgMarkup(config.style, config.color);
    for (const aim of modalEl.querySelectorAll('[data-crosshair-preview]')) {
      if (config.style === 'off') {
        aim.classList.add('is-off');
        aim.style.width = '';
        aim.style.height = '';
        aim.style.opacity = '';
        aim.innerHTML = '<span class="mwt-crosshair-off-label">系统鼠标</span>';
      } else {
        aim.classList.remove('is-off');
        aim.style.width = `${config.size}px`;
        aim.style.height = `${config.size}px`;
        aim.style.opacity = String(config.opacity);
        aim.innerHTML = svg;
      }
    }
    for (const thumb of modalEl.querySelectorAll('[data-crosshair-thumb]')) {
      const style = thumb.dataset.crosshairThumb;
      thumb.innerHTML = style === 'off'
        ? '<span class="mwt-crosshair-thumb-off">⊘</span>'
        : mwtCrosshairSvgMarkup(style, config.color);
    }
  }

  function syncModal() {
    for (const card of modalEl.querySelectorAll('[data-crosshair-style]')) {
      const activeCard = card.dataset.crosshairStyle === config.style;
      card.classList.toggle('is-active', activeCard);
      card.setAttribute('aria-pressed', activeCard ? 'true' : 'false');
    }
    for (const btn of modalEl.querySelectorAll('[data-crosshair-color]')) {
      const activeColor = btn.dataset.crosshairColor.toLowerCase() === config.color.toLowerCase();
      btn.classList.toggle('is-active', activeColor);
      btn.setAttribute('aria-pressed', activeColor ? 'true' : 'false');
    }
    const sizeInput = modalEl.querySelector('[data-crosshair-slider="size"]');
    const sizeLabel = modalEl.querySelector('[data-crosshair-value="size"]');
    if (sizeInput) sizeInput.value = String(config.size);
    if (sizeLabel) sizeLabel.textContent = `${config.size} px`;
    const opacityInput = modalEl.querySelector('[data-crosshair-slider="opacity"]');
    const opacityLabel = modalEl.querySelector('[data-crosshair-value="opacity"]');
    if (opacityInput) opacityInput.value = String(config.opacity);
    if (opacityLabel) opacityLabel.textContent = `${Math.round(config.opacity * 100)}%`;
    paintPreview();
  }

  function applyCrosshair() {
    const half = config.size / 2;
    crosshair.style.width = `${config.size}px`;
    crosshair.style.height = `${config.size}px`;
    crosshair.style.margin = `${-half}px 0 0 ${-half}px`;
    crosshair.style.opacity = String(config.opacity);
    crosshair.innerHTML = config.style === 'off' ? '' : mwtCrosshairSvgMarkup(config.style, config.color);

    const pill = document.querySelector('[data-mwt-touch-pill="crosshair"]');
    if (pill) pill.classList.toggle('is-active', config.style !== 'off');

    if (config.style === 'off') {
      hide();
    } else if (isCrosshairVisible()) {
      setCursorHidden(true);
    } else {
      setCursorHidden(false);
    }
  }

  function onPointerMove(event) {
    if (event.pointerType !== 'mouse') { hide(); return; }
    if (config.style === 'off') { hide(); return; }
    const rect = stage.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
    const blocked = event.target instanceof Element && event.target.closest(MWT_CROSSHAIR_BLOCK_SELECTOR);
    if (!inside || hasModal() || blocked) { hide(); return; }
    if (!crosshair.isConnected) stage.append(crosshair);
    crosshair.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0)`;
    if (!active) {
      active = true;
      crosshair.classList.add('is-visible');
    }
    if (isCrosshairVisible()) setCursorHidden(true);
    else setCursorHidden(false);
  }

  function setConfig(partial) {
    const next = { ...config };
    if (partial && typeof partial === 'object') {
      if (typeof partial.style === 'string' && mwtCrosshairFindStyle(partial.style)) next.style = partial.style;
      if (partial.size !== undefined && Number.isFinite(Number(partial.size))) next.size = mwtCrosshairClampSize(partial.size, next.size);
      if (typeof partial.color === 'string' && mwtCrosshairFindColor(partial.color)) next.color = mwtCrosshairFindColor(partial.color).color;
      if (partial.opacity !== undefined && Number.isFinite(Number(partial.opacity))) next.opacity = mwtCrosshairClampOpacity(partial.opacity, next.opacity);
    }
    config = mwtCrosshairNormalizeConfig(next);
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal();
    return getConfig();
  }

  function setStyle(style) {
    if (!mwtCrosshairFindStyle(style)) return config.style;
    return setConfig({ style }).style;
  }

  function setColor(color) {
    const found = mwtCrosshairFindColor(color);
    if (!found) return config.color;
    return setConfig({ color: found.color }).color;
  }

  function setSize(size) {
    return setConfig({ size }).size;
  }

  function setOpacity(opacity) {
    return setConfig({ opacity }).opacity;
  }

  function resetDefaults() {
    config = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal();
    return getConfig();
  }

  function getConfig() {
    return { ...config };
  }

  function open() {
    if (!modalEl.hidden) return;
    modalOpenedAt = performance.now();
    hide();
    modalEl.hidden = false;
    syncModal();
  }

  function close() {
    if (modalEl.hidden) return;
    modalEl.hidden = true;
  }

  modalEl.addEventListener('click', event => {
    const target = event.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;
    const styleBtn = target.closest('[data-crosshair-style]');
    if (styleBtn) {
      setStyle(styleBtn.dataset.crosshairStyle);
      return;
    }
    const colorBtn = target.closest('[data-crosshair-color]');
    if (colorBtn) {
      setColor(colorBtn.dataset.crosshairColor);
      return;
    }
    const actionBtn = target.closest('[data-crosshair-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.crosshairAction;
    if (action === 'close') close();
    else if (action === 'reset') resetDefaults();
  });

  modalEl.addEventListener('input', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const slider = target.dataset.crosshairSlider;
    if (slider === 'size') setConfig({ size: Number(target.value) });
    else if (slider === 'opacity') setConfig({ opacity: Number(target.value) });
  });

  bind(document, 'keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });

  bind(window, 'pointermove', onPointerMove, { passive: true, capture: true });
  bind(window, 'pointerdown', event => { if (event.pointerType !== 'mouse') hide(); }, { passive: true, capture: true });
  bind(window, 'pointercancel', hide, { passive: true, capture: true });
  bind(window, 'touchstart', hide, { passive: true, capture: true });
  bind(window, 'pointerout', event => { if (!event.relatedTarget) hide(); }, true);
  bind(window, 'blur', hide);
  bind(window, 'pagehide', hide);
  bind(document, 'mouseleave', hide);
  bind(document, 'visibilitychange', () => { if (document.hidden) hide(); });

  const modalObserver = new MutationObserver(() => { if (hasModal()) hide(); });
  modalObserver.observe(document.body, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    try { lifetime?.abort(); } catch {}
    try { modalObserver.disconnect(); } catch {}
    try { modalEl.remove(); } catch {}
    hide();
  }

  const controller = {
    modalEl,
    crosshairEl: crosshair,
    open,
    close,
    getConfig,
    setConfig,
    setStyle,
    setColor,
    setSize,
    setOpacity,
    resetDefaults,
    apply: applyCrosshair,
    hasModal,
    hide,
    getPlayer: getPlayerSafe,
    getDebugState: () => ({
      style: config.style,
      size: config.size,
      color: config.color,
      opacity: config.opacity,
      active: Boolean(active),
      visible: isCrosshairVisible(),
      cursorHidden: Boolean(cursorHidden),
      modalOpen: !modalEl.hidden,
      hasModal: hasModal(),
      touchUiActive: isTouchUiActive(),
      mountedInStage: crosshair.parentNode === stage,
    }),
    destroy,
  };

  window.__mwtCrosshair = controller;
  window.MwtCrosshair = Object.assign({}, window.MwtCrosshair || {}, {
    controller,
    open,
    close,
    getConfig,
    setConfig,
    setStyle,
    setColor,
    setSize,
    setOpacity,
    resetDefaults,
    getDebugState: controller.getDebugState,
  });

  applyCrosshair();
  syncModal();
  hide();
  return controller;
}

const mountCrosshairControl = createCrosshairControl;

export { createCrosshairControl, mountCrosshairControl };
