# Step M5: `swf2es` 连续高帧率补帧与多档帧率控制（60 / 120 / 144Hz / 自动 / 关闭 30Hz）

## 重要执行约束（请务必遵守）
- **不要调用 `pwsh` / `powershell` / `node` 等终端命令**（沙箱 ACL 可能限制终端导致超时）；你只需专注、精准地完成下方 6 个文件的编写与修改，保持语法完全正确、无遗漏导出，完成后直接汇报修改摘要。后续构建与 Playwright 冒烟测试由主协调器（Antigravity）统一执行。
- **严禁修改**：`decompiled/` 下任何 AS3 脚本、`Game.as`、`runtime/感谢公告.txt`、`D:\superalloy\凉粉开发\`、任何已有 M2/M3/M4 逻辑行为（除非下方明确要求接线）。

---

## 目标总览
将 `swf2es v0.1.66` 原本禁用且仅支持 0.5 中点（最高 60Hz、遇输入易断补帧）的渲染插值器，升级为**按真实帧间经过时间 `alpha ∈ [0, 1]` 连续插值**的高刷渲染管线：
1. 游戏底层逻辑严格锁定原版 **30Hz** 不变；
2. 连续插值引擎同步生效于**多文件目录版（`multi`）**与**单文件离线版（`single`）**；
3. 吸收实战防鬼畜护栏：位移阈值放宽至 `280px/逻辑帧`（`78400` 平方像素）、显式拦截水平/垂直镜像翻转（`det(prev) * det(curr) <= 0` 不插值）、新物体出生/切换父节点/非矩阵属性变化自动跳过插值；
4. 点亮右下角 `[data-milestone="M5"]` 按钮，提供 5 档切换（默认 **`60`** 起步：`60` / `120` / `144` / `auto`（暂封顶 `144`） / `off`（原版 `30Hz`）），持久化至 `localStorage`（键 `mwt3:fps-mode`），内置实时帧率与耗时统计及「导出帧时间日志 (.json)」按钮；
5. 顶部 `#stats` 实时显示渲染帧率、逻辑帧率、逻辑耗时、绘制耗时；
6. 在 `smoke-test.mjs` 中新增 `fpsM5` 双模式自动验收。

---

## 涉及文件清单（共 6 个文件）
1. 修改：`swf2es-web/scripts/patch-swf2es.mjs`
2. 修改：`swf2es-web/scripts/build.mjs`
3. 新建：`swf2es-web/src/fps-control.mjs`
4. 修改：`swf2es-web/src/index.html`
5. 修改：`swf2es-web/src/single-template.html`
6. 修改：`swf2es-web/scripts/smoke-test.mjs`

---

## 详细技术规格

### 1. `swf2es-web/scripts/patch-swf2es.mjs`

#### 1.1 在 `patchSwf2esRuntimeFixes(src)` 中新增 **锚点 M**（升级 `swf2es.js` 的 `step` 插值判定与 `drawMotion`）
先阅读 `swf2es-web/dist/web/es/swf2es.js` 或 `D:\superalloy\web-tools\swf2es-packages\node_modules\swf2es\dist\swf2es.js` 中 `this.player.quality!==this.quality&&this.requality();` 到 `drawMotion(...){...}` 的真实片段确认变量名。

当前 `swf2es v0.1.66` 原文结构如下（注意压缩后的单字母标识符用正则捕获组匹配，不要写死混淆变量名）：
- `step(A, t)` 中的插值开关段：
  ```js
  let s=!0===Et.interpolate&&t&&this.player.frameRate>0&&this.player.frameRate<=30&&!this.stage3D?.active&&"visible"===document.visibilityState;s!==!!this.smoothing&&(this.smoothing=s?{finishAt:1/0}:null,this.dirty=!0);let r=!1;this.stats.extraFrame=!1;let C=this.smoothing;if(t&&(this.player.changes!==this.drawn||this.dirty||C&&e+.5>=C.finishAt)){try{C?this.drawMotion(C,e,g,I):this.draw()}catch(A){this.report(A)}r=!0}
  ```
