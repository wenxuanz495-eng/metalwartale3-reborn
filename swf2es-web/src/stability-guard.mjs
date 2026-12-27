// M4 稳定性护栏：音频上下文追踪、失焦松键、后台返回唤醒、WebGL 上下文丢失恢复与卡顿看门狗。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，顶层名称统一带 MWT_STABILITY / mwtStability 前缀避免冲突。

const MWT_STABILITY_TRACKED_AUDIO_CONTEXTS = new Set();
const MWT_STABILITY_WRAPPED_AUDIO_CTORS = new WeakSet();
const MWT_STABILITY_MASTER_GAINS = new WeakMap();
const MWT_STABILITY_MEDIA_MUTED_STATES = new WeakMap();
let mwtStabilityAudioTrackerInstalled = false;
let mwtStabilityConnectPatched = false;
let mwtStabilityNativeConnect = null;
let mwtStabilityMasterMuted = false;

// 图形渲染兼容控制 + 非侵入式贴图异常提醒。
const MWT_STABILITY_GFX_STORAGE_KEY = 'mwt3:gfx-compat-v1';
const MWT_STABILITY_GFX_MODES = ['standard', 'compat', 'high-compat'];
let mwtStabilityGfxCompatInited = false;
let mwtStabilityTexWarnShown = false;

function mwtStabilityNormalizeGfxMode(mode) {
  return MWT_STABILITY_GFX_MODES.includes(mode) ? mode : 'standard';
}

function mwtStabilityBuildGfxCompat(mode) {
  const safe = mwtStabilityNormalizeGfxMode(mode);
  if (safe === 'high-compat') {
    return { mode: 'high-compat', disableMultiDraw: true, disableProvokingVertex: true, forceRebind: true };
  }
  if (safe === 'compat') {
    return { mode: 'compat', disableMultiDraw: true, disableProvokingVertex: false, forceRebind: true };
  }
  return { mode: 'standard', disableMultiDraw: false, disableProvokingVertex: false, forceRebind: false };
}

function mwtStabilityReadGfxMode() {
  try {
    const raw = window.localStorage.getItem(MWT_STABILITY_GFX_STORAGE_KEY);
    return mwtStabilityNormalizeGfxMode(raw);
  } catch {
    return 'standard';
  }
}

function mwtStabilityWriteGfxMode(mode) {
  const safe = mwtStabilityNormalizeGfxMode(mode);
  try {
    window.localStorage.setItem(MWT_STABILITY_GFX_STORAGE_KEY, safe);
  } catch {}
  return safe;
}

function mwtStabilityFormatGfxDiagCode() {
  const d = window.__mwtGfxDiag || {};
  const mode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || d.mode);
  const mTag = mode === 'high-compat' ? 'HCM' : mode === 'compat' ? 'CMP' : 'STD';
  return `GL2-${mTag}-M${d.multiDraw ? 1 : 0}-P${d.provokingVertex ? 1 : 0}-T${d.maxTextureSize || 0}-E${d.uploadErrors || 0}-R${d.uploadRecovered || 0}-F${d.fallbackTransparent || 0}-O${Number(d.oversizeCount || 0)}`;
}

function mwtStabilityFormatGfxDiagText() {
  const d = window.__mwtGfxDiag || {};
  let ua = '';
  try { ua = navigator.userAgent || ''; } catch {}
  const errCode = `0x${(Number(d.lastErrorCode) || 0).toString(16).toUpperCase()}`;
  const staleCode = `0x${(Number(d.lastStaleGlError) || 0).toString(16).toUpperCase()}`;
  const staleSize = d.lastStaleGlSize ? ` @ ${d.lastStaleGlSize}` : '';
  const errLine = d.staleGlErrors > 0 && d.lastStaleGlError
    ? `最近错误码：${errCode}（前置旧错误：${d.staleGlErrors || 0}，最近旧错误：${staleCode}${staleSize}）`
    : `最近错误码：${errCode}（前置旧错误：${d.staleGlErrors || 0}）`;
  const recent = Array.isArray(d.recentErrors) && d.recentErrors.length ? d.recentErrors.join(', ') : '无';
  return [
    `诊断码：${mwtStabilityFormatGfxDiagCode()}`,
    `GPU 型号：${d.renderer || '未知'}`,
    `最近失败尺寸：${d.lastFailedSize || '无'}`,
    `尺寸超限次数：${Number(d.oversizeCount || 0)}`,
    errLine,
    `最近记录：${recent}`,
    `UA：${ua}`,
  ].join('\n');
}

function mwtStabilityLegacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text == null ? '' : text);
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body?.append(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

function mwtStabilityCopyText(text) {
  const value = String(text == null ? '' : text);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      const p = navigator.clipboard.writeText(value);
      if (p && typeof p.then === 'function') {
        return p.then(() => true).catch(() => mwtStabilityLegacyCopy(value));
      }
      return Promise.resolve(true);
    }
  } catch {}
  return Promise.resolve(mwtStabilityLegacyCopy(value));
}

function mwtStabilityShowTextureWarning() {
  if (mwtStabilityTexWarnShown) return null;
  if (typeof document === 'undefined' || !document.body) return null;
  let existing = null;
  try { existing = document.getElementById('mwt-stability-tex-warning'); } catch {}
  if (existing) {
    mwtStabilityTexWarnShown = true;
    return existing;
  }
  mwtStabilityTexWarnShown = true;

  const activeMode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
  const nextMode = activeMode === 'standard' ? 'compat' : activeMode === 'compat' ? 'high-compat' : null;

  const bar = document.createElement('div');
  bar.id = 'mwt-stability-tex-warning';
  bar.setAttribute('role', 'status');
  bar.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:16px',
    'transform:translateX(-50%)',
    'z-index:2147483000',
    'display:flex',
    'flex-wrap:wrap',
    'align-items:center',
    'justify-content:center',
    'gap:8px',
    'box-sizing:border-box',
    'max-width:min(94vw,760px)',
    'padding:10px 14px',
    'border-radius:8px',
    'background:rgba(16,24,34,.9)',
    'border:1px solid #445970',
    'box-shadow:0 8px 28px rgba(0,0,0,.45)',
    'color:#e6eef5',
    'font:13px/1.45 "Noto Sans CJK SC","MWTFont",system-ui,sans-serif',
    'pointer-events:auto',
  ].join(';');

  const msg = document.createElement('span');
  msg.textContent = '检测到部分背景贴图加载异常，已自动改用透明兜底避免黑墙。你可以直接继续游玩，或切换兼容模式重试。';
  msg.style.cssText = 'flex:1 1 260px;min-width:0;word-break:break-word;';
  bar.append(msg);

  const btnStyle =
    'border-radius:5px;padding:6px 10px;font:inherit;font-size:12px;line-height:1.3;cursor:pointer;white-space:nowrap;';

  const switchBtn = document.createElement('button');
  switchBtn.type = 'button';
  switchBtn.textContent = nextMode ? '切到兼容模式并刷新' : '刷新重试';
  switchBtn.style.cssText =
    `${btnStyle}background:#ff9d50;color:#101820;border:0;font-weight:700;`;
  switchBtn.addEventListener('click', () => {
    try {
      if (nextMode) {
        if (typeof window.__mwtGfx?.setMode === 'function') window.__mwtGfx.setMode(nextMode);
        else mwtStabilityWriteGfxMode(nextMode);
      }
    } catch {}
    try { window.location.reload(); } catch {}
  });

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = '复制诊断码';
  copyBtn.style.cssText = `${btnStyle}background:#242f3c;color:#fff;border:1px solid #445970;`;
  copyBtn.addEventListener('click', () => {
    const markCopied = ok => {
      if (ok === false) return;
      copyBtn.textContent = '已复制 ✓';
      window.setTimeout(() => {
        try { copyBtn.textContent = '复制诊断码'; } catch {}
      }, 1600);
    };
    try {
      const res = window.__mwtGfx?.copyDiag?.();
      if (res && typeof res.then === 'function') res.then(markCopied).catch(() => {});
      else markCopied(res);
    } catch {}
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.textContent = '继续游玩';
  dismissBtn.style.cssText = `${btnStyle}background:#242f3c;color:#fff;border:1px solid #445970;`;
  dismissBtn.addEventListener('click', () => {
    try { bar.remove(); } catch {}
  });

  bar.append(switchBtn, copyBtn, dismissBtn);
  try { document.body.append(bar); } catch {}
  return bar;
}

function mwtStabilityInitGfxCompat() {
  if (mwtStabilityGfxCompatInited) return window.__mwtGfx;
  mwtStabilityGfxCompatInited = true;

  const mode = mwtStabilityReadGfxMode();
  window.__mwtGfxCompat = mwtStabilityBuildGfxCompat(mode);
  window.__mwtGfxDiag = {
    mode,
    renderer: '',
    maxTextureSize: 0,
    multiDraw: false,
    provokingVertex: false,
    uploadErrors: 0,
    uploadRetries: 0,
    uploadRecovered: 0,
    fallbackTransparent: 0,
    oversizeCount: 0,
    contextLostCount: 0,
    staleGlErrors: 0,
    lastErrorCode: 0,
    lastStaleGlError: 0,
    lastStaleGlSize: '',
    lastFailedSize: '',
    recentErrors: [],
    simulateFailMinWidth: 0,
    simulateAlwaysFail: false,
    simulateMaxTextureSize: 0,
  };

  const getMode = () => mwtStabilityReadGfxMode();
  const getActiveMode = () =>
    mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
  const getDiag = () => ({ ...(window.__mwtGfxDiag || {}) });
  const getDiagCode = () => mwtStabilityFormatGfxDiagCode();
  const getDiagText = () => mwtStabilityFormatGfxDiagText();
  const copyDiag = () => mwtStabilityCopyText(mwtStabilityFormatGfxDiagText());
  const setMode = next => {
    const saved = mwtStabilityWriteGfxMode(mwtStabilityNormalizeGfxMode(next));
    const activeMode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
    return { mode: saved, activeMode, needsReload: saved !== activeMode };
  };
  const resetDiag = () => {
    const d = window.__mwtGfxDiag;
    if (d) {
      d.uploadErrors = 0;
      d.uploadRetries = 0;
      d.uploadRecovered = 0;
      d.fallbackTransparent = 0;
      d.oversizeCount = 0;
      d.contextLostCount = 0;
      d.staleGlErrors = 0;
      d.lastErrorCode = 0;
      d.lastStaleGlError = 0;
      d.lastFailedSize = '';
      d.lastStaleGlSize = '';
      if (Array.isArray(d.recentErrors)) d.recentErrors.length = 0;
    }
    mwtStabilityTexWarnShown = false;
    return getDiagCode();
  };

  window.__mwtOnTextureWarning = () => mwtStabilityShowTextureWarning();
  window.__mwtGfx = {
    getMode,
    getActiveMode,
    setMode,
    getDiag,
    getDiagCode,
    getDiagText,
    copyDiag,
    resetDiag,
    triggerWarningToast: mwtStabilityShowTextureWarning,
    showTextureWarning: mwtStabilityShowTextureWarning,
  };
  return window.__mwtGfx;
}

function mwtStabilityTrackAudioContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return;
  if (MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)) return;
  MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.add(ctx);
  try {
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'closed') MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
    });
  } catch {}
}

