# Step M4 Batch 3: UI Transition Freeze Fix + Windows Alt-Tab / Screenshot Anti-Freeze Hardening

## Goal
Fix BOTH remaining M4 stability bugs in one cohesive batch across AS3, `swf2es` runtime patches, and the Web page shell (both `multi` and `single` modes):
1. **Probabilistic UI Transition Freeze** (opening intro / level intro `Dialogbox` frozen as a 2px pure-white horizontal line; armory/lobby `TweenLite` fade/scale transitions frozen midway).
2. **Windows Alt-Tab / Minimize / System (`Win+Shift+S`) & QQ (`Ctrl+Alt+A`) Screenshot Probabilistic Freeze & Stuck Keys / Audio Suspend**.

## Exact Target Files & Requirements

### 1. `decompiled/gamefile/scripts/gs/TweenLite.as` + `config/build/swf-script-patches.txt`
- **Root cause**: `TweenLite.as` line 104 creates `_all[$target] = new Dictionary(true);` (`weakKeys = true`) and stores the `TweenLite` instance ONLY as a weak key (`_all[$target][this] = this`). In `swf2es` (module `9228`), `Dictionary(true)` is backed by JS `WeakMap` + `WeakRef`. Whenever V8 runs GC during a `0.2s~0.5s` UI tween (`Dialogbox.as`, `UIGroup.as`, `ArmsIconBox.as`, `CarIconBox.as`, `MaterialsUI.as`), V8 collects the `TweenLite` object mid-animation, freezing the UI mid-transition and preventing `onComplete` from firing!
- **Required changes**:
  1. In `decompiled/gamefile/scripts/gs/TweenLite.as`:
     - Change line 104 from `_all[$target] = new Dictionary(true);` to `_all[$target] = new Dictionary(false);` (active tweens are already cleanly deleted in `removeTween(this)` upon completion and in `killTweensOf`, and empty buckets are purged by `killGarbage`).
     - Refresh `_curTime = getTimer();` right before `this.initTime = _curTime;` (around line 97) so a tween created after returning from background/screenshot never inherits a stale `_curTime`.
  2. In `config/build/swf-script-patches.txt`:
     - Append `gs\TweenLite.as` (if not already present) so `scripts\build_swf.bat` compiles it into `build\game.swf`.