- `drawMotion(A, t, e, g)` 定义：
  ```js
  drawMotion(A,t,e,g){let i=1/0!==A.finishAt,I=500/this.player.frameRate,s=!this.dirty&&!i&&1===g&&e>0&&e<=I+.5&&this.busy<I&&this.player.frameElapsed<I-.5;A.finishAt=1/0,this.draw(s?"midpoint":"sample")&&(A.finishAt=t+I-this.player.frameElapsed),this.stats.extraFrame=i&&0===g}
  ```

**锚点 M 改造要求（拆成 M1 `step` 调度 + M2 `drawMotion` 或合一匹配，未命中必须抛错）**：
1. **配置读取**：
   - 从 `globalThis.__mwtFpsConfig` 读取：`{ mode, enabled, targetFps, maxAutoFps }`；
   - 若 `globalThis.__mwtFpsConfig` 尚未初始化，回退到原逻辑 `!0 === Et.interpolate`；
   - 开启条件：`let s = Boolean(__cfg ? __cfg.enabled : !0 === Et.interpolate) && t && this.player.frameRate > 0 && this.player.frameRate <= 30 && !this.stage3D?.active && "visible" === document.visibilityState;`
2. **`this.smoothing` 状态对象**：
   - 当 `s !== !!this.smoothing` 时：`this.smoothing = s ? { finishAt: 1 / 0, lastDrawAt: -1e9, moved: !1 } : null, this.dirty = !0;`
3. **绘制触发条件（当 `t` 为 true，即前台 RAF 回调）**：
   - 计算是否需要补帧绘制 `__needExtra`：
     - 仅当 `C && C.moved && 0 === I` 时考虑补帧；
     - 计算当前生效上限 `__cap = __cfg ? ("auto" === __cfg.mode ? Math.max(30, Number(__cfg.maxAutoFps) || 144) : Math.max(30, Number(__cfg.targetFps) || 60)) : 60;`
     - `__minGap = 1e3 / __cap;`
     - `__needExtra = (e - C.lastDrawAt) >= (__minGap - 1.2);`
   - 绘制条件：`if (t && (I > 0 || this.player.changes !== this.drawn || this.dirty || __needExtra))`
   - 执行绘制：`C ? this.drawMotion(C, e, g, I) : this.draw()`
4. **`drawMotion(A, t, e, g)` 新实现**（参数：`A=smoothing`, `t=now`, `e=delta`, `g=logicFramesRan`）：
   ```js
   drawMotion(A,t,e,g){
     let __fr=this.player.frameRate||30,
         __frameMs=1e3/__fr,
         __alpha=Math.max(0,Math.min(1,(this.player.frameElapsed||0)/__frameMs)),
         __moved=this.draw({alpha:__alpha,tick:g>0});
     A.lastDrawAt=t;
     A.moved=Boolean(__moved);
     A.finishAt=1/0;
     this.stats.extraFrame=(0===g);
   }
   ```
   - 同时保留 `Anchor K` 中的 `shown` 和 `Anchor L` 中的 `__mwtWake`，确保切换档位调用 `window.__mwtWakeHost?.()` 时 `this.dirty = true` 立刻生效。
5. 将 `anchorM` 纳入 `missing` 检查与返回的 `stats` 对象（`anchorM: true`）。

#### 1.2 新增导出函数 `export function patchSwf2esRenderChunk(src)`
用于修补包含 `class io` 场景矩阵插值器的渲染 chunk（如 `34580693c95ccfb3.js`）。
- **必须按内容特征识别**（不写死 chunk 文件名）：
  - 如果 `src` 不包含 `renderPositions(` 或不包含 `class ` 的 `changedBeyondMatrixAt` 插值器，返回 `{ matched: false, code: src, stats: null }`；
  - 如果包含（匹配成功），同时应用 **锚点 R1**（`renderPositions`）与 **锚点 R2**（`class io` 连续插值升级）；若只命中其一必须抛错！