function mwtStabilityApplyGainValue(ctx, gain, muted) {
  try {
    if (!gain || !gain.gain) return;
    const param = gain.gain;
    const value = muted ? 0 : 1;
    try { param.value = value; } catch {}
    if (typeof param.setValueAtTime === 'function') {
      const now = Number(ctx?.currentTime);
      param.setValueAtTime(value, Number.isFinite(now) ? now : 0);
    }
  } catch {}
}

function mwtStabilityEnsureMasterGain(ctx) {
  if (!ctx || typeof ctx !== 'object') return null;
  if (!MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)) return null;
  const existing = MWT_STABILITY_MASTER_GAINS.get(ctx);
  if (existing) return existing;
  try {
    if (typeof ctx.createGain !== 'function') return null;
    const masterGain = ctx.createGain();
    if (!masterGain || typeof masterGain.connect !== 'function') return null;
    const destination = ctx.destination;
    if (!destination) return null;
    if (typeof mwtStabilityNativeConnect === 'function') {
      mwtStabilityNativeConnect.call(masterGain, destination);
    } else if (typeof AudioNode !== 'undefined' && typeof AudioNode.prototype?.connect === 'function') {
      AudioNode.prototype.connect.call(masterGain, destination);
    } else {
      masterGain.connect(destination);
    }
    MWT_STABILITY_MASTER_GAINS.set(ctx, masterGain);
    mwtStabilityApplyGainValue(ctx, masterGain, mwtStabilityMasterMuted);
    return masterGain;
  } catch {
    return null;
  }
}

