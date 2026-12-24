// M5 高刷补帧与帧率控制：档位持久化、实时帧率统计、帧时间日志导出与深色弹窗 UI。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_FPS / mwtFps 前缀避免与 M2/M3/M4 模块冲突。

const MWT_FPS_STORAGE_KEY = 'mwt3:fps-mode';
const MWT_FPS_DEFAULT_MODE = '60';
const MWT_FPS_MAX_AUTO_FPS = 240;
const MWT_FPS_STYLE_ID = 'mwt-fps-ui-styles';
const MWT_FPS_MAX_LOG_ENTRIES = 3600;
const MWT_FPS_MODAL_ID = 'mwt-fps-modal';

const MWT_FPS_MODES = [
  {
    mode: '60',
    title: '60Hz 温和（默认起步）',
    desc: '每逻辑帧补 1 帧，省电稳妥，推荐作为起步基线',
    buttonText: '补帧 60Hz',
    enabled: true,
    targetFps: 60,
  },
  {
    mode: '120',
    title: '120Hz 流畅',
    desc: '连续补帧至 120Hz，适合 120/144Hz 显示器',
    buttonText: '补帧 120Hz',
    enabled: true,
    targetFps: 120,
  },
  {
    mode: '144',
    title: '144Hz 高刷',
    desc: '连续补帧至 144Hz，拉满主流电竞高刷屏',
    buttonText: '补帧 144Hz',
    enabled: true,
    targetFps: 144,
  },
  {
    mode: '240',
    title: '240Hz 极速',
    desc: '连续补帧至 240Hz，适合 240Hz 高刷显示器或旗舰高刷屏',
    buttonText: '补帧 240Hz',
    enabled: true,
    targetFps: 240,
  },
  {
    mode: 'auto',
    title: '自动（匹配显示器）',
    desc: '自动跟随当前屏幕刷新率（最高封顶 240Hz；iOS 浏览器受系统限制默认 60Hz）',
    buttonText: '补帧 自动',
    enabled: true,
    targetFps: 240,
  },
  {
    mode: 'off',
    title: '关闭（原版 30Hz）',
    desc: '关闭补帧，完全按原版 30Hz 输出，挂机最省电',
    buttonText: '补帧 关',
    enabled: false,
    targetFps: 30,
  },
];

function mwtFpsFindMode(mode) {
  return MWT_FPS_MODES.find(item => item.mode === mode) || null;
}

function mwtFpsBuildConfig(mode) {
  const def = mwtFpsFindMode(mode) || mwtFpsFindMode(MWT_FPS_DEFAULT_MODE);
  return {
    mode: def.mode,
    enabled: def.enabled,
    targetFps: def.targetFps,
    maxAutoFps: MWT_FPS_MAX_AUTO_FPS,
  };
}

function mwtFpsReadStoredMode() {
  try {
    const raw = window.localStorage.getItem(MWT_FPS_STORAGE_KEY);
    if (mwtFpsFindMode(raw)) return raw;
  } catch {}
  return MWT_FPS_DEFAULT_MODE;
}

function mwtFpsWriteStoredMode(mode) {
  try {
    window.localStorage.setItem(MWT_FPS_STORAGE_KEY, mode);
  } catch {}
}