- **锚点 R1（`renderPositions`）**：
  - 原文结构：
    `renderPositions(e,t){t?(this.positions||(this.spans.drop(),this.positions=new io(ik)),this.positions.begin("midpoint"===t)):this.positions=null,`
  - 替换为（动态捕获 `io`、`ik`、参数名）：
    `renderPositions(e,t){t?(this.positions||(this.spans.drop(),this.positions=new io(ik)),this.positions.begin("object"==typeof t?t:"midpoint"===t)):this.positions=null,`
- **锚点 R2（`class io` 连续插值升级）**：
  - 原文结构（动态捕获 `ia` 校验函数名、`eJ.G2` 属性表达式、`tG.Ew` 与 `tG.xW` 帮助函数名、类名 `io`）：
    ```js
    class io{allowed;samples=new WeakMap;ancestors=[];frame=0;halfway=!1;moved=!1;masks=0;constructor(e){this.allowed=e}begin(e){...}sample(e,t,s,i,r){...}maskPlace(e){...}}
    ```
  - 升级后的行为要点：
    1. 实例字段新增 `logicEpoch = 0; alpha = 1; tick = !1;`。
    2. `begin(arg)`：
       - 若 `arg && "object" == typeof arg`：
         - `this.tick = Boolean(arg.tick);`
         - `if (this.tick) this.logicEpoch++;`
         - `this.alpha = Math.max(0, Math.min(1, Number(arg.alpha) || 0));`
         - `this.halfway = this.alpha < .999;`
       - 否则（兼容旧布尔入参）：
         - `this.tick = !0; this.logicEpoch++;`
         - `this.alpha = arg ? .5 : 1;`
         - `this.halfway = Boolean(arg);`
       - `this.frame++; this.moved = !1; this.masks = 0;`
    3. `sample(e, t, s, i, r)`：
       - 读取 `n = e.parent?.serial`，`void 0 === n` 返回 `null`；
       - 读取 `l = e[matrixProp]`，`a = e.changedBeyondMatrixAt`，`o = this.samples.get(e)`；
       - 首次见到 `e`：存入 `{ parent: n, stamp: a, epoch: this.logicEpoch, prev: l, curr: l, canInterp: !1, sameLinear: !0, frame: this.frame, moving: !1, a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }` 并返回 `null`；
       - 若 `o.frame === this.frame` 返回 `o.moving ? o : null`；
       - 置 `o.frame = this.frame; o.moving = !1;`；
       - **当 `o.epoch !== this.logicEpoch`（进入新逻辑帧）时**：
         - `const contiguous = (o.epoch === this.logicEpoch - 1) && (o.parent === n) && (o.stamp === a);`
         - `const prev = o.curr;`
         - `o.prev = prev; o.curr = l; o.parent = n; o.stamp = a; o.epoch = this.logicEpoch; o.canInterp = !1; o.sameLinear = !0;`
         - 当 `contiguous && prev !== l && this.allowed(e)`：
           - 计算 `dx = l.tx - prev.tx`, `dy = l.ty - prev.ty`, `sameLinear = (0, ewHelper)(prev, l)`；
           - 若 `!(sameLinear && 0 === dx && 0 === dy)`：
             - 屏幕空间位移检查（**阈值 `280px` → `78400`**）：`const sx = t * dx + i * dy, sy = s * dx + r * dy;` 若 `sx * sx + sy * sy <= 78400`：
               - **镜像翻转检查**：`const detP = prev.a * prev.d - prev.b * prev.c, detC = l.a * l.d - l.b * l.c;` 仅当 `detP * detC > 0` 才继续；
               - 若 `sameLinear`：`o.canInterp = !0; o.sameLinear = !0;`
               - 否则：先校验 `ia(prev) && ia(l)`，并验证两列缩放比 `u = h / m ∈ [2/3, 1.5]` 且夹角余弦 `d >= Math.sqrt(3) / 2`（均通过则 `o.canInterp = !0; o.sameLinear = !1;`）。
       - **每帧插值输出（含逻辑帧与所有中间帧）**：
         - 若 `!o.canInterp || o.parent !== n || o.stamp !== a` 返回 `null`；
         - 标记 `this.moved = !0;`（重要：即使 `alpha >= 0.999` 也要标记 `moved = true`，让 `renderPositions` 置 `this.drawnRoot = null`，确保下一个中间帧继续重绘！）；
         - 若 `this.alpha >= .999` 返回 `null`（直接使用 `curr` 矩阵，零误差）；
         - 否则按 `al = this.alpha` 从 `p = o.prev` 到 `c = o.curr` 连续插值：
           - `o.tx = p.tx + (c.tx - p.tx) * al;`
           - `o.ty = p.ty + (c.ty - p.ty) * al;`
           - 若 `o.sameLinear`：`o.a = c.a; o.b = c.b; o.c = c.c; o.d = c.d;`
           - 否则对列 0 `(a,b)` 与列 1 `(c,d)` 分别做极坐标连续插值：
             - `m0 = Math.hypot(x0, y0)`, `m1 = Math.hypot(x1, y1)`, `m = m0 + (m1 - m0) * al`;
             - `a0 = Math.atan2(y0, x0)`, `a1 = Math.atan2(y1, x1)`;
             - `da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;`
             - `ang = a0 + da * al;`
             - 列 0 写 `o.a = Math.cos(ang) * m, o.b = Math.sin(ang) * m`，列 1 写 `o.c = Math.cos(ang) * m, o.d = Math.sin(ang) * m`。
         - `o.moving = !0; return o;`
    4. `maskPlace(e)`：保持原逻辑，仅将 `!this.halfway` 维持为 `!this.halfway`（因为 `this.halfway` 已经代表 `this.alpha < 0.999`）。