function mwtStabilityPatchedConnect(destinationNode) {
  const nativeConnect = mwtStabilityNativeConnect;
  if (typeof nativeConnect !== 'function') return undefined;
  try {
    const ctx = (this && this.context) || (destinationNode && destinationNode.context);
    if (
      ctx &&
      destinationNode &&
      destinationNode === ctx.destination &&
      MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)
    ) {
      const masterGain = mwtStabilityEnsureMasterGain(ctx);
      if (masterGain && this !== masterGain) {
        if (arguments.length <= 1) return nativeConnect.call(this, masterGain);
        const args = Array.prototype.slice.call(arguments);
        args[0] = masterGain;
        return nativeConnect.apply(this, args);
      }
    }
  } catch {}
  return nativeConnect.apply(this, arguments);
}

function mwtStabilityInstallConnectPatch() {
  if (mwtStabilityConnectPatched) return;
  try {
    const NodeCtor = typeof window.AudioNode === 'function' ? window.AudioNode : null;
    const proto = NodeCtor && NodeCtor.prototype;
    if (!proto || typeof proto.connect !== 'function') return;
    const nativeConnect = proto.connect;
    if (typeof nativeConnect !== 'function') return;
    mwtStabilityNativeConnect = nativeConnect;
    proto.connect = mwtStabilityPatchedConnect;
    mwtStabilityConnectPatched = true;
  } catch {
    mwtStabilityConnectPatched = false;
  }
}

function mwtStabilitySyncMediaElementsMuted(muted) {
  try {
    const mediaEls = document.querySelectorAll('audio, video');
    for (const el of mediaEls) {
      try {
        if (!el || !('muted' in el)) continue;
        if (muted) {
          if (!MWT_STABILITY_MEDIA_MUTED_STATES.has(el)) {
            MWT_STABILITY_MEDIA_MUTED_STATES.set(el, Boolean(el.muted));
          }
          el.muted = true;
        } else if (MWT_STABILITY_MEDIA_MUTED_STATES.has(el)) {
          el.muted = Boolean(MWT_STABILITY_MEDIA_MUTED_STATES.get(el));
          MWT_STABILITY_MEDIA_MUTED_STATES.delete(el);
        }
      } catch {}
    }
  } catch {}
}

// 零音量保活静音：只把主增益拉到 0，绝不 suspend AudioContext，避免浏览器把后台页砍成 1 帧。
function setMasterAudioMuted(muted) {
  const next = Boolean(muted);
  mwtStabilityMasterMuted = next;
  let applied = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      const masterGain = mwtStabilityEnsureMasterGain(ctx);
      if (masterGain) {
        mwtStabilityApplyGainValue(ctx, masterGain, next);
        applied++;
      }
    } catch {}
  }
  mwtStabilitySyncMediaElementsMuted(next);
  return applied;
}

function suspendAllAudioContexts() {
  let suspended = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      if (typeof ctx.suspend === 'function') {
        const p = ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        suspended++;
      }
    } catch {}
  }
  return suspended;
}

