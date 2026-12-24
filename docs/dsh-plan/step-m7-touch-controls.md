# Step Spec: M7 手机端适配、4 模式触屏虚拟手柄、键鼠共存与 240Hz 自动档

## Workspace & Hard Rules
- Workspace: `d:\superalloy\GitHub\正在开发\metalwartale3-swf2es`
- **DO NOT** touch `decompiled\*`, `Game.as`, `runtime\感谢公告.txt`, or `swf2es-web\dist\*`.
- **DO NOT** run `build_swf.bat`, `node`, `pwsh`, or grep minified files in `dist/`. Only edit/create the 5 source files listed below. The coordinator (Antigravity) will review `git diff`, build `dist/`, add LAN script & Playwright smoke tests, and run full verification.
- Note on bundling (`swf2es-web/scripts/build.mjs`): `buildSaveRuntimeBundle()` concatenates `.mjs` files in `swf2es-web/src/` into a single IIFE (`mwt-save.js`), stripping top-level `import`/`export`. Therefore, in `touch-controls.mjs`, prefix all top-level constants/functions with `MWT_TOUCH_` / `mwtTouch` (except the exported `mountTouchControls` function) to avoid name collisions!

---

## Target Files (5 files total)
1. **NEW**: `swf2es-web/src/touch-controls.mjs`
2. **EDIT**: `swf2es-web/src/fps-control.mjs`
3. **EDIT**: `swf2es-web/scripts/build.mjs`
4. **EDIT**: `swf2es-web/src/index.html`
5. **EDIT**: `swf2es-web/src/single-template.html`

---

## Task 1: `swf2es-web/src/fps-control.mjs` — 开放 240Hz 与自动档最高 240Hz（默认保持 60Hz）
1. Keep `MWT_FPS_DEFAULT_MODE = '60'`.
2. Change `MWT_FPS_MAX_AUTO_FPS` from `144` to `240`.
3. In `MWT_FPS_MODES`:
   - Add a `'240'` card right after `'144'`:
     ```js
     {
       mode: '240',
       title: '240Hz 极速',
       desc: '连续补帧至 240Hz，适合 240Hz 高刷显示器或旗舰高刷屏',
       buttonText: '补帧 240Hz',
       enabled: true,
       targetFps: 240,
     },
     ```
   - Update `'auto'` card so `targetFps: 240` and `desc: '自动跟随当前屏幕刷新率（最高封顶 240Hz；iOS 浏览器受系统限制默认 60Hz）'`.

---

## Task 2: `swf2es-web/src/touch-controls.mjs` — 4 模式触控手柄 + 键鼠共存 + 自定义按键编辑 + 左摇杆下拉 `S` 修复

### 2.1 CRITICAL `swf2es` Engine Input Rules (Verified from `swf2es.js` & `bindPointer`)
1. **NEVER use `<button>` inside the in-game touch HUD overlay!**
   - `swf2es` ignores keyboard events when `event.target` is `BUTTON`/`INPUT`, AND listens to `focusout` on `<swf2es-player>` (calling `player.setActive(false)` if focus leaves `<swf2es-player>`!).
   - Use `<div class="mwt-touch-..." role="button">` for all HUD buttons/sticks/floating pill, and call `e.preventDefault(); e.stopPropagation();` on `pointerdown`, plus `player?.focus?.({ preventScroll: true })` so `<swf2es-player>` never loses focus!
   - (Inside the settings modal dialog `modalEl`, normal `<button>` / `<input>` are fine because gameplay is paused/covered.)
