/**
 * 运行环境提示模块（显卡渲染路径 / 浏览器内核版本）
 *
 * - 纯浏览器 DOM API，无外部依赖，可被直接拼入 mwt-save.js 与单文件 HTML。
 * - 保持 ES2018~ES2020 兼容（仅使用可选链 ?. 等现代基础语法，不使用 Object.hasOwn / .at / replaceAll 等）。
 * - 弹窗绝不踢出或阻止玩家继续游玩，支持按钮 / Esc / 点击遮罩关闭与「不再提示」持久化。
 */

const MWT_ENV_TIP_STORAGE_KEY = 'mwt3_env_tips_dismissed_v1';
const MWT_ENV_TIP_STYLE_ID = 'mwt-env-tips-style';
const MWT_ENV_TIP_OVERLAY_ID = 'mwt-env-tips-overlay';

const MWT_ENV_TIP_MOBILE_RE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i;
const MWT_ENV_TIP_SOFTWARE_RE = /SwiftShader|Microsoft Basic Render|llvmpipe|Software Rasterizer|SoftPipe|Mesa OffScreen|Basic Render Driver/i;
const MWT_ENV_TIP_DISCRETE_RE = /NVIDIA|GeForce|RTX\s*\d|GTX\s*\d|Quadro|Tesla|Radeon\s+RX|Radeon\s+Pro|Radeon\s+R9|Radeon\s+HD\s*[5-9]\d{3}|Intel\(R\)\s*Arc|Apple\s+M\d|Adreno|Mali|Immortalis|PowerVR|Apple\s+GPU/i;
const MWT_ENV_TIP_INTEGRATED_RE = /Intel\(R\)\s*(UHD|HD|Iris|Graphics)|Intel\s+(UHD|HD|Iris)|AMD\s+Radeon\(TM\)\s*Graphics|Radeon\s+Vega\s*[3678]|Radeon\(TM\)\s+Vega|AMD\s+Radeon\s+7[468]0M|AMD\s+Radeon\s+6[68]0M|Radeon\s+Graphics/i;

// 记录当前正在展示的弹窗关闭函数，避免并发或重复挂载产生多个遮罩
let mwtEnvTipActiveClose = null;

function mwtEnvTipGetUA() {
  try {
    if (typeof navigator !== 'undefined' && navigator.userAgent) {
      return String(navigator.userAgent);
    }
  } catch (err) {
    // 忽略受限环境下读取 navigator 的异常
  }
  return '';
}

function mwtEnvTipIsAndroidBridge() {
  try {
    const w = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
    if (w && w.MwtAndroid && typeof w.MwtAndroid.isAndroidApp === 'function') {
      return Boolean(w.MwtAndroid.isAndroidApp());
    }
  } catch (err) {
    // JSBridge 调用异常时按非 APK 处理
  }
  return false;
}

function mwtEnvTipProbeCanvasRenderer() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return '';
  }
  let renderer = '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;

    let gl = null;
    try {
      gl = canvas.getContext('webgl2');
    } catch (err2d) {
      gl = null;
    }
    if (!gl) {
      try {
        gl = canvas.getContext('webgl');
      } catch (err1d) {
        gl = null;
      }
    }

    if (gl) {
      try {
        if (typeof gl.getExtension === 'function' && typeof gl.getParameter === 'function') {
          const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
          if (debugExt && debugExt.UNMASKED_RENDERER_WEBGL !== undefined) {
            try {
              const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
              if (unmasked) renderer = String(unmasked);
            } catch (errParam) {
              // 隐私保护下读取失败时回退 gl.RENDERER
            }
          }
          if (!renderer && gl.RENDERER !== undefined) {
            const basic = gl.getParameter(gl.RENDERER);
            if (basic) renderer = String(basic);
          }
        }
      } finally {
        // 探测完成后立即释放临时 WebGL 上下文，避免占用显卡上下文配额
        try {
          if (typeof gl.getExtension === 'function') {
            const loseExt = gl.getExtension('WEBGL_lose_context');
            if (loseExt && typeof loseExt.loseContext === 'function') {
              loseExt.loseContext();
            }
          }
        } catch (errLose) {
          // 忽略释放异常
        }
      }
    }
  } catch (err) {
    return '';
  }
  return renderer;
}