- 在文件底部 `isMain` 自测块中，也遍历 `chunks/*.js` 调用 `patchSwf2esRenderChunk` 验证恰好命中 1 个渲染 chunk。

---

### 2. `swf2es-web/scripts/build.mjs`
1. 从 `./patch-swf2es.mjs` 额外导入 `patchSwf2esRenderChunk`。
2. 在 `buildSaveRuntimeBundle()` 中：
   - 将 `'fps-control.mjs'` 加入 `files` 数组（放在 `'stability-guard.mjs'` 之后）；
   - 在 `window.MwtSave` 导出对象中增加 `mountFpsControl`；
   - 更新顶部注释（加入 M5 补帧控制说明）。
3. 在引擎文件处理循环 `for (const [rel, src] of engineFiles)` 中：
   - 当 `rel.startsWith('es/chunks/') && rel.endsWith('.js')` 时，调用 `patchSwf2esRenderChunk(raw.toString('utf8'))`；
   - 若 `patched.matched`，在 **multi** 和 **single** 两种模式下都写入修补后的字节，并计数 `renderChunkPatchedCount++`；
   - 循环结束后校验 `if (renderChunkPatchedCount !== 1) throw new Error(...)`，防止静默漏打渲染 chunk 补丁！
   - 把 `renderChunkPatch` 结果写入 `build-manifest.json`（或在 `patchStats` 里记录 `renderChunkPatched: true`）。

---

### 3. 新建 `swf2es-web/src/fps-control.mjs`
零依赖，采用与 `stability-guard.mjs` 一致的顶层命名风格（内部辅助函数/常量以 `MWT_FPS_` / `mwtFps` 为前缀，防止拼进 `mwt-save.js` IIFE 时命名冲突），末尾 `export { mountFpsControl };`。

