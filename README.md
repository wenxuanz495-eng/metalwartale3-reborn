# 超合金战记 · `swf2es` 高帧率 Web 开发分支（`feat/swf2es-web`）

> 本分支自端游 `main`（`68398ff`）拉出，用于构建《超合金战记》下一代 **`swf2es`（WebGL 2 + JS）高帧率 Web 版本**（取代已雪藏的 Adobe AIR 路线与已放弃的 Ruffle 路线，兼顾未来手机端，远期衔接 Godot）。
> **当前定位**：独立主力开发分支，完成全部里程碑验证可行后转正为主分支；原版 FlashPlayer + Go 服务端桌面端完整保留在 `main` 分支。
> **任务进度、打卡清单与更新标签（Tag）账本**：请先看 [`更新总结/swf2es高帧率专项/开发大纲与任务清单.md`](更新总结/swf2es高帧率专项/开发大纲与任务清单.md)。

## 架构概览（新路线）

```text
游戏源码与素材（decompiled/ + swf/ + config/）
   │  scripts/build_swf.bat（FFDec 最小补丁构建）
   ▼
build/game.swf + swf/*.swf（游戏资源输入）
   │  swf2es-web/ 专属封装脚本（由 D:\superalloy\web-tools\ 驱动，Windows 原生、不跑 WSL）
   ▼
swf2es 网页版成品（单文件 HTML / 多文件目录双模式）
   ├── 浏览器 WebGL 2 + JS 原生高速运行（V8 JIT）
   ├── 官方存档管理（game_save.bin 导出/导入 + 自动多重备份）
   ├── 网页版专属官方修改器
   └── 高刷新率场景级补帧（60 / 120 / 144 / 240Hz）
```

> 注：本分支已移除旧 FlashPlayer 运行时、Go 服务端/启动器、旧 7z 发布脚本与 `发布装包规范.txt`；现已在 `swf2es-web/` 落地双模式封装脚本、官方存档管理、内嵌官方修改器、稳定性护栏、高帧率连续补帧与手机端 4 模式触控手柄（已完成 `M0`～`M7`，详见开发大纲与任务清单）。手机真机试玩可双击根目录 [`启动手机局域网试玩.bat`](启动手机局域网试玩.bat) 一键启动局域网服务。

## 目录导航

| 目录 / 文件 | 说明 |
|---|---|
| [`swf2es-web/`](swf2es-web/) | `swf2es` 高帧率 Web 路线工程目录（封装脚本、页面壳、存档/修改器、补帧改造） |
| [`更新总结/`](更新总结/) | 历代版本与武器档案；本分支专属大纲在 [`更新总结/swf2es高帧率专项/开发大纲与任务清单.md`](更新总结/swf2es高帧率专项/开发大纲与任务清单.md) |
| [`decompiled/`](decompiled/) | 游戏 ActionScript 源码与嵌入 XML 配置（游戏逻辑唯一真源） |
| [`swf/`](swf/) | 176 个分包 SWF 资源与不可变基线 `baselines/1.26.2.1-BAT.game.swf` |
| [`config/`](config/)、`assets/` | 脚本/二进制补丁清单、资源哈希清单与 UI 素材 |
| [`scripts/`](scripts/) | SWF 编译脚本（`build_swf.bat`）、资源准备与校验脚本、关卡查询脚本 |
| [`tools/`](tools/) | FFDec CLI（`tools/packaging/ffdec/`）与弹速维护脚本 |
| [`runtime/`](runtime/) | 游戏内公告正文源（`游戏更新公告.txt`、`感谢公告.txt`） |
| [`modifier.html`](modifier.html) | 原版修改器源码（留作 M3 网页专属修改器数据结构与词条参考） |
| [`docs/`](docs/) | 玩法规则、弹速提示、构建与避坑复盘（见 [`docs/README.md`](docs/README.md)） |
| [`AGENTS.md`](AGENTS.md) | 本分支 AI 与协作者红线（动手前必读） |

## 工具区准备（Windows 原生，不跑 WSL）

配套绿色工具统一位于工作区 `D:\superalloy\web-tools\`（`工具\web-tools` 联接指向此处）：

```powershell
# 激活当前终端窗口的工具路径
. D:\superalloy\web-tools\env.ps1

# 一键核验全套工具状态
powershell -ExecutionPolicy Bypass -File D:\superalloy\web-tools\check-tools.ps1
```

## 感谢公告

游戏主界面「游戏公告」面板展示的官方感谢公告（`runtime\感谢公告.txt`，随包发布）：

**本游戏特别感谢：金色未来酱、龙咲咲**

**本游戏开发，感谢@凉粉、@风水、@小熊、@愿原力与你同在、@光电游侠，以及所有在内测群提供帮助的玩家们。特别感谢@客观在2.5版本中的贡献。**

> ⛔ **禁令**：感谢公告中的致谢名单**只许追加、严禁删除或替换**。

## 版权声明

原游戏《超合金战记》版权归原权利方所有。本项目为非商业的学习与保存性质的离线化改造，不包含任何付费内容破解，仅限学习交流使用。