function resumeAllAudioContexts() {
  let resumed = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      if ((ctx.state === 'suspended' || ctx.state === 'interrupted') && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        resumed++;
      }
    } catch {}
  }
  return resumed;
}

function installAudioContextTracker() {
  mwtStabilityInitGfxCompat();
  mwtStabilityInstallConnectPatch();
  if (mwtStabilityAudioTrackerInstalled) {
    return { resumeAllAudioContexts, setMasterAudioMuted, suspendAllAudioContexts };
  }
  mwtStabilityAudioTrackerInstalled = true;

  const wrapCtor = name => {
    try {
      const Native = window[name];
      if (typeof Native !== 'function') return;
      if (MWT_STABILITY_WRAPPED_AUDIO_CTORS.has(Native)) return;
      const Wrapped = new Proxy(Native, {
        construct(target, args, newTarget) {
          const ctx = Reflect.construct(target, args, newTarget === Wrapped ? target : newTarget);
          mwtStabilityTrackAudioContext(ctx);
          return ctx;
        },
        apply(target, thisArg, args) {
          const ctx = Reflect.apply(target, thisArg, args);
          mwtStabilityTrackAudioContext(ctx);
          return ctx;
        },
      });
      MWT_STABILITY_WRAPPED_AUDIO_CTORS.add(Native);
      MWT_STABILITY_WRAPPED_AUDIO_CTORS.add(Wrapped);
      window[name] = Wrapped;
    } catch {}
  };

  const originalAudioContext = window.AudioContext;
  wrapCtor('AudioContext');
  let webkitAudioContext = null;
  try { webkitAudioContext = window.webkitAudioContext; } catch {}
  if (webkitAudioContext) {
    if (webkitAudioContext === originalAudioContext) {
      try { window.webkitAudioContext = window.AudioContext; } catch {}
    } else if (webkitAudioContext !== window.AudioContext) {
      wrapCtor('webkitAudioContext');
    }
  }

  return { resumeAllAudioContexts, setMasterAudioMuted, suspendAllAudioContexts };
}