2. **Exact Keyboard Dispatch (`KeysGroup.as` default bindings)**:
   - Dispatch `KeyboardEvent('keydown' | 'keyup')` directly onto `player = getPlayer()` (fallback `window`), with `bubbles: true, cancelable: true`, AND `Object.defineProperty(ev, 'keyCode', { get: () => info.keyCode })` + `Object.defineProperty(ev, 'which', { get: () => info.keyCode })` (same pattern as `stability-guard.mjs`).
   - Exact key map:
     - `left`: `{ key: 'a', code: 'KeyA', keyCode: 65 }`
     - `right`: `{ key: 'd', code: 'KeyD', keyCode: 68 }`
     - `jump`: `{ key: 'w', code: 'KeyW', keyCode: 87 }` (跳跃 / 二段反重力)
     - `interact`: `{ key: 's', code: 'KeyS', keyCode: 83 }` (传送门 / 补给站)
     - `rocket`: `{ key: 'q', code: 'KeyQ', keyCode: 81 }` (火箭推进器)
     - `plasma`: `{ key: 'e', code: 'KeyE', keyCode: 69 }` (等离子护盾)
     - `change`: `{ key: 'f', code: 'KeyF', keyCode: 70 }` (机甲变形)
     - `lighting`: `{ key: ' ', code: 'Space', keyCode: 32 }` (卫星闪电炮)
     - `weapon1`: `{ key: '1', code: 'Digit1', keyCode: 49 }`
     - `weapon2`: `{ key: '2', code: 'Digit2', keyCode: 50 }`
     - `weapon3`: `{ key: '3', code: 'Digit3', keyCode: 51 }`
     - `weapon4`: `{ key: '4', code: 'Digit4', keyCode: 52 }`
     - `menu`: `{ key: 'Escape', code: 'Escape', keyCode: 27 }`
   - Track currently pressed virtual keys in a `Map`/`Set` so repeated frames don't spam `keydown`, and provide `releaseAll()` called on `window` `blur`, `pagehide`, `document` `visibilitychange`, mode changes, edit-mode entry, and HUD hide.
3. **Exact Canvas Aim & Shoot `PointerEvent` Dispatch (`bindPointer` rules — DO NOT VIOLATE!)**:
   - Target element MUST be the inner canvas: `const canvas = player?.shadowRoot?.querySelector('canvas');` (because `bindPointer` checks `e.composedPath()[0] === canvas`!).
   - Synthetic events MUST use `pointerType: 'mouse', pointerId: 9901, isPrimary: true, bubbles: true, composed: true, cancelable: true`. (Why `'mouse'`? Because `swf2es` ignores non-primary `'touch'` pointers when Flash `Multitouch` is off, so if the left thumb touches the left stick first, a second `'touch'` finger on the canvas would be ignored! Translating aim/canvas touch into synthetic `'mouse'` makes multi-touch aiming + UI clicking work 100% reliably!)
   - **CRITICAL `button` property on `PointerEvent`**:
     - For `'pointermove'`: **MUST pass `button: -1`, `buttons: isDown ? 1 : 0`**! (In `swf2es`, `if (t.button >= 0)` treats `pointermove` as a button state transition instead of cursor movement, and `new PointerEvent` defaults `button` to `0` unless `-1` is passed!)
     - For `'pointerdown'`: first dispatch `'pointermove'` (`button: -1, buttons: 0`), then `'pointerdown'` (`button: 0, buttons: 1`).
     - For `'pointerup'`: dispatch `'pointerup'` (`button: 0, buttons: 0`).
   - Clamp `(clientX, clientY)` strictly inside `canvas.getBoundingClientRect()` (`[rect.left + 2, rect.right - 2]`, `[rect.top + 2, rect.bottom - 2]`).
   - For **Right Aim Joystick** direction `(nx, ny)` (where `hypot(nx, ny) >= 0.22`):
     - Compute normalized stage point around hero combat area: `normX = 0.5 + nx * 0.28`, `normY = 0.55 + ny * 0.30` (clamped to `[0.03, 0.97]`), map to `rect.left + normX * rect.width`, `rect.top + normY * rect.height`.
     - When stick enters active zone (`>= 0.22`), send synthetic `pointermove` + `pointerdown`; while dragged, send synthetic `pointermove` (`button: -1, buttons: 1`); when stick drops below `0.22` or pointer releases/cancels, send synthetic `pointerup` (`button: 0, buttons: 0`).

