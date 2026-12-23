# `swf2es-web` · 超合金战记 III 下一代高帧率 Web 路线工作区

> 建立日期：2026-12-23
> 所属分支：`feat/swf2es-web`（自端游 `main` `68398ff` 拉出；当前作为主力开发分支，开发成熟并验证可行后转正为主分支）
> 专属工作区：`D:\superalloy\GitHub\正在开发\metalwartale3-swf2es\`
> 上游原始参照：`D:\superalloy\凉粉开发\`（只读留底，不修改原件）
> 工具区依赖：`D:\superalloy\web-tools\`（Windows 原生绿色工具区，**不跑 WSL**）

---

## 一、长期技术路线（2026-12-23 正式定调）

- **旧路线（已变更）**：Flash 离线版 → Adobe AIR → 远期 Godot
- **现行路线**：Flash 离线版 → **`swf2es` 高帧率 Web 方案（兼顾电脑端与未来手机端）** → 远期 Godot
- **已放弃 / 雪藏的路线**：
  - **Adobe AIR 原生编译链**（`port/dev-chain-v2`）：真机实测性能与帧数稳定性不达标，已结项雪藏（标签 `archive/air-native-chain-20261223`）。
  - **Ruffle 补帧路线**：开发与维护成本过高、JSPI/WebGPU 复杂度大，按技术顾问凉粉建议正式放弃，不再继续投入。
- **全面转向 `swf2es` 的理由**：逻辑与绘制开销极低（30Hz 实测逻辑约 1.6 ms、绘制约 0.6 ms）、帧数天然稳定、纯 WebGL 2 + JS 生态，Windows 原生即可开发，且天生兼容未来手机端（安卓 WebView/容器拆包加载 + 触屏摇杆）。

---

## 二、开发纪律与大文件红线

1. **绝不提交超过 100 MB 的打包成品 HTML / 压缩包**：单文件成品 HTML（约 140 MB）与构建缓存已列入 `.gitignore`，只提交源码、脚本、配置与文档；成品包发布走 GitHub Release 附件或本地 `临时封装目录\`。
2. **工具统一取自 `D:\superalloy\web-tools\`**（Windows 原生，不使用 WSL）：
   - 激活环境：`. D:\superalloy\web-tools\env.ps1`
   - 自检环境：`powershell -ExecutionPolicy Bypass -File D:\superalloy\web-tools\check-tools.ps1`
   - 配套版本：Node `v24.22.0`、Python `3.12.8`、pnpm `10.21.0`、Bun `1.5.0`、Zig `0.17.0`、`swf2es v0.1.66`、开源源码 `swf2es-src\`。
3. **务实原则**：不堆砌花哨但无法验证的复杂实验，每一项改动均以实机手感、存档可靠性与可复现数据为准。

---

## 三、M1 构建、调试与自动验收用法（Windows 原生）

所有脚本均在 `D:\superalloy\GitHub\正在开发\metalwartale3-swf2es` 根目录执行，只用本机 Node 与 `D:\superalloy\web-tools\`，无需 WSL：

1. **一键双模式构建（生成多文件目录 + 单文件离线 HTML）**：
   ```powershell
   node swf2es-web/scripts/build.mjs
   ```
   - 常用选项：`--rebuild-swf`（强制重编 `build/game.swf` 与校验 177 份运行资源）、`--only=multi`（只生成多文件目录）、`--only=single`（只生成单文件 HTML）。
   - 生成产物（全部已由 `.gitignore` 忽略，不会误传 GitHub）：
     - 多文件目录：`swf2es-web/dist/web/`（本地 HTTP 调试、未来手机端拆包蓝本）
     - 单文件离线版：`swf2es-web/dist/MWT3-swf2es-single.html`（直接双击浏览器离线打开）及 `.sha256.txt`
     - 构建清单：`swf2es-web/dist/build-manifest.json`

2. **本地 HTTP 调试多文件目录版**：
   ```powershell
   node swf2es-web/scripts/serve.mjs
   ```
   启动后浏览器打开 `http://127.0.0.1:8787/`（可用 `--port=xxxx` 指定端口）。

3. **双模式真实浏览器自动冒烟验收**：
   ```powershell
   node swf2es-web/scripts/smoke-test.mjs
   ```
   自动调用本机 Edge / Chrome 依次验证「多文件 HTTP 模式」与「单文件 `file://` 模式」，输出 `dist/smoke-report.json` 与首屏截图 `dist/smoke-multi.png`、`dist/smoke-single.png`。

4. **单独校验 `swf2es` 补丁锚点**：
   ```powershell
   node swf2es-web/scripts/patch-swf2es.mjs
   ```

---

## 四、核心待办清单（按用户优先级排列，开工前逐项确认）

| 优先级 | 事项 | 说明与目标 |
|---|---|---|
| **P0（重中之重）** | **官方存档导出 / 导入 / 自动多重备份** | 打通 `api/game-save`，与现有端游 `game_save.bin` 100% 字节互通；支持一键导出、安全校验后导入、导入前自动建恢复点、自动滚动历史备份，彻底杜绝丢档 |
| **P1** | **网页版专属官方修改器** | 适配 `swf2es` 版浏览器存档与 `game_save.bin`，免本地 Go 后台即可安全修改，修改前强制自动备份 |
| **P1** | **高帧率补帧与稳帧（突破 30Hz → 匹配屏幕刷新率）** | 基于 `swf2es` 稳定的 30Hz 逻辑基座，在渲染层设计干净的场景级插值（高刷 60/120/144/240Hz），同时保持切后台 / 截屏零卡死、修补已知 HUD 数字裁切问题 |
| **P2（待核实线索）** | **高刷性能尖峰排查（粉丝群线索）** | 核实群友反馈的渲染尖峰线索：机甲变身与紫色激光（`HeroFlyImage` 机械臂 + 炮口 + 整条激光整图旋转）、空格闪电（`heroFly:lighting` 跨多张大图集）、大型爆炸、高级武器持续激光、Boss 全屏技能、巨型敌人连续动画、大范围半透明特效 |
| **远期预留** | **手机端适配边界** | 设计资源加载层时保留“多文件按需加载”能力（避免手机端直接载入 140 MB 单 HTML 爆内存），并预留外层触屏虚拟摇杆与 `game_save.bin` 跨端互通 |