function mountStabilityGuard(options = {}) {
  const {
    getPlayer,
    getState,
    statusEl,
    isModalOpen,
    onSoftRecover,
    onHardRecover,
  } = options || {};

  const previous = window.__mwtStability;
  if (previous && typeof previous.destroy === 'function') {
    try { previous.destroy(); } catch {}
  }

  const stats = {
    pressedCount: 0,
    releasedKeysOnBlur: 0,
    wakeCount: 0,
    webglLostCount: 0,
    webglRestoredCount: 0,
    softRecoveries: 0,
    hardRecoveries: 0,
    audioResumes: 0,
    backgroundHiddenCount: 0,
    backgroundVisibleCount: 0,
  };

  let bgPolicy = { backgroundRun: true, backgroundMute: true };
  window.__mwtBackgroundRun = true;

  const pressedKeys = new Map();
  const attachedCanvases = new WeakSet();
  let canvasCleanups = [];
  let destroyed = false;
  let pendingGestureResume = false;
  let lastWebglLostAt = 0;
  let lastWebglRestoredAt = 0;
  let statusBeforeWebgl = '';
  let lastSeenFrames = -1;
  let lastProgressAt = performance.now();
  let softRetries = 0;
  let stallBar = null;
  let stallBarShown = false;
  let watchdogTimer = null;

  function keyIdOf(event) {
    return event.code || event.key || String(event.keyCode || event.which || 0);
  }

  function resumeAudioContexts() {
    const resumed = resumeAllAudioContexts();
    stats.audioResumes += resumed;
    return resumed;
  }

  function wakeHost() {
    let woke = false;
    try {
      if (typeof window.__mwtWakeHost === 'function') {
        woke = window.__mwtWakeHost() !== false;
      }
    } catch {}
    stats.wakeCount++;
    return woke;
  }

  function releaseAllKeys() {
    if (pressedKeys.size === 0) return 0;
    let player = null;
    try { player = typeof getPlayer === 'function' ? getPlayer() : null; } catch {}
    if (!player) {
      try { player = document.querySelector('swf2es-player'); } catch {}
    }
    const target = player || window;
    let released = 0;
    for (const info of pressedKeys.values()) {
      try {
        const ev = new KeyboardEvent('keyup', {
          key: info.key,
          code: info.code,
          keyCode: info.keyCode,
          which: info.keyCode,
          location: info.location,
          bubbles: true,
          cancelable: true,
        });
        try {
          if (ev.keyCode !== info.keyCode) {
            Object.defineProperty(ev, 'keyCode', { get: () => info.keyCode });
          }
          if (ev.which !== info.keyCode) {
            Object.defineProperty(ev, 'which', { get: () => info.keyCode });
          }
        } catch {}
        target.dispatchEvent(ev);
        released++;
      } catch {
        try {
          target.dispatchEvent(new Event('keyup', { bubbles: true, cancelable: true }));
          released++;
        } catch {}
      }
    }
    pressedKeys.clear();
    stats.pressedCount = 0;
    if (released > 0) stats.releasedKeysOnBlur += released;
    return released;
  }

  function applyBackgroundPolicy() {
    if (destroyed) return;
    window.__mwtBackgroundRun = bgPolicy.backgroundRun === true;
    if (document.visibilityState !== 'visible') {
      pendingGestureResume = true;
      releaseAllKeys();
      stats.backgroundHiddenCount++;
      if (bgPolicy.backgroundRun === true) {
        // 零音量保活：保持 AudioContext running 以维持 30Hz 后台托管，只把主增益压到 0。
        resumeAudioContexts();
        setMasterAudioMuted(Boolean(bgPolicy.backgroundMute));
        return;
      }
      setMasterAudioMuted(true);
      suspendAllAudioContexts();
      return;
    }
    stats.backgroundVisibleCount++;
    setMasterAudioMuted(false);
    resumeAudioContexts();
    wakeHost();
    attachCanvasFallbackListeners();
    resetStallTracking();
    hideStallBar();
  }

  function onKeyDown(event) {
    if (destroyed) return;
    const id = keyIdOf(event);
    pressedKeys.set(id, {
      key: event.key,
      code: event.code,
      keyCode: event.keyCode || event.which || 0,
      location: event.location || 0,
    });
    stats.pressedCount = pressedKeys.size;
    if (pendingGestureResume) {
      pendingGestureResume = false;
      resumeAudioContexts();
      wakeHost();
    }
  }

  function onKeyUp(event) {
    if (destroyed) return;
    pressedKeys.delete(keyIdOf(event));
    stats.pressedCount = pressedKeys.size;
  }

  function onBlur() {
    if (destroyed) return;
    pendingGestureResume = true;
    releaseAllKeys();
  }

  function onPageHide() {
    if (destroyed) return;
    pendingGestureResume = true;
    releaseAllKeys();
  }

  function onVisibilityChange() {
    if (destroyed) return;
    applyBackgroundPolicy();
  }

  function onFocus() {
    if (destroyed) return;
    if (document.visibilityState === 'hidden') return;
    setMasterAudioMuted(false);
    resumeAudioContexts();
    wakeHost();
    attachCanvasFallbackListeners();
  }

  function onPointerDown() {
    if (destroyed) return;
    if (pendingGestureResume) {
      pendingGestureResume = false;
      resumeAudioContexts();
      wakeHost();
    }
  }

  function resetStallTracking() {
    lastSeenFrames = -1;
    lastProgressAt = performance.now();
    softRetries = 0;
  }

  function ensureStallBar() {
    if (stallBar && stallBar.isConnected) return stallBar;
    const bar = document.createElement('div');
    bar.id = 'mwt-stability-stall-bar';
    bar.setAttribute('role', 'status');
    bar.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:18px',
      'transform:translateX(-50%)',
      'z-index:2147483000',
      'display:none',
      'align-items:center',
      'gap:10px',
      'padding:10px 14px',
      'border-radius:8px',
      'background:rgba(16,24,34,.96)',
      'border:1px solid #445970',
      'box-shadow:0 8px 28px rgba(0,0,0,.45)',
      'color:#e6eef5',
      'font:13px/1.4 "Noto Sans CJK SC","MWTFont",system-ui,sans-serif',
      'max-width:min(92vw,720px)',
    ].join(';');

    const recoverBtn = document.createElement('button');
    recoverBtn.type = 'button';
    recoverBtn.textContent = '画面疑似暂停 · 点此恢复（不丢已存进度）';
    recoverBtn.style.cssText =
      'background:#ff9d50;color:#101820;border:0;border-radius:5px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer;';
    recoverBtn.addEventListener('click', async () => {
      if (destroyed) return;
      stats.hardRecoveries++;
      hideStallBar();
      try {
        await onHardRecover?.();
      } catch (err) {
        console.error('[MWT] 稳定性恢复失败：', err);
      }
      resetStallTracking();
    });

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.textContent = '忽略';
    ignoreBtn.style.cssText =
      'background:#242f3c;color:#fff;border:1px solid #445970;border-radius:5px;padding:6px 12px;font:inherit;cursor:pointer;';
    ignoreBtn.addEventListener('click', () => {
      hideStallBar();
      resetStallTracking();
    });

    bar.append(recoverBtn, ignoreBtn);
    document.body?.append(bar);
    stallBar = bar;
    return bar;
  }

  function showStallBar() {
    if (stallBarShown) return;
    stallBarShown = true;
    const bar = ensureStallBar();
    bar.hidden = false;
    bar.style.display = 'flex';
  }

  function hideStallBar() {
    stallBarShown = false;
    if (stallBar) {
      stallBar.hidden = true;
      stallBar.style.display = 'none';
    }
  }

  function clearStallWarning() {
    resetStallTracking();
    hideStallBar();
  }

  function handleWebglLost(event) {
    if (destroyed) return;
    const now = performance.now();
    if (now - lastWebglLostAt < 100) return;
    lastWebglLostAt = now;
    stats.webglLostCount++;
    if (window.__mwtGfxDiag) window.__mwtGfxDiag.contextLostCount = (window.__mwtGfxDiag.contextLostCount || 0) + 1;
    clearStallWarning();
    if (statusEl) {
      if (!statusBeforeWebgl) statusBeforeWebgl = statusEl.textContent || '';
      statusEl.textContent = '检测到系统切屏/截屏导致画面暂离，正在自动恢复…';
    }
    try { event?.preventDefault?.(); } catch {}
  }

  function handleWebglRestored(event) {
    if (destroyed) return;
    const now = performance.now();
    if (now - lastWebglRestoredAt < 100) return;
    lastWebglRestoredAt = now;
    stats.webglRestoredCount++;
    clearStallWarning();
    wakeHost();
    resumeAudioContexts();
    if (statusEl) {
      statusEl.textContent = statusBeforeWebgl || '画面已恢复';
      statusBeforeWebgl = '';
    }
    try { event?.preventDefault?.(); } catch {}
    attachCanvasFallbackListeners();
  }

  function attachCanvasFallbackListeners() {
    if (destroyed) return;
    let player = null;
    try { player = typeof getPlayer === 'function' ? getPlayer() : null; } catch {}
    const root = player?.shadowRoot;
    if (!root) return;
    let canvases = [];
    try { canvases = Array.from(root.querySelectorAll('canvas')); } catch {}
    for (const canvas of canvases) {
      if (attachedCanvases.has(canvas)) continue;
      attachedCanvases.add(canvas);
      const onLost = ev => handleWebglLost(ev);
      const onRestored = ev => handleWebglRestored(ev);
      try {
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);
        canvasCleanups.push(() => {
          try { canvas.removeEventListener('webglcontextlost', onLost); } catch {}
          try { canvas.removeEventListener('webglcontextrestored', onRestored); } catch {}
        });
      } catch {}
    }
  }

  function runWatchdog() {
    if (destroyed) return;
    if (document.visibilityState !== 'visible') return;

    let state = null;
    try { state = typeof getState === 'function' ? getState() : null; } catch {}
    if (!state || state.started !== true) {
      resetStallTracking();
      hideStallBar();
      return;
    }

    let modalOpen = false;
    try { modalOpen = Boolean(typeof isModalOpen === 'function' ? isModalOpen() : false); } catch {}
    if (modalOpen) {
      resetStallTracking();
      hideStallBar();
      return;
    }

    attachCanvasFallbackListeners();

    const frames = Number(state.frames) || 0;
    const now = performance.now();
    if (lastSeenFrames < 0) {
      lastSeenFrames = frames;
      lastProgressAt = now;
      return;
    }
    if (frames !== lastSeenFrames) {
      lastSeenFrames = frames;
      lastProgressAt = now;
      softRetries = 0;
      hideStallBar();
      return;
    }

    const stuckMs = now - lastProgressAt;
    if (stuckMs >= 2500 && softRetries < 3) {
      softRetries++;
      stats.softRecoveries++;
      try { window.__mwtWakeHost?.(); } catch {}
      resumeAudioContexts();
      try { window.dispatchEvent(new Event('resize')); } catch {}
      try { onSoftRecover?.(); } catch {}
      return;
    }
    if (stuckMs >= 6000 && softRetries >= 3) {
      showStallBar();
    }
  }

  function getStats() {
    return {
      ...stats,
      pressedCount: pressedKeys.size,
      stallBarShown,
      destroyed,
      backgroundRun: bgPolicy.backgroundRun,
      backgroundMute: bgPolicy.backgroundMute,
      masterAudioMuted: mwtStabilityMasterMuted,
    };
  }

  function setBackgroundPolicy(partial) {
    if (partial && typeof partial === 'object') {
      if (typeof partial.backgroundRun === 'boolean') bgPolicy.backgroundRun = partial.backgroundRun;
      if (typeof partial.backgroundMute === 'boolean') bgPolicy.backgroundMute = partial.backgroundMute;
    }
    window.__mwtBackgroundRun = bgPolicy.backgroundRun === true;
    applyBackgroundPolicy();
    return { ...bgPolicy };
  }

  function getBackgroundPolicy() {
    return { ...bgPolicy };
  }

  function triggerWake() {
    resumeAudioContexts();
    return wakeHost();
  }

  function resumeAudio() {
    return resumeAudioContexts();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (watchdogTimer !== null) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const cleanup of canvasCleanups) {
      try { cleanup(); } catch {}
    }
    canvasCleanups = [];
    hideStallBar();
    try { stallBar?.remove(); } catch {}
    stallBar = null;
    if (window.__mwtOnWebglLost === handleWebglLost) window.__mwtOnWebglLost = null;
    if (window.__mwtOnWebglRestored === handleWebglRestored) window.__mwtOnWebglRestored = null;
    if (window.__mwtStability === diagnostics) window.__mwtStability = null;
    if (window.__mwtStabilityGuard === diagnostics) window.__mwtStabilityGuard = null;
  }

  const diagnostics = {
    getStats,
    setBackgroundPolicy,
    getBackgroundPolicy,
    releaseAllKeys,
    triggerWake,
    resumeAudio,
    destroy,
    stats,
  };

  window.__mwtOnWebglLost = handleWebglLost;
  window.__mwtOnWebglRestored = handleWebglRestored;
  window.__mwtStability = diagnostics;
  window.__mwtStabilityGuard = diagnostics;

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('focus', onFocus);
  window.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('visibilitychange', onVisibilityChange);

  attachCanvasFallbackListeners();
  watchdogTimer = setInterval(runWatchdog, 1500);

  return diagnostics;
}

export {
  installAudioContextTracker,
  mountStabilityGuard,
  resumeAllAudioContexts,
  setMasterAudioMuted,
  suspendAllAudioContexts,
  mwtStabilityBuildGfxCompat,
  mwtStabilityInitGfxCompat,
};