### 2.2 Left Joystick & "老友重逢" Portal `S` Bug Fix (Dual Insurance)
- Left joystick horizontal axis:
  - `nx <= -0.24` -> hold `left` (`A`), release `right` (`D`).
  - `nx >= 0.24` -> hold `right` (`D`), release `left` (`A`).
  - Otherwise release both `left` and `right`.
- **Left joystick downward pull -> `S` (`interact`, keyCode 83) — DEFAULT ON (`downTriggerS: true`)**:
  - In `HeroCarKey.as`, `kS.s == "down"` only triggers on the single frame `S` transitions to down.
  - Therefore, when `downTriggerS` is enabled and `ny >= 0.52`:
    - Immediately trigger an `S` pulse (`keydown` 83 -> `setTimeout` 55ms -> `keyup` 83), AND start a `400ms` interval timer that re-pulses `S` every `400ms` while `ny >= 0.52` remains held!
    - Clear the pulse timer and ensure `S` is released as soon as `ny < 0.45` or the stick is released.
- Also provide a dedicated draggable HUD button **`互动 S`** (`showInteractBtn: true` by default; can be toggled off in settings).

### 2.3 All 4 Control Modes + Physical Mouse/Keyboard Coexistence
Support switching seamlessly among 4 modes (`mode` persisted in `localStorage` under `'mwt3:touch-config-v1'`):
1. `'dual-fixed'` — **1. 经典左右固定摇杆**：左下固定移动摇杆 + 右下固定瞄准射击摇杆。
2. `'left-float'` — **2. 左半屏浮动摇杆 + 右固定摇杆**：
   - Left-half touch zone (`left: 0, width: 48%`) behind HUD buttons + right fixed aim joystick.
   - Smart tap pass-through on floating zone: on `pointerdown`, record `(startX, startY, startTime)`. Only activate floating joystick once drag distance `>= 10px` (or held `> 190ms`). If released within `180ms` and `< 10px` movement, forward a clean synthetic click (`pointermove` -> `pointerdown` -> `pointerup` at `(clientX, clientY)`) to `canvas` so clicking lobby/menu UI buttons on the left half still works effortlessly!
3. `'right-float'` — **3. 左固定摇杆 + 右半屏浮动摇杆**：
   - Left fixed move joystick + right-half floating aim joystick zone (`left: 52%, width: 48%`), with the same `< 180ms` & `< 10px` tap pass-through to `canvas`!
4. `'full-aim'` — **4. 左摇杆 + 全屏直触瞄准射击**：
   - Left fixed move joystick (no right stick).
   - Full-stage touch-aim layer (behind HUD buttons, over `<swf2es-player>`):
     - **Coexistence with real desktop/OTG mouse**: For `e.pointerType === 'mouse'` when `mouseSimulateTouch` is `false` (default), set `pointer-events: none` on the full-aim backdrop (or listen on `stageEl` only for `e.pointerType === 'touch' || config.mouseSimulateTouch`!), so real physical mouse hovering, aiming, and clicking pass straight to `<swf2es-player>` natively with ZERO interference!
     - When `e.pointerType === 'touch'` (or `config.mouseSimulateTouch === true`) presses on the stage outside HUD buttons: `e.preventDefault(); e.stopPropagation();` (preventing native non-primary touch issues) and forward `(clientX, clientY)` as synthetic `'mouse'` `pointermove` + `pointerdown`, continuous `pointermove` (`button: -1, buttons: 1`) while dragging, and `pointerup` on release! This simultaneously lets the player aim & shoot anywhere on screen in battle AND tap any in-game button in menus!