/**
 * 检测当前 GPU 渲染器与分类
 * @returns {{ renderer: string, kind: 'software'|'discrete'|'integrated'|'unknown', isMobile: boolean }}
 */
export function detectGpuInfo() {
  let renderer = '';
  try {
    const diag = typeof globalThis !== 'undefined' ? globalThis.__mwtGfxDiag : null;
    if (diag && diag.renderer !== undefined && diag.renderer !== null) {
      const raw = String(diag.renderer);
      if (raw.trim() !== '') renderer = raw;
    }
  } catch (err) {
    // 回退到离线 canvas 探测
  }

  if (!renderer) {
    renderer = mwtEnvTipProbeCanvasRenderer();
  }

  const ua = mwtEnvTipGetUA();
  const isMobile = MWT_ENV_TIP_MOBILE_RE.test(ua) || mwtEnvTipIsAndroidBridge();

  let kind = 'unknown';
  if (renderer) {
    if (MWT_ENV_TIP_SOFTWARE_RE.test(renderer)) {
      kind = 'software';
    } else if (MWT_ENV_TIP_DISCRETE_RE.test(renderer)) {
      kind = 'discrete';
    } else if (!isMobile && MWT_ENV_TIP_INTEGRATED_RE.test(renderer)) {
      kind = 'integrated';
    }
  }

  return { renderer: renderer, kind: kind, isMobile: isMobile };
}

/**
 * 检测浏览器内核版本与新旧程度
 * @returns {{ kernelLevel: 'too-old'|'aging'|'ok', browserName: string, majorVersion: number, isMobile: boolean, isAndroidApp: boolean }}
 */
export function detectBrowserKernel() {
  const ua = mwtEnvTipGetUA();
  const isAndroidApp = mwtEnvTipIsAndroidBridge() || /\bwv\b/i.test(ua);
  const isMobile = MWT_ENV_TIP_MOBILE_RE.test(ua) || isAndroidApp;

  let chromeMajor = 0;
  let firefoxMajor = 0;
  let safariMajor = 0;
  let browserName = 'Unknown';
  let majorVersion = 0;

  // 优先识别 Chromium 套壳的 Edge，避免被其中的 Chrome/ 字段误判为 Chrome
  const edgeMatch = ua.match(/(?:Edg|EdgA|EdgiOS|Edge)\/(\d+)/);
  const firefoxMatch = ua.match(/Firefox\/(\d+)/);
  const chromeMatch = ua.match(/Chrome\/(\d+)/);
  const safariMatch = ua.match(/Version\/(\d+).*Safari\//);

  if (edgeMatch) {
    majorVersion = parseInt(edgeMatch[1], 10) || 0;
    chromeMajor = majorVersion; // Edge 内核主版本与 Chromium 同步
    browserName = 'Edge';
  } else if (firefoxMatch) {
    firefoxMajor = parseInt(firefoxMatch[1], 10) || 0;
    browserName = 'Firefox';
    majorVersion = firefoxMajor;
  } else if (chromeMatch) {
    chromeMajor = parseInt(chromeMatch[1], 10) || 0;
    browserName = 'Chrome';
    majorVersion = chromeMajor;
  } else if (safariMatch) {
    safariMajor = parseInt(safariMatch[1], 10) || 0;
    browserName = 'Safari';
    majorVersion = safariMajor;
  }

  let kernelLevel = 'ok';
  if (
    (chromeMajor > 0 && chromeMajor < 85) ||
    (firefoxMajor > 0 && firefoxMajor < 78) ||
    (safariMajor > 0 && safariMajor < 14)
  ) {
    kernelLevel = 'too-old';
  } else if (
    (chromeMajor >= 85 && chromeMajor < 100) ||
    (firefoxMajor >= 78 && firefoxMajor < 100)
  ) {
    kernelLevel = 'aging';
  }

  return {
    kernelLevel: kernelLevel,
    browserName: browserName,
    majorVersion: majorVersion,
    isMobile: isMobile,
    isAndroidApp: isAndroidApp
  };
}

function mwtEnvTipReadDismissed() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return {};
    const raw = localStorage.getItem(MWT_ENV_TIP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (err) {
    // localStorage 禁用或内容损坏时按未勾选处理
  }
  return {};
}

function mwtEnvTipWriteDismissed(data) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(MWT_ENV_TIP_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    // 隐私模式等写入失败时静默降级，不影响正常游玩
  }
}