#### 3.1 档位与配置常量
- `localStorage` 存储键：`mwt3:fps-mode`
- 合法档位（按顺序展示在弹窗中）：
  1. `60`：**`60Hz 温和（默认起步）`** — `enabled: true, targetFps: 60` — 副标题：“每逻辑帧补 1 帧，省电稳妥，推荐作为起步基线”
  2. `120`：**`120Hz 流畅`** — `enabled: true, targetFps: 120` — 副标题：“连续补帧至 120Hz，适合 120/144Hz 显示器”
  3. `144`：**`144Hz 高刷`** — `enabled: true, targetFps: 144` — 副标题：“连续补帧至 144Hz，拉满主流电竞高刷屏”
  4. `auto`：**`自动（匹配显示器）`** — `enabled: true, targetFps: 144, maxAutoFps: 144` — 副标题：“自动跟随当前屏幕刷新率（当前阶段封顶 144Hz）”
  5. `off`：**`关闭（原版 30Hz）`** — `enabled: false, targetFps: 30` — 副标题：“关闭补帧，完全按原版 30Hz 输出，挂机最省电”
- **默认档位**：`'60'`（当 `localStorage` 无记录或记录非法时使用 `'60'`）。
- 按钮显示文字：
  - `'60'` → `补帧 60Hz`
  - `'120'` → `补帧 120Hz`
  - `'144'` → `补帧 144Hz`
  - `'auto'` → `补帧 自动`
  - `'off'` → `补帧 关`
- **同步写入全局引擎配置**：
  每次初始化与切换档位时，立即更新 `window.__mwtFpsConfig = { mode, enabled, targetFps, maxAutoFps: 144 }`，并调用 `window.__mwtWakeHost?.()` 让引擎立即重绘生效。

#### 3.2 实时帧率统计与帧时间诊断日志（供顶部 `#stats` 与 M6 尖峰排查）
- 维护一个滚动环形缓存（最多保留 `3600` 条帧记录），每条记录：
  `{ t: Math.round(now), logicFrames, drew: Boolean(snapshot.drew), extraFrame: Boolean(snapshot.extraFrame), playMs: Number(snapshot.play) || 0, drawMs: Number(snapshot.draw) || 0, mode }`
- 维护近 1 秒滑动窗口（按时间戳 `now - entry.t <= 1000`）：
  - `renderFps`：近 1 秒内 `drew === true` 的渲染次数（四舍五入整数）
  - `logicFps`：近 1 秒内 `logicFrames` 之和（四舍五入整数，正常约 `30`）
  - `avgPlayMs` / `maxPlayMs`：近 1 秒逻辑耗时均值与峰值
  - `avgDrawMs` / `maxDrawMs`：近 1 秒绘制耗时均值与峰值
- 导出函数 `exportFrameLog()`：
  - 生成 JSON 对象 `{ exportedAt, mode, config, summary: getStats(), count: log.length, samples: log }`；
  - 触发浏览器下载 `mwt3-frame-times-<时间戳>.json`，并返回该对象（方便自动测试检查）。
- `onFrameSnapshot(snapshot)`：
  - 更新 `state`（`window.__mwtState`）：`renderFps`、`logicFps`、`fpsMode`、`interpEnabled`、`extraFrames`、`maxPlayMs`、`maxDrawMs`（同时保留并更新原有的 `frames`、`fps`、`playMs`、`drawMs`、`ready`！）；
  - 限流刷新 `#stats`（每 ~200ms 或前 5 帧立即刷，避免 144Hz 下每帧频繁改 DOM 文本引起抖动）：
    - 补帧开启时：`渲染 ${renderFps} fps · 逻辑 ${logicFps || state.fps} Hz · 逻辑 ${fmt(playMs)} ms · 绘制 ${fmt(drawMs)} ms`
    - 补帧关闭时：`30 Hz（原版）· 逻辑 ${fmt(playMs)} ms · 绘制 ${fmt(drawMs)} ms · 累计帧 ${state.frames}`
  - 若弹窗当前打开，每 ~300ms 同步刷新弹窗内的实时指标数字。