- **All HUD buttons & sticks** use `PointerEvent` + `setPointerCapture(e.pointerId)` + `e.stopPropagation()`, tracking each control's active `pointerId` independently so multi-touch (left stick + right stick/aim + jump + skill simultaneously) AND desktop "keyboard WASD + mouse dragging right virtual stick" hybrid play work seamlessly!

### 2.4 HUD Buttons & Custom Layout Editor (`编辑按键`)
- Default HUD controls (all positioned in `%` relative to `#stage` so they scale cleanly at any screen size & fullscreen):
  - `leftStick` (移动摇杆, bottom-left, e.g. `x: 13, y: 74`)
  - `rightStick` (瞄准摇杆, bottom-right, e.g. `x: 86, y: 74` — shown in `'dual-fixed'` and `'left-float'`)
  - `jump` (`跳/反重力 W`, right cluster, e.g. `x: 73, y: 82`)
  - `interact` (`互动 S`, near left stick or lower-mid, e.g. `x: 26, y: 84`, shown when `showInteractBtn`)
  - 4 skill buttons arranged ergonomically in an arc around the right area:
    - `rocket` (`推进 Q`, `x: 73, y: 63`)
    - `plasma` (`护盾 E`, `x: 81, y: 53`)
    - `change` (`机甲 F`, `x: 90, y: 50`)
    - `lighting` (`闪电 空格`, `x: 65, y: 73`)
  - Compact weapon & pause pills near top-right / top-center of stage:
    - `weaponCycle` or `weapon1`..`weapon3` (`武1` `武2` `武3` + `暂停 Esc`, e.g. top area `y: 10`, `x: 62, 69, 76, 93` — keep compact so they don't block HUD bars!)
  - Tiny floating quick-bar / pill (`🎮 触控` / `收起` / `⚙`) at top-center (`x: 50, y: 6`) when touch HUD is active or in fullscreen so mobile players can collapse/expand the virtual pad (e.g. while browsing the shop/armory) or open settings with 1 tap!
- **Layout Editor Mode (`editMode`)**:
  - Triggered from the Touch Settings modal (`自定义调整按键位置`).
  - Closes modal, shows a compact banner at top of `#stage`: `正在编辑按键布局：直接拖动摇杆或按键调整位置` with `[保存退出]` and `[恢复默认位置]` `<div role="button">` actions.
  - While `editMode === true`, dragging any visible stick/button moves its `(x%, y%)` clamped to `[4, 96]` instead of firing game inputs, and saves into `localStorage` (`'mwt3:touch-config-v1'`).
- **Touch Settings Modal (`modalEl`, `id="mwt-touch-modal"`)**:
  - Same clean dark visual theme as `fps-control.mjs` (`#101924`, accent `#ff9d50`, `z-index: 2147482650`).
  - Controls inside modal:
    1. Master switch: **启用屏幕虚拟触控手柄** (`enabled`: defaults to `true` when `navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches`, else `false` on desktop PC; persisted once user toggles).
    2. **4 种操控模式单选卡片**:
       - `1. 经典固定左右摇杆` (`dual-fixed`)
       - `2. 左半屏浮动摇杆 + 右固定摇杆` (`left-float`)
       - `3. 左固定摇杆 + 右半屏浮动摇杆` (`right-float`)
       - `4. 左摇杆 + 全屏直触瞄准射击` (`full-aim`)
    3. Toggles:
       - `左摇杆下拉自动触发 S 键（进传送门/补给站）` (default `true`)
       - `显示独立「互动 S」按键` (default `true`)
       - `允许电脑鼠标在画面空白处模拟全屏直触射击` (`mouseSimulateTouch`, default `false` — note: dragging virtual sticks/buttons with mouse ALWAYS works regardless!)
    4. Sliders:
       - **按键缩放大小** (`scale`: `0.70` ~ `1.40`, step `0.05`, default `1.00`)
       - **按键不透明度** (`opacity`: `0.25` ~ `0.95`, step `0.05`, default `0.68`)
    5. Buttons:
       - `自定义拖拽按键位置` (enters `editMode`)
       - `恢复全部默认设置`
- **Public API & `window.__mwtTouch` diagnostic handle**:
  - `mountTouchControls({ button, stageEl, getPlayer, statusEl, state })` returns controller `{ modalEl, open, close, getConfig, setConfig, setMode, setEnabled, enterEditMode, exitEditMode, resetLayout, releaseAll, getDebugState }` and assigns `window.__mwtTouch = controller`.
  - `getDebugState()` returns `{ enabled, visible, collapsed, editMode, mode, activeKeys: Array.from(...), aiming: Boolean, scale, opacity, downTriggerS, showInteractBtn, positions }` (used by automated Playwright smoke tests!).

---

## Task 3: Wire into `build.mjs`, `index.html`, and `single-template.html`
1. **`swf2es-web/scripts/build.mjs`**:
   - Add `'touch-controls.mjs'` to the `files` array in `buildSaveRuntimeBundle()` (right after `'fps-control.mjs'`).
   - Export `mountTouchControls` on `window.MwtSave`.
2. **`swf2es-web/src/index.html` & `swf2es-web/src/single-template.html`** (keep BOTH templates consistent!):
   - Update `<meta name="viewport" ...>` to:
     `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">`
   - Styling improvements for mobile & fullscreen:
     - `html, body { overscroll-behavior: none; }`
     - `#stage { position: relative; display: block; width: 100%; aspect-ratio: 12 / 7; background: #000; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }`
     - Mobile landscape compact media query (`@media (max-height: 540px) and (orientation: landscape)`): reduce `body` / `main` padding, hide or compact `header` (`padding: 2px 0; font-size: 12px;`), compact `footer` buttons (`padding: 4px 10px; font-size: 12px;`), and widen `main` to `min(100vw, calc((100dvh - 44px) * 12 / 7))` so the 12:7 stage fills almost the entire phone screen!
     - Fullscreen support: change `$('fullscreen')` click handler to toggle fullscreen on `document.documentElement` (if `document.fullscreenElement`, call `document.exitFullscreen?.()`; else `(document.documentElement.requestFullscreen || stageEl.requestFullscreen)?.call(...)`), and add `:fullscreen` CSS so in fullscreen `main` centers `#stage` at `width: min(100vw, calc(100dvh * 12 / 7))` with `header`/`footer` hidden or overlaid cleanly while `#stage` (containing `<swf2es-player>` + touch HUD!) and modals remain 100% visible and interactive!
   - Add button in `.actions` right before `#fullscreen`:
     `<button type="button" data-milestone="M7" title="触屏虚拟摇杆、4种操控模式与按键位置自定义">触控</button>`
   - Mount `touchControls = window.MwtSave.mountTouchControls({ button: document.querySelector('button[data-milestone="M7"]'), stageEl, getPlayer: () => playerInstance, statusEl, state });`
   - Include `(touchControls?.modalEl && !touchControls.modalEl.hidden)` in `stabilityGuard`'s `isModalOpen` callback, and call `touchControls?.close()` in `tabLock`'s `onLostLock`.
   - Note: In `mountAndLoadPlayer()`, `destroyPlayerInstance()` currently runs `stageEl.innerHTML = '';`! **CRITICAL**: Do NOT let `destroyPlayerInstance()` wipe out the touch controls overlay inside `stageEl`! Either remove only `playerInstance` (not `stageEl.innerHTML = ''`, or re-attach / keep touch overlay in its own child container or preserve `[data-mwt-touch-root]`) so resetting to title screen (after modifier/save import) keeps the touch controls overlay intact!

## Done Criteria
- Clean, well-structured, zero-dependency code across all 5 files.
- `destroyPlayerInstance()` preserves the touch HUD overlay across title-screen reloads.
- Report modified/created files and summary of implementation details.