function mwtEnvTipIsDismissed(store, signature, category) {
  if (!store || typeof store !== 'object') return false;
  if (Array.isArray(store)) {
    return store.indexOf(signature) !== -1;
  }
  if (store[category] === signature) return true;
  if (store[signature] === true) return true;
  for (const key in store) {
    if (Object.prototype.hasOwnProperty.call(store, key) && store[key] === signature) {
      return true;
    }
  }
  return false;
}

function mwtEnvTipPersistTips(tips) {
  if (!tips || tips.length === 0) return;
  const current = mwtEnvTipReadDismissed();
  if (Array.isArray(current)) {
    const nextList = current.slice();
    tips.forEach(function (tip) {
      if (nextList.indexOf(tip.signature) === -1) nextList.push(tip.signature);
    });
    mwtEnvTipWriteDismissed(nextList);
    return;
  }
  const nextMap = {};
  for (const k in current) {
    if (Object.prototype.hasOwnProperty.call(current, k)) nextMap[k] = current[k];
  }
  tips.forEach(function (tip) {
    nextMap[tip.category] = tip.signature;
  });
  mwtEnvTipWriteDismissed(nextMap);
}

function mwtEnvTipBuildTips(gpu, kernel) {
  const tips = [];
  const ua = mwtEnvTipGetUA();

  // A. CPU 软件渲染强提醒
  if (gpu.kind === 'software') {
    tips.push({
      id: 'software',
      type: 'software',
      category: 'software',
      kind: 'software',
      signature: 'software:' + gpu.renderer,
      title: '⚠️ 检测到正在使用 CPU 软件渲染（未调用显卡）',
      paragraphs: [
        '当前浏览器没有启用显卡加速，正在使用 CPU 软件渲染' + (gpu.renderer ? '（' + gpu.renderer + '）' : '') + '。主界面和战斗可能会严重卡顿（甚至掉到个位数帧数），建议按以下 2 步排查：',
        '① 在 Edge / Chrome 设置里打开「使用图形/硬件加速」（设置 → 系统和性能 → 使用图形加速功能 / 硬件加速模式），并彻底关闭后重启浏览器（包括退出后台驻留进程）。',
        '② 若电脑配有独立显卡（或无核显 KF 处理器），请检查显卡驱动并更新，在 Windows「设置 → 系统 → 屏幕 → 显示卡」把浏览器设为「高性能」。'
      ]
    });
  }

  // B. 电脑核显 / 集显温和提示
  if (!gpu.isMobile && gpu.kind === 'integrated') {
    tips.push({
      id: 'integrated',
      type: 'integrated',
      category: 'integrated',
      kind: 'integrated',
      signature: 'integrated:' + gpu.renderer,
      title: '💡 显卡小贴士：当前正在使用集成显卡（核显）',
      paragraphs: [
        '当前检测到的显卡型号：' + (gpu.renderer || '未知型号'),
        '如果你使用的是轻薄本、办公主机且游玩流畅，勾选下方『不再提示』直接游玩即可；如果你使用的是双显卡游戏本或装有独立显卡的台式机，建议在 Windows『设置 → 系统 → 屏幕 → 显示卡』将当前浏览器设为『高性能（独立显卡）』，高刷补帧会更流畅。'
      ]
    });
  }

  // C. 浏览器 / 系统内核偏旧提示
  if (kernel.kernelLevel === 'too-old' || kernel.kernelLevel === 'aging') {
    const versionText = kernel.browserName !== 'Unknown' && kernel.majorVersion > 0
      ? kernel.browserName + ' ' + kernel.majorVersion
      : '未知浏览器内核';
    const isAndroidKernel = kernel.isAndroidApp || /Android|HarmonyOS/i.test(ua);
    const adviceText = isAndroidKernel
      ? '请前往手机应用商店或系统更新中升级『Android System WebView』，升级完成后重启游戏即可生效。'
      : '建议更新或改用最新版 Microsoft Edge / Google Chrome / Firefox（火狐）浏览器。';

    tips.push({
      id: 'kernel',
      type: 'kernel',
      category: 'kernel',
      kind: 'kernel',
      level: kernel.kernelLevel,
      signature: 'kernel:' + kernel.browserName + '_' + kernel.majorVersion,
      title: kernel.kernelLevel === 'too-old'
        ? '⚠️ 浏览器内核版本过旧'
        : '💡 浏览器内核版本偏旧（已启用兼容运行）',
      paragraphs: [
        '当前检测到的内核与版本号：' + versionText + '。',
        adviceText
      ]
    });
  }

  return tips;
}