#### 3.3 弹窗 UI（深色风格，与 M2/M3 一致）
- 弹窗容器 `modalEl`（`id="mwt-fps-modal"`，`hidden` 控制显隐，Escape 与点击遮罩均可关闭，`z-index: 2147482600`）。
- 包含：
  - 标题栏：「高刷补帧与帧率控制（M5）」 + 关闭按钮
  - 5 个清晰可选的档位卡片按钮（带 `data-fps-mode="60|120|144|auto|off"` 与选中橙框 `#ff9d50`）
  - 温馨提示小字：「游戏物理、伤害与冷却始终严格锁死原版 30Hz 不变；实际渲染帧率不会超过显示器物理刷新率（240Hz 档位预留给后续高刷设备实测）。」
  - 实时指标小面板（渲染帧率 / 逻辑帧率 / 逻辑耗时均值&峰值 / 绘制耗时均值&峰值 / 已记录帧数）
  - 底部工具按钮：「导出帧时间日志 (.json)」、「重置统计」、「关闭」
- 必须确保 `button.disabled = false`、移除“待实现”提示文字。
- `mountFpsControl({ button, statsEl, statusEl, state })` 返回控制器并挂到 `window.__mwtFps`：
  `{ getMode, setMode, getStats, getFrameLog, clearFrameLog, exportFrameLog, onFrameSnapshot, open, close, modalEl }`。

---

### 4. `swf2es-web/src/index.html` 与 `swf2es-web/src/single-template.html`
两边保持 100% 一致接线：
1. 在 `window.__mwtState` 初始字段补充：`renderFps: 0, logicFps: 0, fpsMode: '60', interpEnabled: true, extraFrames: 0, maxPlayMs: 0, maxDrawMs: 0`。
2. 在 `<button type="button" data-milestone="M5" ...>` 上去掉 `disabled`，文案改为 `补帧 60Hz`，`title` 改为 `切换高刷补帧档位与查看帧率监测`。
3. 在 `mountAndLoadPlayer()` 之前挂载 `fpsControl = window.MwtSave.mountFpsControl({ button: document.querySelector('button[data-milestone="M5"]'), statsEl, statusEl, state });`（确保 `window.__mwtFpsConfig` 在 `player.load('game.swf')` 之前就位！）。
4. 在 `player.frameListener` 中调用 `fpsControl.onFrameSnapshot(snapshot)`（保留 `state.frames`、`state.ready`、`state.fps`、`state.playMs`、`state.drawMs` 的更新兼容性）。
5. 在 `stabilityGuard` 的 `isModalOpen` 中一并包含 `(fpsControl?.modalEl && !fpsControl.modalEl.hidden)`，在 `tabLock.onLostLock` 中一并调用 `fpsControl?.close()`。

---

### 5. `swf2es-web/scripts/smoke-test.mjs`
在不破坏现有 `saveM2`、`stabilityM4`、`modifierM3`、`consoleErrors` 检查的前提下，为 `multi` 和 `single` 两种模式新增 `runFpsM5Checks(page)` 验收并挂入 `checks.fpsM5` 与结果对象 `fpsM5`：
1. 验证 `window.__mwtFps` 与 `window.__mwtFpsConfig` 存在且 `button[data-milestone="M5"]` 可点击（非 disabled）；
2. 验证初始默认档位为 `'60'`、`window.__mwtFpsConfig.enabled === true`、`targetFps === 60`；
3. 点击 `补帧` 按钮，验证 `#mwt-fps-modal` 打开可见；
4. 依次点击弹窗内的 `144`、`auto`、`off`、`120` 档位按钮，验证 `window.__mwtFps.getMode()`、`window.__mwtFpsConfig.mode/enabled`、`localStorage.getItem('mwt3:fps-mode')` 与按钮文案全部同步正确；
5. 关闭弹窗后验证 `window.__mwtFps.getFrameLog().length > 0`，并且调用 `window.__mwtFps.setMode('60')` 恢复默认 `'60'`，再确认 `state.frames` 持续推进、零 `consoleErrors` 与零 `pageErrors`；
6. 验证 `checks.fpsM5 === true` 纳入最终 `ok` 判定。

---

## 完成标准
- 6 个文件全部写入/修改完毕，语法规范、零遗留占位符、零破坏现有 M2/M3/M4 测试点；
- 输出清晰简明的修改清单（无需执行命令行测试，由 Antigravity 统一验证）。