### 2. `swf2es-web/scripts/patch-swf2es.mjs`
Add **Anchor K** and **Anchor L** inside `patchSwf2esRuntimeFixes(src)` (so BOTH `multi` and `single` receive them!), include `anchorK` and `anchorL` in `missing` checks and `stats` (and forward `anchorK` / `anchorL` in `patchSwf2esSource`'s `stats` object too!):
- **Anchor K (Clock-Jump Clamp + Background-Return Wake in `hy` `shown` / `tick` / `step`)**:
  - Match the exact `shown` + `tick` + `idle` + `step` sequence in `swf2es.js`:
    `shown=()=>{"visible"===document.visibilityState&&(this.dirty=!0)};tick=A=>{this.frame=requestAnimationFrame(this.tick);let t=null!==this.frameTime&&A-this.frameTime<hF;this.frameTime=A,this.step(A,!0),t&&(this.framed=performance.now())};idle=()=>{let A=performance.now(),t=A-this.framed>=hF;this.pump=setTimeout(this.idle,t?1e3/(this.player.frameRate||24):hF),t&&this.step(A,!1)};step(A,t){let e=null===this.last?A:Math.max(A,this.last),g=null===this.last?0:e-this.last;this.last=e,`
    (Use `\w+` capture groups for minified identifiers like `A`, `t`, `e`, `g`, `hF` so it stays resilient across minor minifier shifts, while remaining uniquely matched!)
  - Replacement behavior:
    - In `shown`: when `"visible"===document.visibilityState`, set `this.dirty=!0`, `this.last=null`, `this.frameTime=null`, call `this.layout()`, and if `!this.destroyed&&!this.frame` call `this.run()`.
    - In `tick`: if `this.destroyed` return immediately; otherwise schedule `this.frame=requestAnimationFrame(this.tick)` and step cleanly.
    - In `step`: clamp `g` to `Math.min(100, e - this.last)` so returning from Alt-Tab / minimize / screenshot overlay NEVER dumps a 5,000–60,000ms catch-up burst into `this.player.advance(g, this.busy)`.
- **Anchor L (WebGL `webglcontextlost`/`webglcontextrestored` Dirty Repaint + Host Wake Hook in `hy` constructor)**:
  - Match `document.addEventListener("visibilitychange",this.shown),this.unbind.push(()=>document.removeEventListener("visibilitychange",this.shown)),this.resize=new ResizeObserver(()=>this.layout()),this.resize.observe(A),this.layout()` (with `\w+` for `A`).
  - Replacement behavior:
    - Preserve the original statements, AND right before `this.layout()` attach WebGL context listeners on `this.view.canvas` (cleaned up in `this.unbind`):
      - `webglcontextlost`: call `ev.preventDefault?.()`, set `this.dirty=!0; this.last=null;`, call `globalThis.__mwtOnWebglLost?.()`.
      - `webglcontextrestored`: set `this.dirty=!0; this.last=null; this.layout();`, if `!this.destroyed&&!this.frame` call `this.run()`, call `globalThis.__mwtOnWebglRestored?.()`.
    - Register `const __wake = () => { if (this.destroyed) return !1; this.dirty = !0; this.last = null; this.frameTime = null; this.layout(); if (!this.frame) this.run(); return !0; }; globalThis.__mwtWakeHost = __wake;` and in `this.unbind.push(...)` remove the canvas listeners and clear `globalThis.__mwtWakeHost` if it still equals `__wake`.

### 3. New File: `swf2es-web/src/stability-guard.mjs`
Create a clean, zero-dependency module (bundled into `mwt-save.js` via `build.mjs` — remember `buildSaveRuntimeBundle()` strips top-level `import {...}` and `export` keywords and wraps all modules in one IIFE, so avoid conflicting top-level names with other `src/*.mjs` files!).
Export `installAudioContextTracker()` and `mountStabilityGuard(options)`:
1. **`installAudioContextTracker()`**:
   - Safe to call once before `swf2es` loads. Wraps `window.AudioContext` (and `window.webkitAudioContext` if distinct) with a Proxy/subclass that records WeakRefs (or Set with `closed` cleanup) of every created `AudioContext`.
   - Exposes `resumeAllAudioContexts()` which resumes any tracked context whose `state === 'suspended' || state === 'interrupted'`.
2. **`mountStabilityGuard({ getPlayer, getState, statusEl, isModalOpen, onSoftRecover, onHardRecover })`**:
   - **Stuck-Key Release on Focus Loss**:
     - Tracks pressed keys (`Map<string, { key, code, keyCode, location }>`) on `window` `keydown` (capture) and deletes on `keyup` (capture).
     - On `window` `blur`, `pagehide`, and `document` `visibilitychange` (when `hidden`), iterates all currently held keys, dispatches synthetic `KeyboardEvent('keyup', { key, code, keyCode, which: keyCode, location, bubbles: true, cancelable: true })` to the current `<swf2es-player>` element (falling back to `window`), clears the map, and increments `stats.releasedKeysOnBlur`.
   - **Foreground Return & Audio Auto-Resume**:
     - On `document` `visibilitychange` (when `visible`), `window` `focus`, and first `pointerdown`/`keydown` after return:
       - Calls `resumeAllAudioContexts()`.
       - Calls `window.__mwtWakeHost?.()` (on `visible`/`focus`) and increments `stats.wakeCount`.
   - **WebGL Context Loss / Restore Hooks**:
     - Installs `window.__mwtOnWebglLost` and `window.__mwtOnWebglRestored`:
       - On lost: increments `stats.webglLostCount`, updates `statusEl` gently (`检测到系统切屏/截屏导致画面暂离，正在自动恢复…`), clears any stale stall warning.
       - On restored: increments `stats.webglRestoredCount`, calls `window.__mwtWakeHost?.()`, calls `resumeAllAudioContexts()`, restores `statusEl` text cleanly.
     - Also attaches fallback `webglcontextlost`/`webglcontextrestored` listeners on any canvas found inside `player.shadowRoot` if needed (guarded against double-counting with a short debounce or WeakSet).
   - **Non-Intrusive Stall Watchdog**:
     - Runs a 1500ms `setInterval`. Only checks when `document.visibilityState === 'visible'`, `getState()?.started === true`, and `!isModalOpen?.()`.
     - Tracks `lastSeenFrames` and `lastProgressAt = performance.now()`.
     - If `state.frames` hasn't advanced for `>= 2500ms` (and soft retries < 3): calls `window.__mwtWakeHost?.()`, `resumeAllAudioContexts()`, dispatches a harmless `window.dispatchEvent(new Event('resize'))`, increments `stats.softRecoveries`.
     - Only if STILL stuck for `>= 6000ms` after soft recoveries: displays a small non-blocking dark-theme recovery bar (with a button「画面疑似暂停 · 点此恢复（不丢已存进度）」calling `onHardRecover()` and a「忽略」button) — NEVER silently reloads or destroys an active game! Auto-hides immediately as soon as `state.frames` advances again.
   - Expose diagnostics object on `window.__mwtStability` with `{ getStats, releaseAllKeys, triggerWake, resumeAudio, destroy }`.

### 4. Wire into `swf2es-web/scripts/build.mjs`, `swf2es-web/src/index.html`, and `swf2es-web/src/single-template.html`
- **`swf2es-web/scripts/build.mjs`**:
  - Add `'stability-guard.mjs'` to `files` in `buildSaveRuntimeBundle()`.
  - Export `installAudioContextTracker` and `mountStabilityGuard` on `window.MwtSave`.
- **`swf2es-web/src/index.html`** & **`swf2es-web/src/single-template.html`**:
  - Call `window.MwtSave.installAudioContextTracker();` right at script startup (before loading `swf2es`!).
  - Mount `stabilityGuard = window.MwtSave.mountStabilityGuard({ getPlayer: () => playerInstance, getState: () => state, statusEl, isModalOpen: () => Boolean((modifierUi?.modalEl && !modifierUi.modalEl.hidden) || (saveUi?.modalEl && !saveUi.modalEl.hidden)), onHardRecover: async () => { await mountAndLoadPlayer(); statusEl.textContent = '已从切屏/截屏异常中恢复至主题界面'; } });`.
  - Keep existing UI & behavior 100% intact.

### 5. `swf2es-web/scripts/smoke-test.mjs`
Add a `runStabilityM4Test(page)` check that runs on BOTH `multi` and `single` modes and adds `stabilityM4: stabilityM4?.ok === true` to `checks`:
1. Verify `window.__mwtStability` and `typeof window.__mwtWakeHost === 'function'` exist.
2. Simulate stuck-key scenario: dispatch `keydown` for `KeyA` (`key: 'a', code: 'KeyA', keyCode: 65`) + `window.dispatchEvent(new Event('blur'))`, verify `stats.pressedCount === 0` and `stats.releasedKeysOnBlur >= 1`.
3. Simulate background/return (`window.dispatchEvent(new Event('focus'))` + `window.__mwtStability.triggerWake()`), wait 300ms, verify `frames` keep advancing and `wakeCount >= 1`.
4. Simulate WebGL context lost + restored hooks (`window.__mwtOnWebglLost()`, `window.__mwtOnWebglRestored()`), wait 300ms, verify `webglLostCount >= 1`, `webglRestoredCount >= 1`, `frames` keep advancing, and `consoleErrors.length === 0`.

## Out-of-Scope / Boundaries
- Do NOT touch `Game.as` (requires P-code approval!).
- Do NOT run `build_swf.bat` or `smoke-test.mjs` yourself (orchestrator will rebuild SWF + web and run Playwright verification).
- Do run `node swf2es-web/scripts/patch-swf2es.mjs` and `node --check` on all edited `.mjs` files to verify Anchors A–L and syntax before finishing.