function mwtEnvTipEnsureStyle() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  if (document.getElementById(MWT_ENV_TIP_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = MWT_ENV_TIP_STYLE_ID;
  style.type = 'text/css';
  style.textContent = [
    '.mwt-env-tips-overlay {',
    '  position: fixed; top: 0; right: 0; bottom: 0; left: 0;',
    '  z-index: 99980;',
    '  display: flex; align-items: center; justify-content: center;',
    '  padding: 16px; box-sizing: border-box;',
    '  background: rgba(5, 11, 19, 0.72);',
    '  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;',
    '  color: #d6e3f0;',
    '}',
    '.mwt-env-tips-overlay *, .mwt-env-tips-overlay *::before, .mwt-env-tips-overlay *::after { box-sizing: border-box; }',
    '.mwt-env-tips-card {',
    '  width: 100%; max-width: 560px; max-height: 88vh; overflow-y: auto;',
    '  background: #0f1824; border: 1px solid #293a4d; border-radius: 12px;',
    '  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 157, 80, 0.08);',
    '  padding: 18px 22px 16px; position: relative;',
    '}',
    '.mwt-env-tips-header {',
    '  display: flex; align-items: center; justify-content: space-between; gap: 12px;',
    '  padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1px solid #293a4d;',
    '}',
    '.mwt-env-tips-heading { margin: 0; font-size: 15px; font-weight: 600; color: #ff9d50; letter-spacing: 0.5px; }',
    '.mwt-env-tips-close {',
    '  appearance: none; background: transparent; border: 1px solid #293a4d; color: #9fb3c8;',
    '  width: 28px; height: 28px; border-radius: 6px; font-size: 18px; line-height: 1; cursor: pointer; flex-shrink: 0;',
    '}',
    '.mwt-env-tips-close:hover { color: #ff9d50; border-color: #ff9d50; }',
    '.mwt-env-tips-section {',
    '  background: rgba(24, 38, 55, 0.6); border: 1px solid #233244; border-left: 3px solid #ff9d50;',
    '  border-radius: 8px; padding: 11px 13px; margin-bottom: 10px;',
    '}',
    '.mwt-env-tips-section[data-tip-id="integrated"], .mwt-env-tips-section[data-kernel-level="aging"] {',
    '  border-left-color: #5fa8ff;',
    '}',
    '.mwt-env-tips-section-title {',
    '  margin: 0 0 8px; font-size: 15px; line-height: 1.45; font-weight: 700; color: #ff9d50;',
    '}',
    '.mwt-env-tips-section[data-tip-id="integrated"] .mwt-env-tips-section-title,',
    '.mwt-env-tips-section[data-kernel-level="aging"] .mwt-env-tips-section-title { color: #ffd09c; }',
    '.mwt-env-tips-text { margin: 0 0 7px; font-size: 13px; line-height: 1.65; color: #c9d8e8; word-break: break-word; }',
    '.mwt-env-tips-text:last-child { margin-bottom: 0; }',
    '.mwt-env-tips-footer {',
    '  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;',
    '  margin-top: 14px; padding-top: 12px; border-top: 1px solid #293a4d;',
    '}',
    '.mwt-env-tips-label { display: inline-flex; align-items: center; font-size: 13px; color: #b7c8da; cursor: pointer; user-select: none; }',
    '.mwt-env-tips-label input[type="checkbox"] { margin: 0 6px 0 0; width: 15px; height: 15px; cursor: pointer; accent-color: #ff9d50; }',
    '.mwt-env-tips-btn {',
    '  appearance: none; background: #ff9d50; color: #14202e; border: 1px solid #ff9d50;',
    '  border-radius: 7px; padding: 8px 18px; font-size: 14px; font-weight: 700; line-height: 1.3; cursor: pointer;',
    '}',
    '.mwt-env-tips-btn:hover { background: #ffae6b; border-color: #ffae6b; }',
    '.mwt-env-tips-btn:focus-visible, .mwt-env-tips-close:focus-visible { outline: 2px solid #ff9d50; outline-offset: 2px; }',
    '@media (max-height: 540px) {',
    '  .mwt-env-tips-overlay { padding: 8px 12px; }',
    '  .mwt-env-tips-card { max-height: 88vh; padding: 12px 16px; }',
    '  .mwt-env-tips-header { padding-bottom: 7px; margin-bottom: 8px; }',
    '  .mwt-env-tips-section { padding: 8px 11px; margin-bottom: 8px; }',
    '  .mwt-env-tips-section-title { font-size: 14px; margin-bottom: 5px; }',
    '  .mwt-env-tips-text { font-size: 12px; line-height: 1.5; margin-bottom: 5px; }',
    '  .mwt-env-tips-footer { margin-top: 8px; padding-top: 8px; }',
    '}',
    '@media (max-width: 600px) {',
    '  .mwt-env-tips-overlay { padding: 10px; }',
    '  .mwt-env-tips-card { padding: 14px 14px 12px; }',
    '  .mwt-env-tips-btn { padding: 7px 13px; font-size: 13px; }',
    '}'
  ].join('\n');

  const parent = document.head || document.documentElement;
  if (parent) parent.appendChild(style);
}

function mwtEnvTipShowModal(tipsToShow, onClosedCallback) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }

  // 关闭已有弹窗，保证同屏只存在一个遮罩
  if (mwtEnvTipActiveClose) {
    mwtEnvTipActiveClose(false);
  }
  const staleOverlay = document.getElementById(MWT_ENV_TIP_OVERLAY_ID);
  if (staleOverlay && staleOverlay.parentNode) {
    staleOverlay.parentNode.removeChild(staleOverlay);
  }

  mwtEnvTipEnsureStyle();

  const overlay = document.createElement('div');
  overlay.id = MWT_ENV_TIP_OVERLAY_ID;
  overlay.className = 'mwt-env-tips-overlay';

  const card = document.createElement('div');
  card.className = 'mwt-env-tips-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', '运行环境提示');

  const header = document.createElement('div');
  header.className = 'mwt-env-tips-header';

  const heading = document.createElement('h2');
  heading.className = 'mwt-env-tips-heading';
  heading.textContent = '运行环境检测提示';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mwt-env-tips-close';
  closeBtn.setAttribute('aria-label', '关闭提示');
  closeBtn.textContent = '×';

  header.appendChild(heading);
  header.appendChild(closeBtn);
  card.appendChild(header);

  tipsToShow.forEach(function (tip) {
    const section = document.createElement('section');
    section.className = 'mwt-env-tips-section';
    section.setAttribute('data-tip-id', tip.id);
    section.setAttribute('data-signature', tip.signature);
    if (tip.level) section.setAttribute('data-kernel-level', tip.level);

    const title = document.createElement('h3');
    title.className = 'mwt-env-tips-section-title';
    title.textContent = tip.title;
    section.appendChild(title);

    tip.paragraphs.forEach(function (text) {
      const p = document.createElement('p');
      p.className = 'mwt-env-tips-text';
      p.textContent = text;
      section.appendChild(p);
    });

    card.appendChild(section);
  });

  const footer = document.createElement('div');
  footer.className = 'mwt-env-tips-footer';

  const label = document.createElement('label');
  label.className = 'mwt-env-tips-label';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = false;
  label.appendChild(checkbox);
  label.appendChild(document.createTextNode('不再提示以上内容'));

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'mwt-env-tips-btn';
  okBtn.textContent = '我知道了，继续游玩';

  footer.appendChild(label);
  footer.appendChild(okBtn);
  card.appendChild(footer);
  overlay.appendChild(card);

  let closed = false;
  let keydownHandler = null;

  function closeModal(persistChoice) {
    if (closed) return false;
    closed = true;

    if (keydownHandler && typeof document !== 'undefined') {
      document.removeEventListener('keydown', keydownHandler, false);
      keydownHandler = null;
    }

    if (persistChoice && checkbox.checked) {
      mwtEnvTipPersistTips(tipsToShow);
    }

    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }

    if (mwtEnvTipActiveClose === closeModal) {
      mwtEnvTipActiveClose = null;
    }
    if (typeof onClosedCallback === 'function') {
      onClosedCallback();
    }
    return true;
  }

  closeBtn.addEventListener('click', function () {
    closeModal(true);
  });
  okBtn.addEventListener('click', function () {
    closeModal(true);
  });
  overlay.addEventListener('click', function (ev) {
    if (ev && ev.target === overlay) {
      closeModal(true);
    }
  });

  keydownHandler = function (ev) {
    if (!ev) return;
    if (ev.key === 'Escape' || ev.key === 'Esc' || ev.keyCode === 27) {
      closeModal(true);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', keydownHandler, false);
  }

  const mountParent = document.body || document.documentElement;
  if (!mountParent) return null;
  mountParent.appendChild(overlay);

  mwtEnvTipActiveClose = closeModal;

  try {
    okBtn.focus({ preventScroll: true });
  } catch (err) {
    try {
      okBtn.focus();
    } catch (err2) {
      // 忽略焦点设置失败
    }
  }

  return closeModal;
}

