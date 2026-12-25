// 电脑端准星设置：7 种分部件准星样式（含战术箭簇）、开火动态扩散、自定义中心点（防散光重影）、
// 内置全屏可用 RGB 调色盘、尺寸/透明度持久化与暗底/亮底实时 1:1 试射预览，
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
  centerDotMode: 'same',
  centerDotColor: '#ff3b30',
  fireSpread: true,
  spreadAmount: 5,
});

const MWT_CROSSHAIR_STYLES = [
  { style: 'tech', title: '科技十字', desc: '深色描边 + 四向十字 + 外圈虚线 + 可调中心点' },
  { style: 'arrow', title: '战术箭簇', desc: '四向刻度箭簇 + 方形中心点，开火分向扩散' },
  { style: 'dot', title: '圆环准星', desc: '干净单环 + 可调中心点' },
  { style: 'sniper', title: '狙击细十字', desc: '细长十字刻度线 + 可调中心点' },
  { style: 'bold', title: '醒目粗十字', desc: '加粗高对比十字，满屏弹幕不丢' },
  { style: 'triangle', title: '战术三角', desc: '三向缺口战术准星 + 可调中心点' },
  { style: 'off', title: '关闭（系统鼠标）', desc: '不显示准星，使用系统默认鼠标指针' },
];

const MWT_CROSSHAIR_COLORS = [
  { color: '#38f2ff', name: '科技青' },
  { color: '#84ff00', name: '战术酸绿' },
  { color: '#ff3b30', name: '战术红' },
  { color: '#22c55e', name: '荧光绿' },
  { color: '#facc15', name: '亮金黄' },
  { color: '#ffffff', name: '纯白' },
];

const MWT_CROSSHAIR_DOT_COLORS = [
  { color: '#ff3b30', name: '经典红' },
  { color: '#ffffff', name: '纯白' },
  { color: '#84ff00', name: '战术酸绿' },
  { color: '#38f2ff', name: '科技青' },
  { color: '#facc15', name: '亮金黄' },
  { color: '#f43f5e', name: '洋红' },
];

const MWT_CROSSHAIR_MODAL_SELECTOR =
  '.mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-save-guard-backdrop, .mwt-lock-overlay, .mwt-hud-layout-overlay, .mwt-hud-layout-panel, #boot';
const MWT_CROSSHAIR_BLOCK_SELECTOR =
  '.mwt-touch-pill, .mwt-touch-btn, .mwt-touch-banner, #controls, footer, button, a, input, select, textarea, label, .mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-save-guard-backdrop, .mwt-lock-overlay, .mwt-hud-layout-overlay, .mwt-hud-layout-panel';

function mwtCrosshairFindStyle(style) {
  return MWT_CROSSHAIR_STYLES.find(item => item.style === style) || null;
}