function mwtFpsFormatMs(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

function mwtFpsInjectStyles() {
  if (document.getElementById(MWT_FPS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_FPS_STYLE_ID;
  style.textContent = `
    .mwt-fps-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147482600;
      background: rgba(6, 10, 16, 0.78);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-fps-backdrop[hidden] { display: none; }
    .mwt-fps-dialog {
      width: min(720px, 100%);
      max-height: min(90dvh, 840px);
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
    .mwt-fps-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-fps-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-fps-header h2 b { color: #ff9d50; }
    .mwt-fps-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-fps-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-fps-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-fps-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
    }
    .mwt-fps-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      text-align: left;
      background: #141f2d;
      color: #d6e2ec;
      border: 1px solid #2b3f55;
      border-radius: 8px;
      padding: 12px 13px;
      cursor: pointer;
      font: inherit;
    }
    .mwt-fps-card:hover { border-color: #4d6b89; }
    .mwt-fps-card.is-active {
      border-color: #ff9d50;
      background: rgba(255, 157, 80, 0.12);
      box-shadow: 0 0 0 1px rgba(255, 157, 80, 0.35) inset;
    }
    .mwt-fps-card-title {
      font-size: 14px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-fps-card.is-active .mwt-fps-card-title { color: #ffb27a; }
    .mwt-fps-card-desc {
      font-size: 12px;
      line-height: 1.45;
      color: #93a7ba;
    }
    .mwt-fps-tip {
      margin: 0;
      padding: 10px 12px;
      border-radius: 7px;
      background: #132132;
      border: 1px solid #29435e;
      color: #9fb7cd;
      font-size: 12px;
      line-height: 1.55;
    }
    .mwt-fps-metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 8px 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #141f2d;
      border: 1px solid #26384c;
      font-size: 13px;
    }
    .mwt-fps-metric {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-fps-metric span { color: #8fa3b6; }
    .mwt-fps-metric b {
      color: #e8f1f8;
      font: 600 13px/1.4 ui-monospace, Consolas, monospace;
      white-space: nowrap;
    }
    .mwt-fps-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-fps-btn {
      background: #242f3c;
      color: #fff;
      border: 1px solid #445970;
      padding: 6px 14px;
      border-radius: 5px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-fps-btn:hover { border-color: #ff9d50; }
    .mwt-fps-btn[data-fps-action="export"] {
      background: rgba(255, 157, 80, 0.16);
      border-color: #ff9d50;
      color: #ffd7b5;
    }
  `;
  document.head.append(style);
}

function mountFpsControl(options = {}) {
  const { button, statsEl, statusEl, state } = options || {};
  const targetState = state || window.__mwtState || (window.__mwtState = {});
  void statusEl;

  mwtFpsInjectStyles();

  const previous = window.__mwtFps;
  if (previous && previous.modalEl && previous.modalEl.parentNode) {
    try { previous.modalEl.remove(); } catch {}
  }

  const log = [];
  let currentMode = mwtFpsReadStoredMode();
  let currentConfig = mwtFpsBuildConfig(currentMode);
  let extraFrameCount = 0;
  let frameSeen = 0;
  let lastStatsPaintAt = 0;
  let lastModalPaintAt = 0;

  const modalEl = document.createElement('div');
  modalEl.id = MWT_FPS_MODAL_ID;
  modalEl.className = 'mwt-fps-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-fps-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-fps-title">
      <div class="mwt-fps-header">
        <h2 id="mwt-fps-title">高刷补帧与帧率控制（<b>M5</b>）</h2>
        <button type="button" class="mwt-fps-close" data-fps-action="close">关闭</button>
      </div>
      <div class="mwt-fps-body">
        <div class="mwt-fps-cards">
          ${MWT_FPS_MODES.map(item => `
            <button type="button" class="mwt-fps-card" data-fps-mode="${item.mode}" aria-pressed="false">
              <span class="mwt-fps-card-title">${item.title}</span>
              <span class="mwt-fps-card-desc">${item.desc}</span>
            </button>
          `).join('')}
        </div>
        <p class="mwt-fps-tip">温馨提示：游戏物理、伤害与冷却始终严格锁死原版 30Hz 不变；实际渲染帧率不会超过显示器物理刷新率（240Hz 档位预留给后续高刷设备实测）。</p>
        <div class="mwt-fps-metrics">
          <div class="mwt-fps-metric"><span>渲染帧率</span><b data-fps-metric="renderFps">0 fps</b></div>
          <div class="mwt-fps-metric"><span>逻辑帧率</span><b data-fps-metric="logicFps">0 Hz</b></div>
          <div class="mwt-fps-metric"><span>逻辑耗时</span><b data-fps-metric="playMs">均值 0.00 / 峰值 0.00 ms</b></div>
          <div class="mwt-fps-metric"><span>绘制耗时</span><b data-fps-metric="drawMs">均值 0.00 / 峰值 0.00 ms</b></div>
          <div class="mwt-fps-metric"><span>已记录帧数</span><b data-fps-metric="logged">0 帧</b></div>
        </div>
        <div class="mwt-fps-footer">
          <button type="button" class="mwt-fps-btn" data-fps-action="export">导出帧时间日志 (.json)</button>
          <button type="button" class="mwt-fps-btn" data-fps-action="reset">重置统计</button>
          <button type="button" class="mwt-fps-btn" data-fps-action="close">关闭</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  const metricEl = key => modalEl.querySelector(`[data-fps-metric="${key}"]`);

  function getStats(now = performance.now()) {
    let renderCount = 0;
    let logicSum = 0;
    let playSum = 0;
    let drawSum = 0;
    let playMax = 0;
    let drawMax = 0;
    let windowCount = 0;
    for (let i = log.length - 1; i >= 0; i--) {
      const entry = log[i];
      if (now - entry.t > 1000) break;
      windowCount++;
      if (entry.drew) renderCount++;
      logicSum += entry.logicFrames;
      playSum += entry.playMs;
      drawSum += entry.drawMs;
      if (entry.playMs > playMax) playMax = entry.playMs;
      if (entry.drawMs > drawMax) drawMax = entry.drawMs;
    }
    return {
      mode: currentMode,
      renderFps: Math.round(renderCount),
      logicFps: Math.round(logicSum),
      avgPlayMs: windowCount ? playSum / windowCount : 0,
      maxPlayMs: playMax,
      avgDrawMs: windowCount ? drawSum / windowCount : 0,
      maxDrawMs: drawMax,
      windowCount,
      count: log.length,
      extraFrames: extraFrameCount,
      interpEnabled: Boolean(currentConfig.enabled),
    };
  }

  function paintStats(stats) {
    if (!statsEl) return;
    const playMs = Number(targetState.playMs ?? stats.avgPlayMs) || stats.avgPlayMs;
    const drawMs = Number(targetState.drawMs ?? stats.avgDrawMs) || stats.avgDrawMs;
    if (currentConfig.enabled) {
      statsEl.textContent =
        `渲染 ${stats.renderFps} fps · 逻辑 ${stats.logicFps || targetState.fps || 30} Hz · ` +
        `逻辑 ${mwtFpsFormatMs(playMs)} ms · 绘制 ${mwtFpsFormatMs(drawMs)} ms`;
    } else {
      statsEl.textContent =
        `30 Hz（原版）· 逻辑 ${mwtFpsFormatMs(playMs)} ms · 绘制 ${mwtFpsFormatMs(drawMs)} ms · ` +
        `累计帧 ${Number(targetState.frames) || 0}`;
    }
  }

  function paintModalMetrics(stats = getStats()) {
    const renderEl = metricEl('renderFps');
    if (renderEl) renderEl.textContent = `${stats.renderFps} fps`;
    const logicEl = metricEl('logicFps');
    if (logicEl) logicEl.textContent = `${stats.logicFps || targetState.fps || 30} Hz`;
    const playEl = metricEl('playMs');
    if (playEl) {
      playEl.textContent = `均值 ${mwtFpsFormatMs(stats.avgPlayMs)} / 峰值 ${mwtFpsFormatMs(stats.maxPlayMs)} ms`;
    }
    const drawEl = metricEl('drawMs');
    if (drawEl) {
      drawEl.textContent = `均值 ${mwtFpsFormatMs(stats.avgDrawMs)} / 峰值 ${mwtFpsFormatMs(stats.maxDrawMs)} ms`;
    }
    const loggedEl = metricEl('logged');
    if (loggedEl) loggedEl.textContent = `${stats.count} 帧（补帧 ${stats.extraFrames} 帧）`;
  }

  function syncCards() {
    for (const card of modalEl.querySelectorAll('[data-fps-mode]')) {
      const active = card.dataset.fpsMode === currentMode;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  let modalOpenedAt = 0;

  function open() {
    modalOpenedAt = performance.now();
    modalEl.hidden = false;
    const stats = getStats();
    lastModalPaintAt = performance.now();
    paintModalMetrics(stats);
    syncCards();
  }

  function close() {
    modalEl.hidden = true;
  }

  function getMode() {
    return currentMode;
  }

  function setMode(mode) {
    const def = mwtFpsFindMode(mode);
    const nextMode = def ? def.mode : MWT_FPS_DEFAULT_MODE;
    currentMode = nextMode;
    currentConfig = mwtFpsBuildConfig(nextMode);
    window.__mwtFpsConfig = { ...currentConfig };
    mwtFpsWriteStoredMode(nextMode);

    if (button) {
      button.disabled = false;
      button.textContent = (mwtFpsFindMode(nextMode) || MWT_FPS_MODES[0]).buttonText;
      button.title = '切换高刷补帧档位与查看帧率监测';
    }
    targetState.fpsMode = nextMode;
    targetState.interpEnabled = Boolean(currentConfig.enabled);
    if (!Number.isFinite(Number(targetState.extraFrames))) targetState.extraFrames = extraFrameCount;
    syncCards();

    try { window.__mwtWakeHost?.(); } catch {}

    const stats = getStats();
    paintStats(stats);
    if (!modalEl.hidden) {
      lastModalPaintAt = performance.now();
      paintModalMetrics(stats);
    }
    return { ...currentConfig };
  }

  function onFrameSnapshot(snapshot) {
    if (!snapshot) return;
    const now = performance.now();
    const logicFrames = Number(snapshot.frames) || 0;
    const entry = {
      t: Math.round(now),
      logicFrames,
      drew: Boolean(snapshot.drew),
      extraFrame: Boolean(snapshot.extraFrame),
      playMs: Number(snapshot.play) || 0,
      drawMs: Number(snapshot.draw) || 0,
      mode: currentMode,
    };
    log.push(entry);
    if (log.length > MWT_FPS_MAX_LOG_ENTRIES) {
      log.splice(0, log.length - MWT_FPS_MAX_LOG_ENTRIES);
    }
    if (entry.extraFrame) extraFrameCount++;
    frameSeen++;

    if (logicFrames > 0) {
      targetState.frames = (Number(targetState.frames) || 0) + logicFrames;
      targetState.ready = true;
    }
    const rate = Number(snapshot.frameRate) || 0;
    if (rate > 0) targetState.fps = rate;
    const play = Number(snapshot.play) || 0;
    if (play > 0) targetState.playMs = play;
    const draw = Number(snapshot.draw) || 0;
    if (draw > 0) targetState.drawMs = draw;

    const stats = getStats(now);
    targetState.renderFps = stats.renderFps;
    targetState.logicFps = stats.logicFps;
    targetState.fpsMode = currentMode;
    targetState.interpEnabled = Boolean(currentConfig.enabled);
    targetState.extraFrames = extraFrameCount;
    targetState.maxPlayMs = stats.maxPlayMs;
    targetState.maxDrawMs = stats.maxDrawMs;

    if (frameSeen <= 5 || now - lastStatsPaintAt >= 200) {
      lastStatsPaintAt = now;
      paintStats(stats);
    }
    if (!modalEl.hidden && now - lastModalPaintAt >= 300) {
      lastModalPaintAt = now;
      paintModalMetrics(stats);
    }
  }

  function clearFrameLog() {
    log.length = 0;
    extraFrameCount = 0;
    frameSeen = 0;
    lastStatsPaintAt = 0;
    const stats = getStats();
    targetState.extraFrames = 0;
    targetState.renderFps = 0;
    targetState.logicFps = 0;
    targetState.maxPlayMs = 0;
    targetState.maxDrawMs = 0;
    paintStats(stats);
    if (!modalEl.hidden) {
      lastModalPaintAt = performance.now();
      paintModalMetrics(stats);
    }
    return stats;
  }

  function exportFrameLog() {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: currentMode,
      config: { ...currentConfig },
      summary: getStats(),
      count: log.length,
      samples: log.map(entry => ({ ...entry })),
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      link.href = url;
      link.download = `mwt3-frame-times-${stamp}.json`;
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch {}
      }, 1000);
    } catch {}
    return payload;
  }

  function getFrameLog() {
    return log.map(entry => ({ ...entry }));
  }

  if (button) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (modalEl.hidden) open();
      else close();
    });
  }

  modalEl.addEventListener('click', event => {
    const target = event.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;
    const modeBtn = target.closest('[data-fps-mode]');
    if (modeBtn) {
      setMode(modeBtn.dataset.fpsMode);
      return;
    }
    const actionBtn = target.closest('[data-fps-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.fpsAction;
    if (action === 'close') close();
    else if (action === 'export') exportFrameLog();
    else if (action === 'reset') clearFrameLog();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });

  const controller = {
    getMode,
    setMode,
    getStats,
    getFrameLog,
    clearFrameLog,
    exportFrameLog,
    onFrameSnapshot,
    open,
    close,
    modalEl,
  };

  setMode(currentMode);
  window.__mwtFps = controller;
  return controller;
}

export { mountFpsControl };