/**
 * 挂载运行环境提示
 * @param {object} options 可选配置（maxPolls / pollInterval / immediate）
 * @returns {{ checkAndShow: Function, getLastResult: Function, resetDismissed: Function, close: Function }}
 */
export function mountEnvTips(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const maxPolls = typeof opts.maxPolls === 'number' && opts.maxPolls >= 0 ? opts.maxPolls : 10;
  const pollInterval = typeof opts.pollInterval === 'number' && opts.pollInterval >= 0 ? opts.pollInterval : 250;

  let pollTimer = null;
  let pollCount = 0;
  let disposed = false;
  let lastResult = null;
  let localCloseModal = null;

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function handleClosed() {
    if (lastResult) {
      lastResult.shown = false;
      try {
        if (typeof globalThis !== 'undefined') {
          globalThis.__mwtEnvTipState = lastResult;
        }
      } catch (err) {
        // 忽略全局状态回写异常
      }
    }
    localCloseModal = null;
  }

  function closeCurrentModal(persistChoice) {
    if (localCloseModal) {
      const closer = localCloseModal;
      localCloseModal = null;
      return closer(Boolean(persistChoice));
    }
    if (mwtEnvTipActiveClose) {
      return mwtEnvTipActiveClose(Boolean(persistChoice));
    }
    return false;
  }

  function runCheck(forceFlag, isAuto) {
    if (disposed) return lastResult;
    if (!isAuto) clearPollTimer();

    const gpu = detectGpuInfo();
    const kernel = detectBrowserKernel();
    const allTips = mwtEnvTipBuildTips(gpu, kernel);

    const forced = Boolean(forceFlag) || Boolean(
      typeof globalThis !== 'undefined' && globalThis.__mwtForceEnvTip
    );
    const webdriver = Boolean(typeof navigator !== 'undefined' && navigator.webdriver === true);
    const webdriverSuppressed = webdriver && !forced && allTips.length > 0;

    const dismissedStore = mwtEnvTipReadDismissed();
    const visibleTips = forced
      ? allTips.slice()
      : allTips.filter(function (tip) {
        return !mwtEnvTipIsDismissed(dismissedStore, tip.signature, tip.category);
      });

    const dismissedAll = allTips.length > 0 && visibleTips.length === 0;
    let shown = false;

    if (webdriverSuppressed) {
      // 自动化测试环境：仅记录状态，不弹遮罩拦截点击
      closeCurrentModal(false);
    } else if (visibleTips.length > 0) {
      closeCurrentModal(false);
      localCloseModal = mwtEnvTipShowModal(visibleTips, handleClosed);
      shown = Boolean(localCloseModal);
    } else {
      closeCurrentModal(false);
    }

    const result = {
      gpu: gpu,
      kernel: kernel,
      tips: allTips,
      visibleTips: visibleTips,
      shown: shown,
      webdriver: webdriver,
      webdriverSuppressed: webdriverSuppressed,
      dismissedAll: dismissedAll,
      gpuKind: gpu.kind,
      renderer: gpu.renderer,
      kernelLevel: kernel.kernelLevel,
      updatedAt: Date.now()
    };

    lastResult = result;
    try {
      if (typeof globalThis !== 'undefined') {
        globalThis.__mwtEnvTipState = result;
      }
    } catch (err) {
      // 忽略全局状态写入异常
    }

    return result;
  }

  function hasDiagRenderer() {
    try {
      const diag = typeof globalThis !== 'undefined' ? globalThis.__mwtGfxDiag : null;
      if (diag && diag.renderer !== undefined && diag.renderer !== null) {
        return String(diag.renderer).trim() !== '';
      }
    } catch (err) {
      // 继续轮询
    }
    return false;
  }

  function pollTick() {
    pollTimer = null;
    if (disposed) return;
    pollCount += 1;
    if (hasDiagRenderer() || pollCount >= maxPolls) {
      runCheck(false, true);
      return;
    }
    pollTimer = setTimeout(pollTick, pollInterval);
  }

  const controller = {
    checkAndShow: function (force) {
      return runCheck(force === true, false);
    },
    getLastResult: function () {
      return lastResult;
    },
    resetDismissed: function () {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.removeItem(MWT_ENV_TIP_STORAGE_KEY);
        }
      } catch (err) {
        // 忽略清理异常
      }
      return true;
    },
    close: function () {
      clearPollTimer();
      return closeCurrentModal(false);
    }
  };

  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__mwtEnvTips = controller;
    }
  } catch (err) {
    // 忽略挂载引用失败
  }

  if (opts.immediate === true || maxPolls === 0) {
    runCheck(false, true);
  } else {
    pollTimer = setTimeout(pollTick, pollInterval);
  }

  return controller;
}
