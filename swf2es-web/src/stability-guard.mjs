// M4 稳定性护栏：音频上下文追踪、失焦松键、后台返回唤醒、WebGL 上下文丢失恢复与卡顿看门狗。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，顶层名称统一带 MWT_STABILITY / mwtStability 前缀避免冲突。

const MWT_STABILITY_TRACKED_AUDIO_CONTEXTS = new Set();
const MWT_STABILITY_WRAPPED_AUDIO_CTORS = new WeakSet();
let mwtStabilityAudioTrackerInstalled = false;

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
  if (mwtStabilityAudioTrackerInstalled) {
    return { resumeAllAudioContexts };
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

  return { resumeAllAudioContexts };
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
  };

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
    if (document.visibilityState === 'hidden') {
      pendingGestureResume = true;
      releaseAllKeys();
      return;
    }
    if (document.visibilityState === 'visible') {
      resumeAudioContexts();
      wakeHost();
      attachCanvasFallbackListeners();
    }
  }

  function onFocus() {
    if (destroyed) return;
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
    };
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
  }

  const diagnostics = {
    getStats,
    releaseAllKeys,
    triggerWake,
    resumeAudio,
    destroy,
    stats,
  };

  window.__mwtOnWebglLost = handleWebglLost;
  window.__mwtOnWebglRestored = handleWebglRestored;
  window.__mwtStability = diagnostics;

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

export { installAudioContextTracker, mountStabilityGuard, resumeAllAudioContexts };