function mwtCrosshairNormalizeHex(value) {
  if (typeof value !== 'string') return null;
  let hex = value.trim().toLowerCase();
  if (!hex) return null;
  if (!hex.startsWith('#')) hex = `#${hex}`;
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  if (/^#[0-9a-f]{6}$/.test(hex)) return hex;
  return null;
}

function mwtCrosshairHexToRgb(hex) {
  const clean = mwtCrosshairNormalizeHex(hex) || '#38f2ff';
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

function mwtCrosshairRgbToHex(r, g, b) {
  const clamp = v => Math.min(255, Math.max(0, Math.round(Number(v) || 0)));
  const toHex = v => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mwtCrosshairRgbToHsv(r, g, b) {
  const rn = Math.min(255, Math.max(0, r)) / 255;
  const gn = Math.min(255, Math.max(0, g)) / 255;
  const bn = Math.min(255, Math.max(0, b)) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function mwtCrosshairHsvToRgb(h, s, v) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = Math.min(1, Math.max(0, Number(s) || 0));
  const vv = Math.min(1, Math.max(0, Number(v) || 0));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hh < 60) { r1 = c; g1 = x; }
  else if (hh < 120) { r1 = x; g1 = c; }
  else if (hh < 180) { g1 = c; b1 = x; }
  else if (hh < 240) { g1 = x; b1 = c; }
  else if (hh < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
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

function mwtCrosshairClampSpread(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.spreadAmount) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(10, Math.max(2, Math.round(n)));
}

function mwtCrosshairNormalizeDotMode(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.centerDotMode) {
  if (value === 'same' || value === 'custom' || value === 'none') return value;
  return fallback;
}

function mwtCrosshairNormalizeConfig(raw) {
  const base = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
  if (!raw || typeof raw !== 'object') return base;
  const style = mwtCrosshairFindStyle(raw.style);
  if (style) base.style = style.style;
  base.size = mwtCrosshairClampSize(raw.size, base.size);
  const color = mwtCrosshairNormalizeHex(raw.color);
  if (color) base.color = color;
  base.opacity = mwtCrosshairClampOpacity(raw.opacity, base.opacity);
  base.centerDotMode = mwtCrosshairNormalizeDotMode(raw.centerDotMode, base.centerDotMode);
  const dotColor = mwtCrosshairNormalizeHex(raw.centerDotColor);
  if (dotColor) base.centerDotColor = dotColor;
  if (typeof raw.fireSpread === 'boolean') base.fireSpread = raw.fireSpread;
  base.spreadAmount = mwtCrosshairClampSpread(raw.spreadAmount, base.spreadAmount);
  return base;
}

function mwtCrosshairResolveDotColor(config) {
  if (!config || config.centerDotMode === 'none') return null;
  if (config.centerDotMode === 'custom') {
    return mwtCrosshairNormalizeHex(config.centerDotColor) || MWT_CROSSHAIR_DEFAULT_CONFIG.centerDotColor;
  }
  return mwtCrosshairNormalizeHex(config.color) || MWT_CROSSHAIR_DEFAULT_CONFIG.color;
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

function mwtCrosshairArrowArmMarkup(c, angle) {
  const transformAttr = angle ? ` transform="rotate(${angle} 16 16)"` : '';
  return `<g${transformAttr}>
    <g fill="none" stroke="#030a12" stroke-opacity=".86" stroke-linecap="square" stroke-linejoin="miter" stroke-width="2.2">
      <path d="M13.2 1.6H18.8"/>
      <path d="M16 1.6V10.0"/>
      <path d="M14.2 4.8H17.8"/>
      <path d="M14.8 7.5H17.2"/>
      <path d="M16 11.4L14.8 8.6H17.2Z" fill="#030a12" stroke-width="1.4"/>
    </g>
    <g fill="none" stroke="${c}" stroke-linecap="square" stroke-linejoin="miter" stroke-width="1.2">
      <path d="M13.2 1.6H18.8"/>
      <path d="M16 1.6V10.0"/>
      <path d="M14.2 4.8H17.8"/>
      <path d="M14.8 7.5H17.2"/>
      <path d="M16 11.4L14.8 8.6H17.2Z" fill="${c}" stroke-width=".35"/>
    </g>
  </g>`;
}

function mwtCrosshairCenterCircleMarkup(dotColor, outerR, innerR) {
  if (!dotColor) return '';
  return `<g data-ch-part="center">
    <circle cx="16" cy="16" r="${outerR}" fill="#030a12" fill-opacity=".86"/>
    <circle cx="16" cy="16" r="${innerR}" fill="${dotColor}"/>
  </g>`;
}

function mwtCrosshairSvgMarkup(style, color, dotColor) {
  const c = mwtCrosshairNormalizeHex(color) || MWT_CROSSHAIR_DEFAULT_CONFIG.color;
  const resolvedDot = dotColor === undefined ? c : dotColor;
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" overflow="visible" aria-hidden="true">';

  if (style === 'tech') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="ring">
          <circle cx="16" cy="16" r="12.4" stroke="${c}" stroke-opacity=".52" stroke-width=".8" stroke-dasharray="1.6 2.8" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="9.4" stroke="#030a12" stroke-opacity=".85" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="9.4" stroke="${c}" stroke-opacity=".8" stroke-width=".85" vector-effect="non-scaling-stroke"/>
        </g>
        <g data-ch-part="top">
          <path d="M16 2.2V11.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M16 2.6V11" stroke="${c}" stroke-width="1.75"/>
          <path d="M16 5.2V10.4" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 20.8V29.8" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M16 21V29.4" stroke="${c}" stroke-width="1.75"/>
          <path d="M16 21.6V26.8" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.2 16H11.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M2.6 16H11" stroke="${c}" stroke-width="1.75"/>
          <path d="M5.2 16H10.4" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="right">
          <path d="M20.8 16H29.8" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M21 16H29.4" stroke="${c}" stroke-width="1.75"/>
          <path d="M21.6 16H26.8" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.2, 1.25)}
      </g>
    </svg>`;
  }

  if (style === 'arrow') {
    const squareCenter = resolvedDot
      ? `<g data-ch-part="center">
          <rect x="14.35" y="14.35" width="3.3" height="3.3" rx=".25" fill="#030a12" fill-opacity=".9" stroke="#030a12" stroke-opacity=".9" stroke-width="1.2"/>
          <rect x="14.6" y="14.6" width="2.8" height="2.8" rx=".15" fill="${resolvedDot}"/>
        </g>`
      : '';
    return `${open}
      <g>
        <g data-ch-part="top">${mwtCrosshairArrowArmMarkup(c, 0)}</g>
        <g data-ch-part="right">${mwtCrosshairArrowArmMarkup(c, 90)}</g>
        <g data-ch-part="bottom">${mwtCrosshairArrowArmMarkup(c, 180)}</g>
        <g data-ch-part="left">${mwtCrosshairArrowArmMarkup(c, 270)}</g>
        ${squareCenter}
      </g>
    </svg>`;
  }

  if (style === 'dot') {
    return `${open}
      <g fill="none">
        <g data-ch-part="ring-plain">
          <circle cx="16" cy="16" r="11.4" stroke="#030a12" stroke-opacity=".82" stroke-width="2.8" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="11.4" stroke="${c}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 3.0, 1.95)}
      </g>
    </svg>`;
  }

  if (style === 'sniper') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="top">
          <path d="M16 2.2V12.5" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M16 2.8V12.2" stroke="${c}" stroke-width=".95"/>
          <path d="M14.3 7.5H17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M14.5 7.5H17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 19.5V29.8" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M16 19.8V29.2" stroke="${c}" stroke-width=".95"/>
          <path d="M14.3 24.5H17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M14.5 24.5H17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.2 16H12.5" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M2.8 16H12.2" stroke="${c}" stroke-width=".95"/>
          <path d="M7.5 14.3V17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M7.5 14.5V17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="right">
          <path d="M19.5 16H29.8" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M19.8 16H29.2" stroke="${c}" stroke-width=".95"/>
          <path d="M24.5 14.3V17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M24.5 14.5V17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.2, 1.3)}
      </g>
    </svg>`;
  }

  if (style === 'bold') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="top">
          <path d="M16 2.6V11.2" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M16 3.2V10.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 20.8V29.4" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M16 21.2V28.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.6 16H11.2" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M3.2 16H10.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="right">
          <path d="M20.8 16H29.4" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M21.2 16H28.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.7, 1.55)}
      </g>
    </svg>`;
  }

  if (style === 'triangle') {
    return `${open}
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <g data-ch-part="tri-tl">
          <path d="M13.9 7.8L7.6 19.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M13.9 7.8L7.6 19.2" stroke="${c}" stroke-width="1.75"/>
        </g>
        <g data-ch-part="tri-tr">
          <path d="M18.1 7.8L24.4 19.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M18.1 7.8L24.4 19.2" stroke="${c}" stroke-width="1.75"/>
        </g>
        <g data-ch-part="tri-b">
          <path d="M8.6 23H23.4" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M8.6 23H23.4" stroke="${c}" stroke-width="1.75"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.5, 1.5)}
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
      --mwt-spread: 0;
    }
    #mwt-crosshair.is-visible { display: block; }
    #mwt-crosshair svg { display: block; width: 100%; height: 100%; overflow: visible; }
    #mwt-crosshair [data-ch-part],
    .mwt-crosshair-preview-aim [data-ch-part] {
      transform-box: view-box;
    }
    #mwt-crosshair [data-ch-part="top"],
    .mwt-crosshair-preview-aim [data-ch-part="top"] {
      transform: translateY(calc(var(--mwt-spread, 0) * -1px));
    }
    #mwt-crosshair [data-ch-part="bottom"],
    .mwt-crosshair-preview-aim [data-ch-part="bottom"] {
      transform: translateY(calc(var(--mwt-spread, 0) * 1px));
    }
    #mwt-crosshair [data-ch-part="left"],
    .mwt-crosshair-preview-aim [data-ch-part="left"] {
      transform: translateX(calc(var(--mwt-spread, 0) * -1px));
    }
    #mwt-crosshair [data-ch-part="right"],
    .mwt-crosshair-preview-aim [data-ch-part="right"] {
      transform: translateX(calc(var(--mwt-spread, 0) * 1px));
    }
    #mwt-crosshair [data-ch-part="ring"],
    .mwt-crosshair-preview-aim [data-ch-part="ring"] {
      transform-origin: 16px 16px;
      transform: scale(calc(1 + var(--mwt-spread, 0) * 0.055)) rotate(calc(var(--mwt-spread, 0) * 2.2deg));
    }
    #mwt-crosshair [data-ch-part="ring-plain"],
    .mwt-crosshair-preview-aim [data-ch-part="ring-plain"] {
      transform-origin: 16px 16px;
      transform: scale(calc(1 + var(--mwt-spread, 0) * 0.06));
    }
    #mwt-crosshair [data-ch-part="tri-tl"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-tl"] {
      transform: translate(calc(var(--mwt-spread, 0) * -0.866px), calc(var(--mwt-spread, 0) * -0.5px));
    }
    #mwt-crosshair [data-ch-part="tri-tr"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-tr"] {
      transform: translate(calc(var(--mwt-spread, 0) * 0.866px), calc(var(--mwt-spread, 0) * -0.5px));
    }
    #mwt-crosshair [data-ch-part="tri-b"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-b"] {
      transform: translateY(calc(var(--mwt-spread, 0) * 1px));
    }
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
      padding: 14px;
    }
    .mwt-crosshair-backdrop[hidden] { display: none; }
    .mwt-crosshair-dialog {
      width: min(740px, 100%);
      max-height: min(94dvh, 900px);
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
      padding: 13px 18px;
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
      padding: 14px 18px 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .mwt-crosshair-section-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mwt-crosshair-section-title {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 700;
      color: #7fd4ff;
      letter-spacing: .5px;
    }
    .mwt-crosshair-hint {
      font-size: 11px;
      color: #8fa3b6;
    }
    .mwt-crosshair-demo-btn {
      background: #132334;
      color: #c3d2de;
      border: 1px solid #2f4b66;
      border-radius: 999px;
      padding: 3px 11px;
      font: inherit;
      font-size: 11.5px;
      cursor: pointer;
    }
    .mwt-crosshair-demo-btn:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-demo-btn.is-active {
      background: rgba(56, 242, 255, 0.16);
      border-color: #38f2ff;
      color: #7ef6ff;
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.25) inset;
    }
    .mwt-crosshair-preview {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .mwt-crosshair-preview-pane {
      position: relative;
      height: 128px;
      border-radius: 8px;
      border: 1px solid #2b4258;
      display: grid;
      place-items: center;
      overflow: hidden;
      cursor: crosshair;
      user-select: none;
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
    .mwt-crosshair-preview-tip {
      position: absolute;
      bottom: 5px;
      right: 8px;
      font-size: 10px;
      color: #6b8499;
      pointer-events: none;
    }
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-preview-label,
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-preview-tip { color: #4b6172; }
    .mwt-crosshair-preview-aim {
      display: grid;
      place-items: center;
      flex: none;
      --mwt-spread: 0;
      pointer-events: none;
    }
    .mwt-crosshair-preview-aim svg { display: block; width: 100%; height: 100%; overflow: visible; }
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
    @media (max-width: 580px) {
      .mwt-crosshair-styles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .mwt-crosshair-preview-pane { height: 108px; }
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
      padding: 8px 10px;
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
      line-height: 1.32;
      color: #8fa3b6;
    }
    .mwt-crosshair-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      align-items: center;
    }
    @media (max-width: 560px) {
      .mwt-crosshair-grid-2 { grid-template-columns: 1fr; }
    }
    .mwt-crosshair-slider {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
    }
    .mwt-crosshair-slider.is-disabled { opacity: .48; }
    .mwt-crosshair-slider span { display: flex; justify-content: space-between; color: #c3d2de; }
    .mwt-crosshair-slider b {
      color: #7fd4ff;
      font: 600 13px/1.4 ui-monospace, Consolas, monospace;
    }
    .mwt-crosshair-slider input { width: 100%; accent-color: #38f2ff; }
    .mwt-crosshair-spread-bar {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 14px;
      align-items: center;
      padding: 10px 12px;
      border-radius: 8px;
      background: #101b28;
      border: 1px solid #24384c;
    }
    @media (max-width: 560px) {
      .mwt-crosshair-spread-bar { grid-template-columns: 1fr; gap: 8px; }
    }
    .mwt-crosshair-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      font-size: 13px;
      color: #e4eff8;
      user-select: none;
    }
    .mwt-crosshair-toggle input {
      width: 16px;
      height: 16px;
      accent-color: #38f2ff;
      cursor: pointer;
    }
    .mwt-crosshair-colors { display: flex; flex-wrap: wrap; gap: 7px; }
    .mwt-crosshair-color {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #111c2a;
      color: #c3d2de;
      border: 1px solid #2b4157;
      border-radius: 999px;
      padding: 4px 10px 4px 6px;
      cursor: pointer;
      font: inherit;
      font-size: 12px;
    }
    .mwt-crosshair-color:hover { border-color: #4d6b89; color: #fff; }
    .mwt-crosshair-color.is-active {
      border-color: #38f2ff;
      color: #fff;
      background: rgba(56, 242, 255, 0.12);
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.35) inset;
    }
    .mwt-crosshair-color i {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.45);
      flex: none;
    }
    .mwt-crosshair-color i.is-rainbow {
      background: conic-gradient(#ff3b30, #facc15, #22c55e, #38f2ff, #6366f1, #ec4899, #ff3b30);
    }
    .mwt-crosshair-color i.is-none {
      background: linear-gradient(135deg, transparent 43%, #ef4444 43%, #ef4444 57%, transparent 57%), #1a2634;
    }
    .mwt-crosshair-palette {
      border-radius: 10px;
      border: 1px solid #30506d;
      background: #0b141f;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35) inset;
    }
    .mwt-crosshair-palette[hidden] { display: none; }
    .mwt-crosshair-palette-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12.5px;
      color: #9edcff;
      font-weight: 700;
    }
    .mwt-crosshair-palette-close {
      background: #1a2736;
      color: #b7c8d7;
      border: 1px solid #354c63;
      border-radius: 5px;
      padding: 2px 9px;
      font-size: 11.5px;
      cursor: pointer;
    }
    .mwt-crosshair-palette-close:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-palette-grid {
      display: grid;
      grid-template-columns: 210px 1fr;
      gap: 14px;
      align-items: stretch;
    }
    @media (max-width: 580px) {
      .mwt-crosshair-palette-grid { grid-template-columns: 1fr; }
    }
    .mwt-crosshair-sv-wrap {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mwt-crosshair-sv {
      position: relative;
      width: 100%;
      height: 132px;
      border-radius: 7px;
      border: 1px solid #324c66;
      background-color: #38f2ff;
      background-image:
        linear-gradient(to top, #000000, rgba(0, 0, 0, 0)),
        linear-gradient(to right, #ffffff, rgba(255, 255, 255, 0));
      cursor: crosshair;
      touch-action: none;
      user-select: none;
      overflow: hidden;
    }
    .mwt-crosshair-sv-cursor {
      position: absolute;
      width: 13px;
      height: 13px;
      margin: -6.5px 0 0 -6.5px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      box-shadow: 0 0 0 1.5px #030a12, 0 2px 6px rgba(0, 0, 0, 0.7);
      pointer-events: none;
      left: 100%;
      top: 0%;
    }
    .mwt-crosshair-hue {
      position: relative;
      width: 100%;
      height: 16px;
      border-radius: 999px;
      border: 1px solid #324c66;
      background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
      cursor: ew-resize;
      touch-action: none;
      user-select: none;
    }
    .mwt-crosshair-hue-cursor {
      position: absolute;
      top: 50%;
      width: 12px;
      height: 18px;
      margin: -9px 0 0 -6px;
      border-radius: 4px;
      background: #fff;
      border: 2px solid #030a12;
      box-shadow: 0 1px 5px rgba(0, 0, 0, 0.65);
      pointer-events: none;
      left: 50%;
    }
    .mwt-crosshair-rgb-col {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-crosshair-rgb-row {
      display: grid;
      grid-template-columns: 20px 1fr 56px;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }
    .mwt-crosshair-rgb-row b {
      text-align: center;
      font: 700 12px/1 ui-monospace, Consolas, monospace;
    }
    .mwt-crosshair-rgb-row b.ch-r { color: #ff6b6b; }
    .mwt-crosshair-rgb-row b.ch-g { color: #51cf66; }
    .mwt-crosshair-rgb-row b.ch-b { color: #4dabf7; }
    .mwt-crosshair-rgb-row input[type="range"] {
      width: 100%;
      height: 8px;
      appearance: none;
      border-radius: 999px;
      border: 1px solid #2b4257;
      outline: none;
      cursor: pointer;
    }
    .mwt-crosshair-rgb-row input[type="range"]::-webkit-slider-thumb {
      appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #09131f;
      box-shadow: 0 0 4px rgba(0, 0, 0, 0.6);
    }
    .mwt-crosshair-rgb-row input[type="number"],
    .mwt-crosshair-hex-input {
      background: #122030;
      color: #e8f3fc;
      border: 1px solid #304b66;
      border-radius: 5px;
      padding: 3px 6px;
      font: 600 12px/1.3 ui-monospace, Consolas, monospace;
      width: 100%;
      box-sizing: border-box;
    }
    .mwt-crosshair-rgb-row input[type="number"]:focus,
    .mwt-crosshair-hex-input:focus {
      outline: none;
      border-color: #38f2ff;
    }
    .mwt-crosshair-hex-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-crosshair-swatch {
      width: 30px;
      height: 26px;
      border-radius: 5px;
      border: 1px solid rgba(255, 255, 255, 0.35);
      flex: none;
    }
    .mwt-crosshair-hex-row span {
      font-size: 11.5px;
      color: #8fa3b6;
      white-space: nowrap;
    }
    .mwt-crosshair-hex-input {
      width: 96px;
      text-transform: uppercase;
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
        <div class="mwt-crosshair-section-row">
          <div class="mwt-crosshair-section-title">实时 1:1 预览 <span class="mwt-crosshair-hint">（在预览框内按住左键可试射体验扩散）</span></div>
          <button type="button" class="mwt-crosshair-demo-btn" data-crosshair-action="toggle-demo" aria-pressed="false">▶ 试射演示</button>
        </div>
        <div class="mwt-crosshair-preview">
          <div class="mwt-crosshair-preview-pane is-dark" data-crosshair-preview-pane>
            <span class="mwt-crosshair-preview-label">暗底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
            <span class="mwt-crosshair-preview-tip">按住左键试射</span>
          </div>
          <div class="mwt-crosshair-preview-pane is-light" data-crosshair-preview-pane>
            <span class="mwt-crosshair-preview-label">亮底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
            <span class="mwt-crosshair-preview-tip">按住左键试射</span>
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

        <div class="mwt-crosshair-spread-bar">
          <label class="mwt-crosshair-toggle">
            <input type="checkbox" data-crosshair-toggle="fireSpread">
            <span>开火分部件动态扩散</span>
          </label>
          <label class="mwt-crosshair-slider" data-crosshair-spread-wrap>
            <span>扩散幅度 <b data-crosshair-value="spreadAmount">5（标准）</b></span>
            <input type="range" min="2" max="10" step="1" data-crosshair-slider="spreadAmount" aria-label="扩散幅度">
          </label>
        </div>

        <div class="mwt-crosshair-grid-2">
          <label class="mwt-crosshair-slider">
            <span>准星大小 <b data-crosshair-value="size">44 px</b></span>
            <input type="range" min="24" max="72" step="2" data-crosshair-slider="size" aria-label="准星大小">
          </label>
          <label class="mwt-crosshair-slider">
            <span>准星不透明度 <b data-crosshair-value="opacity">95%</b></span>
            <input type="range" min="0.35" max="1.0" step="0.05" data-crosshair-slider="opacity" aria-label="准星不透明度">
          </label>
        </div>

        <div class="mwt-crosshair-section-title">主色配色</div>
        <div class="mwt-crosshair-colors">
          ${MWT_CROSSHAIR_COLORS.map(item => `
            <button type="button" class="mwt-crosshair-color" data-crosshair-color="${item.color}" aria-pressed="false" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>
          `).join('')}
          <button type="button" class="mwt-crosshair-color" data-crosshair-palette-trigger="main" aria-expanded="false">
            <i class="is-rainbow" data-palette-badge="main"></i><span data-palette-label="main">更多颜色 (RGB)</span>
          </button>
        </div>

        <div class="mwt-crosshair-section-title">中心点配色 <span class="mwt-crosshair-hint">（散光玩家推荐「跟随主色」或「隐藏」，避免红蓝反差重影）</span></div>
        <div class="mwt-crosshair-colors">
          <button type="button" class="mwt-crosshair-color" data-crosshair-dot-mode="same" aria-pressed="false">
            <i data-dot-same-swatch style="background:${config.color}"></i><span>跟随主色（护眼）</span>
          </button>
          <button type="button" class="mwt-crosshair-color" data-crosshair-dot-mode="none" aria-pressed="false">
            <i class="is-none"></i><span>隐藏中心点</span>
          </button>
          ${MWT_CROSSHAIR_DOT_COLORS.map(item => `
            <button type="button" class="mwt-crosshair-color" data-crosshair-dot-color="${item.color}" aria-pressed="false" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>
          `).join('')}
          <button type="button" class="mwt-crosshair-color" data-crosshair-palette-trigger="center" aria-expanded="false">
            <i class="is-rainbow" data-palette-badge="center"></i><span data-palette-label="center">更多颜色 (RGB)</span>
          </button>
        </div>

        <div class="mwt-crosshair-palette" data-crosshair-palette hidden>
          <div class="mwt-crosshair-palette-head">
            <span data-palette-title>主色 · RGB 调色盘</span>
            <button type="button" class="mwt-crosshair-palette-close" data-crosshair-action="close-palette">收起调色盘</button>
          </div>
          <div class="mwt-crosshair-palette-grid">
            <div class="mwt-crosshair-sv-wrap">
              <div class="mwt-crosshair-sv" data-palette-sv>
                <div class="mwt-crosshair-sv-cursor" data-palette-sv-cursor></div>
              </div>
              <div class="mwt-crosshair-hue" data-palette-hue>
                <div class="mwt-crosshair-hue-cursor" data-palette-hue-cursor></div>
              </div>
            </div>
            <div class="mwt-crosshair-rgb-col">
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-r">R</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="r" aria-label="红色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="r" aria-label="红色数值">
              </label>
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-g">G</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="g" aria-label="绿色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="g" aria-label="绿色数值">
              </label>
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-b">B</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="b" aria-label="蓝色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="b" aria-label="蓝色数值">
              </label>
              <div class="mwt-crosshair-hex-row">
                <div class="mwt-crosshair-swatch" data-palette-swatch></div>
                <span>HEX 色号</span>
                <input type="text" maxlength="7" spellcheck="false" class="mwt-crosshair-hex-input" data-palette-hex aria-label="十六进制色号">
              </div>
            </div>
          </div>
        </div>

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

  // 开火扩散动画状态（游戏本体与预览区分离）
  let gameFiring = false;
  let gameFireStart = 0;
  let gameSpread = 0;
  let previewHolding = false;
  let previewFireStart = 0;
  let previewSpread = 0;
  let demoActive = false;
  let demoStart = 0;
  let spreadRaf = 0;
  let spreadLastTs = 0;

  // RGB 调色盘状态
  let paletteOpen = false;
  let paletteTarget = 'main'; // 'main' | 'center'
  let paletteHsv = mwtCrosshairRgbToHsv(56, 242, 255);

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

  function applySpreadCss() {
    crosshair.style.setProperty('--mwt-spread', gameSpread > 0.01 ? gameSpread.toFixed(3) : '0');
    if (!modalEl.hidden) {
      const val = previewSpread > 0.01 ? previewSpread.toFixed(3) : '0';
      for (const aim of modalEl.querySelectorAll('[data-crosshair-preview]')) {
        aim.style.setProperty('--mwt-spread', val);
      }
    }
  }

  function stepSpread(now) {
    const dt = spreadLastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - spreadLastTs) / 1000)) : 0.016;
    spreadLastTs = now;

    const canSpread = config.fireSpread && config.style !== 'off';
    const maxSpread = config.spreadAmount;

    if (canSpread && gameFiring) {
      const pulse = Math.sin((now - gameFireStart) * 0.052) * 0.2 * maxSpread;
      const target = Math.max(0.4, maxSpread * 0.82 + pulse);
      gameSpread += (target - gameSpread) * (1 - Math.exp(-dt * 28));
    } else if (gameSpread > 0) {
      gameSpread *= Math.exp(-dt * 14);
      if (gameSpread < 0.02) gameSpread = 0;
    }

    const demoFiring = !modalEl.hidden && demoActive && canSpread && (((now - demoStart) % 1150) < 580);
    if (!modalEl.hidden && canSpread && (previewHolding || demoFiring)) {
      const refStart = previewHolding ? previewFireStart : demoStart;
      const pulse = Math.sin((now - refStart) * 0.052) * 0.2 * maxSpread;
      const target = Math.max(0.4, maxSpread * 0.82 + pulse);
      previewSpread += (target - previewSpread) * (1 - Math.exp(-dt * 28));
    } else if (previewSpread > 0) {
      previewSpread *= Math.exp(-dt * 14);
      if (previewSpread < 0.02) previewSpread = 0;
    }

    applySpreadCss();

    const keepRunning =
      (canSpread && gameFiring) ||
      gameSpread > 0 ||
      (!modalEl.hidden && canSpread && (previewHolding || demoActive)) ||
      previewSpread > 0;

    if (keepRunning) {
      spreadRaf = requestAnimationFrame(stepSpread);
    } else {
      spreadRaf = 0;
      spreadLastTs = 0;
    }
  }

  function ensureSpreadLoop() {
    if (!spreadRaf) {
      spreadLastTs = 0;
      spreadRaf = requestAnimationFrame(stepSpread);
    }
  }

  function hide() {
    if (active) {
      active = false;
      crosshair.classList.remove('is-visible');
    }
    if (gameFiring) {
      gameFiring = false;
      if (gameSpread > 0) ensureSpreadLoop();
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

  function formatSpreadLabel(val) {
    if (val <= 3) return `${val}（微幅）`;
    if (val <= 6) return `${val}（标准）`;
    if (val <= 8) return `${val}（明显）`;
    return `${val}（大幅）`;
  }

  function syncPaletteUi(skipSource = null) {
    const paletteEl = modalEl.querySelector('[data-crosshair-palette]');
    if (!paletteEl) return;
    paletteEl.hidden = !paletteOpen;

    const mainTrigger = modalEl.querySelector('[data-crosshair-palette-trigger="main"]');
    const centerTrigger = modalEl.querySelector('[data-crosshair-palette-trigger="center"]');
    const mainPresetHit = MWT_CROSSHAIR_COLORS.some(item => item.color.toLowerCase() === config.color.toLowerCase());
    const centerPresetHit = MWT_CROSSHAIR_DOT_COLORS.some(item => item.color.toLowerCase() === config.centerDotColor.toLowerCase());

    if (mainTrigger) {
      const isCustom = !mainPresetHit;
      mainTrigger.classList.toggle('is-active', (paletteOpen && paletteTarget === 'main') || isCustom);
      mainTrigger.setAttribute('aria-expanded', paletteOpen && paletteTarget === 'main' ? 'true' : 'false');
      const badge = mainTrigger.querySelector('[data-palette-badge="main"]');
      const label = mainTrigger.querySelector('[data-palette-label="main"]');
      if (badge) {
        badge.classList.toggle('is-rainbow', !isCustom);
        badge.style.background = isCustom ? config.color : '';
      }
      if (label) label.textContent = isCustom ? `自定义 ${config.color.toUpperCase()}` : '更多颜色 (RGB)';
    }

    if (centerTrigger) {
      const isCustom = config.centerDotMode === 'custom' && !centerPresetHit;
      centerTrigger.classList.toggle('is-active', (paletteOpen && paletteTarget === 'center') || isCustom);
      centerTrigger.setAttribute('aria-expanded', paletteOpen && paletteTarget === 'center' ? 'true' : 'false');
      const badge = centerTrigger.querySelector('[data-palette-badge="center"]');
      const label = centerTrigger.querySelector('[data-palette-label="center"]');
      if (badge) {
        badge.classList.toggle('is-rainbow', !isCustom);
        badge.style.background = isCustom ? config.centerDotColor : '';
      }
      if (label) label.textContent = isCustom ? `自定义 ${config.centerDotColor.toUpperCase()}` : '更多颜色 (RGB)';
    }

    if (!paletteOpen) return;

    const titleEl = paletteEl.querySelector('[data-palette-title]');
    if (titleEl) {
      titleEl.textContent = paletteTarget === 'center' ? '中心点 · RGB 调色盘' : '准星主色 · RGB 调色盘';
    }

    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    const hex = mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b);
    const pureHueRgb = mwtCrosshairHsvToRgb(paletteHsv.h, 1, 1);
    const pureHueHex = mwtCrosshairRgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

    const svEl = paletteEl.querySelector('[data-palette-sv]');
    const svCursor = paletteEl.querySelector('[data-palette-sv-cursor]');
    const hueCursor = paletteEl.querySelector('[data-palette-hue-cursor]');
    if (svEl) svEl.style.backgroundColor = pureHueHex;
    if (svCursor) {
      svCursor.style.left = `${(paletteHsv.s * 100).toFixed(2)}%`;
      svCursor.style.top = `${((1 - paletteHsv.v) * 100).toFixed(2)}%`;
    }
    if (hueCursor) {
      hueCursor.style.left = `${((paletteHsv.h / 360) * 100).toFixed(2)}%`;
    }

    const channels = [
      { key: 'r', val: rgb.r, grad: `linear-gradient(to right, rgb(0,${rgb.g},${rgb.b}), rgb(255,${rgb.g},${rgb.b}))` },
      { key: 'g', val: rgb.g, grad: `linear-gradient(to right, rgb(${rgb.r},0,${rgb.b}), rgb(${rgb.r},255,${rgb.b}))` },
      { key: 'b', val: rgb.b, grad: `linear-gradient(to right, rgb(${rgb.r},${rgb.g},0), rgb(${rgb.r},${rgb.g},255))` },
    ];
    for (const ch of channels) {
      const slider = paletteEl.querySelector(`[data-palette-rgb-slider="${ch.key}"]`);
      const num = paletteEl.querySelector(`[data-palette-rgb-num="${ch.key}"]`);
      if (slider) {
        slider.style.background = ch.grad;
        if (skipSource !== `slider-${ch.key}`) slider.value = String(ch.val);
      }
      if (num && skipSource !== `num-${ch.key}`) {
        num.value = String(ch.val);
      }
    }

    const swatch = paletteEl.querySelector('[data-palette-swatch]');
    if (swatch) swatch.style.background = hex;
    const hexInput = paletteEl.querySelector('[data-palette-hex]');
    if (hexInput && skipSource !== 'hex') {
      hexInput.value = hex.toUpperCase();
    }
  }

  function loadPaletteHsvFromTarget() {
    const activeHex = paletteTarget === 'center'
      ? (config.centerDotMode === 'custom' ? config.centerDotColor : config.color)
      : config.color;
    const rgb = mwtCrosshairHexToRgb(activeHex);
    paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
  }

  function openPalette(target) {
    if (paletteOpen && paletteTarget === target) {
      paletteOpen = false;
      syncPaletteUi();
      return;
    }
    paletteTarget = target === 'center' ? 'center' : 'main';
    paletteOpen = true;
    loadPaletteHsvFromTarget();
    syncPaletteUi();
    const paletteEl = modalEl.querySelector('[data-crosshair-palette]');
    if (paletteEl) {
      try { paletteEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
    }
  }

  function closePalette() {
    if (!paletteOpen) return;
    paletteOpen = false;
    syncPaletteUi();
  }

  function applyPaletteColor(hex, skipSource = null) {
    const normalized = mwtCrosshairNormalizeHex(hex);
    if (!normalized) return;
    if (paletteTarget === 'center') {
      config = mwtCrosshairNormalizeConfig({
        ...config,
        centerDotMode: 'custom',
        centerDotColor: normalized,
      });
    } else {
      config = mwtCrosshairNormalizeConfig({
        ...config,
        color: normalized,
      });
    }
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal(skipSource);
  }

  function paintPreview() {
    const dotColor = mwtCrosshairResolveDotColor(config);
    const svg = mwtCrosshairSvgMarkup(config.style, config.color, dotColor);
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
        : mwtCrosshairSvgMarkup(style, config.color, dotColor);
    }
    applySpreadCss();
  }

  function syncModal(skipPaletteSource = null) {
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

    const sameSwatch = modalEl.querySelector('[data-dot-same-swatch]');
    if (sameSwatch) sameSwatch.style.background = config.color;
    for (const btn of modalEl.querySelectorAll('[data-crosshair-dot-mode]')) {
      const activeMode = btn.dataset.crosshairDotMode === config.centerDotMode;
      btn.classList.toggle('is-active', activeMode);
      btn.setAttribute('aria-pressed', activeMode ? 'true' : 'false');
    }
    for (const btn of modalEl.querySelectorAll('[data-crosshair-dot-color]')) {
      const activeDotColor =
        config.centerDotMode === 'custom' &&
        btn.dataset.crosshairDotColor.toLowerCase() === config.centerDotColor.toLowerCase();
      btn.classList.toggle('is-active', activeDotColor);
      btn.setAttribute('aria-pressed', activeDotColor ? 'true' : 'false');
    }

    const spreadToggle = modalEl.querySelector('[data-crosshair-toggle="fireSpread"]');
    const spreadWrap = modalEl.querySelector('[data-crosshair-spread-wrap]');
    const spreadInput = modalEl.querySelector('[data-crosshair-slider="spreadAmount"]');
    const spreadLabel = modalEl.querySelector('[data-crosshair-value="spreadAmount"]');
    if (spreadToggle) spreadToggle.checked = Boolean(config.fireSpread);
    if (spreadWrap) spreadWrap.classList.toggle('is-disabled', !config.fireSpread);
    if (spreadInput) {
      spreadInput.value = String(config.spreadAmount);
      spreadInput.disabled = !config.fireSpread;
    }
    if (spreadLabel) spreadLabel.textContent = formatSpreadLabel(config.spreadAmount);

    const demoBtn = modalEl.querySelector('[data-crosshair-action="toggle-demo"]');
    if (demoBtn) {
      demoBtn.classList.toggle('is-active', demoActive);
      demoBtn.setAttribute('aria-pressed', demoActive ? 'true' : 'false');
      demoBtn.textContent = demoActive ? '■ 停止演示' : '▶ 试射演示';
    }

    const sizeInput = modalEl.querySelector('[data-crosshair-slider="size"]');
    const sizeLabel = modalEl.querySelector('[data-crosshair-value="size"]');
    if (sizeInput) sizeInput.value = String(config.size);
    if (sizeLabel) sizeLabel.textContent = `${config.size} px`;
    const opacityInput = modalEl.querySelector('[data-crosshair-slider="opacity"]');
    const opacityLabel = modalEl.querySelector('[data-crosshair-value="opacity"]');
    if (opacityInput) opacityInput.value = String(config.opacity);
    if (opacityLabel) opacityLabel.textContent = `${Math.round(config.opacity * 100)}%`;

    syncPaletteUi(skipPaletteSource);
    paintPreview();
  }

  function applyCrosshair() {
    const half = config.size / 2;
    const dotColor = mwtCrosshairResolveDotColor(config);
    crosshair.style.width = `${config.size}px`;
    crosshair.style.height = `${config.size}px`;
    crosshair.style.margin = `${-half}px 0 0 ${-half}px`;
    crosshair.style.opacity = String(config.opacity);
    crosshair.innerHTML = config.style === 'off' ? '' : mwtCrosshairSvgMarkup(config.style, config.color, dotColor);

    const pill = document.querySelector('[data-mwt-touch-pill="crosshair"]');
    if (pill) pill.classList.toggle('is-active', config.style !== 'off');

    if (config.style === 'off') {
      hide();
    } else if (isCrosshairVisible()) {
      setCursorHidden(true);
    } else {
      setCursorHidden(false);
    }
    applySpreadCss();
  }

  function isStagePoint(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    return (
      clientX >= rect.left && clientX <= rect.right &&
      clientY >= rect.top && clientY <= rect.bottom
    );
  }

  function onPointerMove(event) {
    if (event.pointerType !== 'mouse') { hide(); return; }
    if (config.style === 'off') { hide(); return; }
    const inside = isStagePoint(event.clientX, event.clientY);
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

  function onWindowPointerDown(event) {
    if (event.pointerType !== 'mouse') { hide(); return; }
    if (event.button !== 0) return;
    if (config.style === 'off' || !config.fireSpread) return;
    if (!isStagePoint(event.clientX, event.clientY)) return;
    const blocked = event.target instanceof Element && event.target.closest(MWT_CROSSHAIR_BLOCK_SELECTOR);
    if (hasModal() || blocked) return;
    gameFiring = true;
    gameFireStart = performance.now();
    gameSpread = Math.max(gameSpread, config.spreadAmount * 0.92);
    applySpreadCss();
    ensureSpreadLoop();
  }

  function onWindowPointerUp(event) {
    if (event && event.pointerType === 'mouse' && event.button !== 0) return;
    if (gameFiring) {
      gameFiring = false;
      ensureSpreadLoop();
    }
    if (previewHolding) {
      previewHolding = false;
      ensureSpreadLoop();
    }
  }

  function setConfig(partial) {
    const next = { ...config };
    if (partial && typeof partial === 'object') {
      if (typeof partial.style === 'string' && mwtCrosshairFindStyle(partial.style)) next.style = partial.style;
      if (partial.size !== undefined && Number.isFinite(Number(partial.size))) next.size = mwtCrosshairClampSize(partial.size, next.size);
      const nextColor = typeof partial.color === 'string' ? mwtCrosshairNormalizeHex(partial.color) : null;
      if (nextColor) next.color = nextColor;
      if (partial.opacity !== undefined && Number.isFinite(Number(partial.opacity))) next.opacity = mwtCrosshairClampOpacity(partial.opacity, next.opacity);
      if (typeof partial.centerDotMode === 'string') next.centerDotMode = mwtCrosshairNormalizeDotMode(partial.centerDotMode, next.centerDotMode);
      const nextDotColor = typeof partial.centerDotColor === 'string' ? mwtCrosshairNormalizeHex(partial.centerDotColor) : null;
      if (nextDotColor) next.centerDotColor = nextDotColor;
      if (typeof partial.fireSpread === 'boolean') next.fireSpread = partial.fireSpread;
      if (partial.spreadAmount !== undefined && Number.isFinite(Number(partial.spreadAmount))) {
        next.spreadAmount = mwtCrosshairClampSpread(partial.spreadAmount, next.spreadAmount);
      }
    }
    config = mwtCrosshairNormalizeConfig(next);
    if (!config.fireSpread || config.style === 'off') {
      gameFiring = false;
      previewHolding = false;
      if (gameSpread > 0 || previewSpread > 0) ensureSpreadLoop();
    }
    if (paletteOpen) loadPaletteHsvFromTarget();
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
    const hex = mwtCrosshairNormalizeHex(color);
    if (!hex) return config.color;
    return setConfig({ color: hex }).color;
  }

  function setCenterDotMode(mode) {
    if (mode !== 'same' && mode !== 'custom' && mode !== 'none') return config.centerDotMode;
    return setConfig({ centerDotMode: mode }).centerDotMode;
  }

  function setCenterDotColor(color) {
    const hex = mwtCrosshairNormalizeHex(color);
    if (!hex) return config.centerDotColor;
    return setConfig({ centerDotMode: 'custom', centerDotColor: hex }).centerDotColor;
  }

  function setFireSpread(enabled) {
    return setConfig({ fireSpread: Boolean(enabled) }).fireSpread;
  }

  function setSpreadAmount(amount) {
    return setConfig({ spreadAmount: amount }).spreadAmount;
  }

  function setSize(size) {
    return setConfig({ size }).size;
  }

  function setOpacity(opacity) {
    return setConfig({ opacity }).opacity;
  }

  function resetDefaults() {
    config = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
    demoActive = false;
    previewHolding = false;
    gameFiring = false;
    closePalette();
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal();
    if (gameSpread > 0 || previewSpread > 0) ensureSpreadLoop();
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
    demoActive = false;
    previewHolding = false;
    previewSpread = 0;
    closePalette();
    applySpreadCss();
  }

  // 预览框按住左键试射
  modalEl.addEventListener('pointerdown', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pane = target.closest('[data-crosshair-preview-pane]');
    if (!pane) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (config.style === 'off' || !config.fireSpread) return;
    previewHolding = true;
    previewFireStart = performance.now();
    previewSpread = Math.max(previewSpread, config.spreadAmount * 0.92);
    applySpreadCss();
    ensureSpreadLoop();
  });

  // SV 2D 画板与彩虹色相条拖动取色
  const svEl = modalEl.querySelector('[data-palette-sv]');
  const hueEl = modalEl.querySelector('[data-palette-hue]');
  let svPointerId = null;
  let huePointerId = null;

  function updateSvFromClient(clientX, clientY) {
    if (!svEl) return;
    const rect = svEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const v = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    paletteHsv = { h: paletteHsv.h, s, v };
    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    applyPaletteColor(mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b), 'sv');
  }

  function updateHueFromClient(clientX) {
    if (!hueEl) return;
    const rect = hueEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    paletteHsv = { h: Math.min(359.99, ratio * 360), s: paletteHsv.s, v: paletteHsv.v };
    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    applyPaletteColor(mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b), 'hue');
  }

  if (svEl) {
    svEl.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      svPointerId = event.pointerId;
      try { svEl.setPointerCapture?.(event.pointerId); } catch {}
      updateSvFromClient(event.clientX, event.clientY);
    });
    svEl.addEventListener('pointermove', event => {
      if (svPointerId !== event.pointerId) return;
      updateSvFromClient(event.clientX, event.clientY);
    });
    const endSv = event => {
      if (svPointerId !== event.pointerId) return;
      svPointerId = null;
      try { svEl.releasePointerCapture?.(event.pointerId); } catch {}
    };
    svEl.addEventListener('pointerup', endSv);
    svEl.addEventListener('pointercancel', endSv);
  }

  if (hueEl) {
    hueEl.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      huePointerId = event.pointerId;
      try { hueEl.setPointerCapture?.(event.pointerId); } catch {}
      updateHueFromClient(event.clientX);
    });
    hueEl.addEventListener('pointermove', event => {
      if (huePointerId !== event.pointerId) return;
      updateHueFromClient(event.clientX);
    });
    const endHue = event => {
      if (huePointerId !== event.pointerId) return;
      huePointerId = null;
      try { hueEl.releasePointerCapture?.(event.pointerId); } catch {}
    };
    hueEl.addEventListener('pointerup', endHue);
    hueEl.addEventListener('pointercancel', endHue);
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
    const dotModeBtn = target.closest('[data-crosshair-dot-mode]');
    if (dotModeBtn) {
      setCenterDotMode(dotModeBtn.dataset.crosshairDotMode);
      return;
    }
    const dotColorBtn = target.closest('[data-crosshair-dot-color]');
    if (dotColorBtn) {
      setCenterDotColor(dotColorBtn.dataset.crosshairDotColor);
      return;
    }
    const paletteTrigger = target.closest('[data-crosshair-palette-trigger]');
    if (paletteTrigger) {
      openPalette(paletteTrigger.dataset.crosshairPaletteTrigger);
      return;
    }
    const actionBtn = target.closest('[data-crosshair-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.crosshairAction;
    if (action === 'close') close();
    else if (action === 'reset') resetDefaults();
    else if (action === 'close-palette') closePalette();
    else if (action === 'toggle-demo') {
      demoActive = !demoActive;
      demoStart = performance.now();
      if (demoActive && !config.fireSpread) {
        setFireSpread(true);
      } else {
        syncModal();
      }
      ensureSpreadLoop();
    }
  });

  modalEl.addEventListener('change', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.dataset.crosshairToggle === 'fireSpread') {
      setFireSpread(target.checked);
    } else if (target.dataset.paletteHex !== undefined) {
      const hex = mwtCrosshairNormalizeHex(target.value);
      if (hex) {
        const rgb = mwtCrosshairHexToRgb(hex);
        paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
        applyPaletteColor(hex);
      } else {
        syncPaletteUi();
      }
    }
  });

  modalEl.addEventListener('input', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const slider = target.dataset.crosshairSlider;
    if (slider === 'size') {
      setConfig({ size: Number(target.value) });
      return;
    }
    if (slider === 'opacity') {
      setConfig({ opacity: Number(target.value) });
      return;
    }
    if (slider === 'spreadAmount') {
      setConfig({ spreadAmount: Number(target.value) });
      if (config.fireSpread && config.style !== 'off') {
        previewSpread = Math.max(previewSpread, config.spreadAmount * 0.9);
        applySpreadCss();
        ensureSpreadLoop();
      }
      return;
    }
    const rgbSliderKey = target.dataset.paletteRgbSlider;
    const rgbNumKey = target.dataset.paletteRgbNum;
    if (rgbSliderKey || rgbNumKey) {
      const key = rgbSliderKey || rgbNumKey;
      const cur = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
      const val = Math.min(255, Math.max(0, Math.round(Number(target.value) || 0)));
      cur[key] = val;
      paletteHsv = mwtCrosshairRgbToHsv(cur.r, cur.g, cur.b);
      applyPaletteColor(
        mwtCrosshairRgbToHex(cur.r, cur.g, cur.b),
        rgbNumKey ? `num-${key}` : `slider-${key}`,
      );
      return;
    }
    if (target.dataset.paletteHex !== undefined) {
      const hex = mwtCrosshairNormalizeHex(target.value);
      if (hex) {
        const rgb = mwtCrosshairHexToRgb(hex);
        paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
        applyPaletteColor(hex, 'hex');
      }
    }
  });

  bind(document, 'keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });

  bind(window, 'pointermove', onPointerMove, { passive: true, capture: true });
  bind(window, 'pointerdown', onWindowPointerDown, { passive: true, capture: true });
  bind(window, 'pointerup', onWindowPointerUp, { passive: true, capture: true });
  bind(window, 'pointercancel', () => {
    hide();
    previewHolding = false;
    if (previewSpread > 0) ensureSpreadLoop();
  }, { passive: true, capture: true });
  bind(window, 'touchstart', hide, { passive: true, capture: true });
  bind(window, 'pointerout', event => { if (!event.relatedTarget) hide(); }, true);
  bind(window, 'blur', () => {
    hide();
    previewHolding = false;
    if (previewSpread > 0) ensureSpreadLoop();
  });
  bind(window, 'pagehide', hide);
  bind(document, 'mouseleave', hide);
  bind(document, 'visibilitychange', () => { if (document.hidden) hide(); });

  const modalObserver = new MutationObserver(() => { if (hasModal()) hide(); });
  modalObserver.observe(document.body, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (spreadRaf) {
      try { cancelAnimationFrame(spreadRaf); } catch {}
      spreadRaf = 0;
    }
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
    setCenterDotMode,
    setCenterDotColor,
    setFireSpread,
    setSpreadAmount,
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
      centerDotMode: config.centerDotMode,
      centerDotColor: config.centerDotColor,
      fireSpread: Boolean(config.fireSpread),
      spreadAmount: config.spreadAmount,
      currentSpread: Number(gameSpread.toFixed(3)),
      paletteOpen: Boolean(paletteOpen),
      paletteTarget,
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
    setCenterDotMode,
    setCenterDotColor,
    setFireSpread,
    setSpreadAmount,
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
