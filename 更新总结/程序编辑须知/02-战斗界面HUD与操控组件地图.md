# 02 · 战斗界面 HUD 与操控组件地图

> 适用：改战斗 HUD、技能/武器格、Boss 血条、托管/菜单栏、战斗暂停或竞技场显示判断。先读本页，再按需回查 01（补丁登记/构建）或 03（网页壳/坐标换算）。

## 1. 舞台与核心层级

- 逻辑舞台分辨率：**`960 × 560`（12:7）**。
- 核心层级：
  - `GameSprite.UIL` → `gamingUIL` → `UIGroup.gamingUI`（`UI/gaming/GamingUI.as`）；普通关卡挂 `_mc`，竞技场挂 `_mc2:ArenaGamingUI`。
  - `GameSprite.goHomeL` → `UIGroup.leftUI`（`UI/gaming/LeftMenuUI.as`）。

## 2. HUD 全部关键元素精确索引

| 区域 | 控件 / 成员 | 所在位置 | 说明 |
| --- | --- | --- | --- |
| 左上状态栏 | `head_btn`、`life_bar`、`energy_bar`、`exp_bar`、`lv_txt`、`playerName_txt`、`expTime_txt` | `GamingUI._mc` | 另有 `_mc` 时间轴匿名蓝色底图 |
| 右上信息栏 | `time_txt`、`gcoin_txt` | `GamingUI._mc` | 含匿名蓝底图；竞技场时间文本为 `ArenaGamingUI.time_txt` |
| 右上托管栏（跨双层） | 「开启 VIP 托管」`heroai_btn`、动态创建的「连续托管」`vipAutoToggle`（`initVipAutoToggle`） | `LeftMenuUI.as`（`goHomeL` 层） | **不在 `_mc` 内**，刷新/打包时别找错层 |
| 左下菜单栏 | `volume_btn`、`menu_btn`、`toBag_btn`、`shop_btn` | `LeftMenuUI.as` | 全在 `goHomeL` 层 |
| Boss 血条 | `GamingUI.boss_bar`（`LifeBar2`） | `GamingUI.as:64,115-119,350-353,426-482` | 单实例复用，不重建 |
| 底部 5 个技能格 | `GamingUI.skillBox`（`SkillIconBox.as`） | `GamingUI.as`（初始化 `(227, 470)`） | 进场 Tween 到 `y=486`，隐藏 `y=580`；内部 `arr[0..4]` 为独立 `SkillIcon`（`x = n * 67`），各自封装图标、键位文本 `keyTxt`、扇形冷却 `sector`、进度条 `timeBar`、次数 `numTxt` |
| 底部 8 个武器格 | `GamingUI.arms1..arms8`（`arms_icon`，`GamingArmsIcon.as`） | `GamingUI.as` | 记录默认 `arms_y = arms1.y`；各自封装图标 `icon`/`icon_mc`、弹药条 `energy_bar`、锁 `lock_mc`、键位文本 `numTxt`（初始化 1..8 后由 `fleshKeyLabels` 改写为键名）、类型标 `type_mc`、选中光效 `light` |

## 3. 战斗暂停机制

- `EventGroup.as:755-775` 的 `pauseGame()` / `resumeGame()`，受 `Game.gamingTimerB` 控制。
- 联动暂停：`BG.pauseAllBody()`、`EG.pauseAllEffect()`、`dieDelay.pause()`。

## 4. 竞技场隔离判断

- `ArenaGamingUI` **不继承** `GamingUI`，而是 `GamingUI._mc2`。
- 普通关卡安全判断：`gamingUI.visible && gamingUI._mc.visible && (gamingUI._mc2 == null || !gamingUI._mc2.visible)`。

## 5. 必避的 4 个刷新覆盖暗坑

1. **武器切枪重置透明度**：`GamingArmsIcon.show()`（L172-177）强制 `alpha=1`；`showAlpha()`（L179-184）强制 `alpha=0.7`；`showArmsBar()`（`GamingUI.as:401-413`）强制 Tween 回 `arms_y`。自定义透明度/坐标需避开这些调用或在其后覆盖。
2. **Boss 血条进出重置坐标**：`showBossBar()`（L426-438）强制 `y=-53.5` Tween 到 `23.5`；`hideBossBar()`（L440-450）拉回 `-53.5` 且**未**把 `visible` 设回 `false`。
3. **技能栏进场覆盖父坐标**：`hideSkillIcon()` / `showSkillIcon()`（L388-399）直接改 `skillBox.y`（580 ↔ 486）。
4. **`_mc` 匿名底图打包避坑**：必须显式排除 `pointer`（每帧跟鼠标改 x/y，`UIGroup.as:524-525`）、`boss_bar`、`task_mc`、`timeLimit_txt`、`testTxt`、`arms1..8` 等动态/隐藏控件。

## 6. 已实现的战斗自定义 HUD 布局（23 项）

- 控制器直接内置于 `GamingUI.as`（无侵入基准点变换，不动 `_mc` 原布局）：`hudCaptureBaseline`（采集初始基准点）、`hudApplyAll`（应用 23 项自定义布局：左上状态栏、时间与 G 币 `topInfo`、VIP 托管按钮 `vipAuto`、连续托管开关 `vipAutoCont`、右侧统计三栏 `battleStats`（命中率/被击中/积分，自动与时间/G币按中点分离并带实时文本）、左下 4 个独立菜单按钮 `btn_volume/btn_menu/btn_bag/btn_shop`、Boss 血条、5 个独立技能格、8 个独立武器格）、`hudSetEditMode`（编辑模式）、`hudPostState`（上报战斗状态与默认外框）、`hudPoll`（实时同步布局，不带 `getTimer()` 防止缺失导入卡死，含防卡死看门狗）。
- 自定义透明度接口：`GamingArmsIcon.as` 的 `customAlpha` / `setCustomAlpha`；托管按钮引用：`LeftMenuUI.as` 的 `getVipAutoToggle()`。
- 刷新覆盖保护：Boss 血条支持编辑模式预览；`showBossBar` / `hideBossBar` / `showArmsBar` 增加防覆盖保护，避免切枪或进出战斗重置自定义坐标/透明度。
- 竞技场（`ArenaGamingUI`）不介入自定义布局。
