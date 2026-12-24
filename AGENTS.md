# AGENTS.md — `main` 现行主线（`swf2es` 路线）协作与代理工作规则

> 本文件是 `main` 现行主线（`swf2es` 下一代高帧率 Web 与安卓离线路线，4.0.1 起由 `feat/swf2es-web` 正式转正）的协作宪法：动手前先读这里。
> 路线开发大纲、任务打卡清单与更新标签（Tag）账本见 [`更新总结/swf2es高帧率专项/开发大纲与任务清单.md`](更新总结/swf2es高帧率专项/开发大纲与任务清单.md)。
> 原版 3.x FlashPlayer + Go 服务端桌面线完整归档在历史支线 `archive/flash-go-v3`，现行主线已移除旧 Flash/Go 封装外壳。
> 约定：使用中文交流与注释；执行前先确认方案与许可，不确定就先问，不要猜。
> 界面术语统一：**主题界面**＝未进入存档前的开屏界面（新的开始 / 读取存档）；**大厅界面**＝进入存档后的整合主界面（含仓库 / 武器库 / 关卡选择等，无“主城”概念）。

## 1. 本分支定位与路线

- **长期技术路线**：Flash 离线版 → **`swf2es` 高帧率 Web 方案（兼顾电脑端与未来手机端）** → 远期 Godot。
- **已放弃 / 雪藏路线**：Adobe AIR 原生编译链（`port/dev-chain-v2`）已雪藏；Ruffle 路线已正式放弃。
- **双层构建结构**：
  1. **游戏 SWF 逻辑层（仍保留 FFDec 最小补丁链）**：改游戏逻辑/数值在 `decompiled/` 与 `config/build/` 进行，经 `scripts\build_swf.bat` + `tools\packaging\ffdec\` 生成 `build\game.swf`；分包素材源在 `swf/`。
  2. **Web 引擎与封装层（`swf2es-web/`）**：使用 Windows 原生绿色工具区 `D:\superalloy\web-tools\`（Node v24 / Python 3.12 / pnpm 10.21 / Bun 1.5 / Zig 0.17 / `swf2es`；**不使用 WSL**），将 `build\game.swf` 与 `swf/` 封装为单文件 HTML 或多文件目录版，并承载存档管理、官方网页修改器与高刷补帧。

## 2. 目录结构（瘦身后现行结构）

```text
AGENTS.md          本文件：协作红线（AI 必读）
README.md          本分支说明与快速入口
swf2es-web/        swf2es Web 高帧率路线工程目录（封装脚本、页面壳、存档与修改器、补帧改造）
decompiled/        ActionScript 源码与嵌入 XML 配置（游戏逻辑 SSOT）
swf/               SWF 资源 SSOT（含 baselines/ 不可变基线）
config/            构建输入：补丁清单、资源哈希清单、配置
assets/            UI 素材
scripts/           SWF 构建与资源校验脚本（build_swf.bat、prepare_build_runtime.*、manifest 校验等）
tools/             FFDec CLI（tools/packaging/ffdec/）与弹速维护脚本
runtime/           仅保留游戏内公告正文（游戏更新公告.txt、感谢公告.txt）
build/             本地构建输出目录（git 忽略，本地重建）
modifier.html      原版端游修改器源码（留作 M3 网页专属修改器词条与数据结构参考）
docs/              工程文档与避坑复盘（见 docs/README.md）
更新总结/           任务总结与本分支专属大纲（swf2es高帧率专项/开发大纲与任务清单.md）
```

## 3. 红线（按优先级）

1. **大文件严禁入库（GitHub 100 MB 红线）**：`swf2es-web/` 产出的单文件 HTML（约 140 MB）、构建缓存、`build/`、`node_modules/` 一律由 `.gitignore` 忽略，禁止提交进 Git；正式成品走 GitHub Release 附件或本地封装目录。
2. **工具统一使用 Windows 原生 `D:\superalloy\web-tools\`**：不跑 WSL，不污染系统全局环境；自检脚本见 `D:\superalloy\web-tools\check-tools.ps1`。
3. **SWF 逻辑改动仍须遵守最小补丁链纪律**：改 `decompiled/` 必须同步登记 `config\build\swf-script-patches.txt`，走 `scripts\build_swf.bat` 生成 `build\game.swf`，禁止从外部发行包直接拷贝覆盖 `game.swf`。
4. **修改武器弹速字段前必读** [`docs/guides/AI武器弹速维护提示.md`](docs/guides/AI武器弹速维护提示.md)：改后同步 `docs/baselines/` 并核对导出数据。
5. **FFDec 重编译控制流回归红线**：复杂控制流先读 [`docs/postmortems/FFDEC_CONTROL_FLOW_REGRESSION.md`](docs/postmortems/FFDEC_CONTROL_FLOW_REGRESSION.md)，高风险类遵守 P-code 审批。
6. **改 UI / 启动期初始化排查红线**：出现加载异常或卡界面先参考 [`docs/【重要必读】修改UI后卡在旧加载界面.md`](docs/【重要必读】修改UI后卡在旧加载界面.md)。
7. **感谢公告禁令**：`runtime\感谢公告.txt` 中的致谢名单**只许追加、严禁删减或替换**。
8. **里程碑打卡与更新标签（Tag）同步**：每完成大纲中的一个阶段（`M0` ~ `M8`），必须同步更新 [`更新总结/swf2es高帧率专项/开发大纲与任务清单.md`](更新总结/swf2es高帧率专项/开发大纲与任务清单.md) 打对勾，并挂载对应里程碑标签 `swf2es-m<编号>`。
9. **日志与 AI 留痕不入库**：`logs/`、`build/`、`.zcode/`、`.codex/`、`.claude/`、`.agents/cache/` 一律不提交。
10. **存档槽位映射与等级存储兼容红线（`game_save.bin` 原版历史约定，禁止擅改底层）**：
    - 依据原版 `decompiled/gamefile/scripts/UI/server/ServerUI.as`（`getid` / `getindex`），游戏内 **01 ~ 08 号显示槽位** 与 `game_save.bin` 底层 `localSlots[0..7]` 的固定对应关系为：**01↔`2`、02↔`0`、03↔`1`、04↔`3`、05↔`4`、06↔`5`、07↔`6`、08↔`7`**；
    - 存档内 `data.level` 与标题后缀从 `0` 起算，游戏界面统一按 **`level + 1`** 显示（例如 150 级底层存 `149`）；
    - 为保证与全量历史端游 `game_save.bin`、存档转换器及跨端存档 **100% 字节互通**，**严禁修改游戏底层存储顺序**；网页端所有涉及槽位/等级展示与编辑的功能（M2 存档管理、M3 网页修改器等）一律统一复用 `swf2es-web/src/save-codec.mjs` 中的 `rawIndexToDisplaySlot` / `displaySlotToRawIndex` 换算函数，仅在远期彻底脱离 Flash 存档格式重制时再考虑重排。
11. **长期设定备忘（作者自研机制、上古废弃字段 & 修改器数值硬封顶）**：
    - **紫色芯片机制由作者本人重新设计（非 4399 游戏原版机制）**：包括 7 个固定战斗词条槽位、按芯片等级自动计算的成长共鸣（`10～50` 级）以及不可替换/删除词条槽位的规则；后续任何开发、优化或重构都须视为作者核心设定加以保留，切勿误当原版旧逻辑删改。
    - **「装备等级」为已废弃的上古穿戴门槛概念（代码未删但已强制为 1 级）**：`CarItemsData.getNowInstallLevel()` / 提示里的「装备等级」原本用于限制“人物等级大于装备等级才能穿戴”，现已废弃且游戏内部装备等级统一为 1 级；**战车的词条等级（`affixLevel`）必须与「战车等级（`levelOverride`）」直接绑定**，修改器中不再拆出独立的“装备等级”概念，避免误导。
    - **修改器硬封顶防坏档红线**：人物显示等级封顶 **`1～150` 级**（底层 `data.level` 为 `0～149`，防止玩家手欠改成 300 级等超限值导致坏档）、芯片等级封顶 **`1～156` 级**（满级人物自然产出上限）、战车等级（同步词条等级）封顶 **`1～210` 级**。
12. **关卡双战役结构、共享解锁线与 VIP 随剧情节点备忘（避坑教训，勿做多余的分难度跳关条）**：
    - **双战役拆分与底层键偏移**：全剧情共 **171 关**，拆分为 `p1`（`自由之心`，70 关，索引 `0..69`，分数键 `p1_<难度 0..3>_<0..69>`）与 `p2`（`月球危机`，101 关，索引 `0..100`，分数键固定带 **`+100` 偏移** 为 `p2_<难度 0..3>_<100..200>`）。当 `p1.lockNum >= 67` 时自动解锁 `p2` 第 1 关。
    - **四难度共用一条解锁线**：游戏底层（`LevelChooseUI.as`）的 `普通(0) / 噩梦(1) / 地狱(2) / 炼狱(3)` **共用同一套 `p1.lockNum` / `p2.lockNum`**，并不存在分难度独立锁关——普通难度解锁到哪一关，更高难度就会同步解锁到哪一关，仅各难度通关星级分别记在 `scoreObj` 里。因此修改器只需提供一个「按最低难度（普通）精准跳关」的下拉框（向下回调时会同步裁剪四难度后续记录）以及一个「所有关卡通关」全满星开关，**不再额外维护冗余的分难度下拉条**。
    - **序章独立锁定规则**：`LevelChooseUI.fleshLock()` 在 `p1.lockNum > 1` 时会自动锁定序章（`p1` 索引 0），除非勾选独立开关 `modUnlockPrologue`（或已开启 `modUnlockAll` / `modAllLevelsPassed`）。
    - **VIP 随剧情解锁节点（`EventGroup.unlockVipByStory()`）**：按 `p1` 普通难度进度触发，索引 `13`（第二章 7-全军覆没）→ 青铜（`vipCard_11`）、`30`（第四章 9-决战月都）→ 白银（`vipCard_12`）、`37`（第五章 7-浴血奋战）→ 黄金（`vipCard_13`）、`52`（第七章 10-重归暗影）→ 钻石（`vipCard_14`）。修改器 VIP 选项在最左侧提供「跟随关卡」（通过 `data.modVipFollowStory` 记忆，随跳关或「所有关卡通关」自动同步），右侧 5 项为手动固定 VIP。

13. **版本号规范（端游三段式 vs 手游四段式）**：
    - **端游版本号固定为 `X.X.X`（三位）**：数字越往后更新粒度越小（第一位大版本、第二位中版本、第三位小版本），端游严禁随意扩成四位。
    - **手游版本号为 `X.X.X.Y`（四位，必要时可扩展）**：前三位 `X.X.X` 严格紧跟端游版本号，第四位 `Y` 为**手游专属修订号**（用于修复端游没有、仅手游独有的兼容/触控/封装问题，如 `4.0.0.1`、`4.0.0.2`）。
    - **版本推进原则**：手游永远不会脱离端游独立进行大版本更新，始终是端游先进大/中/小版本更新后再移植到手游端；封装端游包、手游 APK、撰写更新公告及打正式版本 Tag 时必须严格遵守该编号规则。
    - **封装输出目录纪律**：封装输出目录须严格遵守 `<X>.0系列\<X>.<中版本>\<X>.<中版本>.<小版本>\` 层级纪律；完整流程、工具路径与红线见 [`docs/封装纪律规范.md`](docs/封装纪律规范.md)。

## 4. 行为准则（Code of Conduct for AI）

1. **先想清楚再动手（Think Before Coding）**：不猜、不藏假设；涉及架构、存档、删改范围先和用户确认。
2. **简洁优先（Simplicity First）**：用最少、最清晰的代码解决问题，不做没有需求的过度抽象或花哨实验（防“AI 精神病”）。
3. **精准手术（Surgical Changes）**：只动任务必须改的文件，不顺手重写无关代码。
4. **目标驱动验证（Goal-Driven Execution）**：每步改动都要有可验证的验收标准（构建成功、哈希/校验通过、浏览器实测通过），未实测不宣称完成。
