# DeepSeek Step Spec · 官方修改器 4 步改造（开关覆盖 / 解锁序章 / 双战役拆准 / 四难度精准跳关）

## 任务目标
修复并升级 `metalwartale3-swf2es` 的网页版官方修改器「开关与剧情」模块，同时在游戏脚本中补齐独立「解锁序章」支持。

## 允许修改的文件清单（严格边界：仅允许改以下 5 个文件，不得改动其他任何文件）
1. `decompiled/gamefile/scripts/gameAll/data/GameData.as`
2. `decompiled/gamefile/scripts/UI/level/LevelChooseUI.as`
3. `swf2es-web/src/modifier-engine.mjs`
4. `swf2es-web/src/modifier-ui.mjs`
5. `swf2es-web/scripts/smoke-test.mjs`

**严禁执行 git commit / git tag / build_swf.bat / smoke-test.mjs 等构建或提交命令**（主控 Antigravity 将在代码审查后统一编译、打包并运行 Edge 自动验收）。

---

## 一、游戏脚本改动（支持独立「解锁序章」开关 `modUnlockPrologue`）

### 1. `decompiled/gamefile/scripts/gameAll/data/GameData.as`
- 在 `public var modUnlockAll:Boolean = false;` 附近新增字段：
  ```as3
  public var modUnlockPrologue:Boolean = false;
  ```
- 在 `inData_byObj` 中（紧跟 `this.modUnlockAll = ...;`）新增反序列化读取：
  ```as3
  this.modUnlockPrologue = obj.hasOwnProperty("modUnlockPrologue") ? Boolean(obj.modUnlockPrologue) : false;
  ```
- 不要改动该文件其他任何逻辑。

### 2. `decompiled/gamefile/scripts/UI/level/LevelChooseUI.as`
- 在 `fleshLock()` 中，保持 `if(this.GD.modUnlockAll || this.GD.modAllLevelsPassed)` 分支不变（其已传 `lockFirstB = false`，本身会解锁序章）；
- 将 `if(this.nData.levelPack == "p1")` 分支从：
  ```as3
  this.levelBox.setLock(p0.lockNum,p0.lockNum > 1);
  ```
  改为：
  ```as3
  this.levelBox.setLock(p0.lockNum,p0.lockNum > 1 && !this.GD.modUnlockPrologue);
  ```
- 这样：即使未勾选「关卡全解锁 / 所有关卡通关」，只要勾选 `modUnlockPrologue`，玩家也能在自由之心界面重新点击并游玩序章（`index 0`）。

---

## 二、修改器核心引擎改造（`swf2es-web/src/modifier-engine.mjs`）

### 1. 新增开关常量
在 `SPECIAL_FEATURE_FLAGS` 数组中，紧跟 `['modAllLevelsPassed', '所有关卡通关']` 后新增：
```js
['modUnlockPrologue', '解锁序章（可重玩序章）'],
```

### 2. 双战役精准拆分与难度常量
游戏真实战役与编号规则（已核对 `LevelGroup.as` 与 `NewLevelData.as`）：
- **自由之心（`p1`）**：共 **70 关**（统一索引 `0..69`）：
  - `序章`(1) + `第一章`(6) + `第二章`(7) + `第三章`(8) + `第四章`(9) + `第五章`(7) + `第六章`(5) + `第七章`(10) + `第八章`(8) + `第九章`(9) = 70 关。
  - `pack = 'p1'`，`packName = '自由之心'`，`packIndex = 0..69`。
  - `scoreObj` 键名：`p1_${diff}_${packIndex}`（例如 `p1_0_0`, `p1_2_69`）。
- **月球危机（`p2`）**：共 **101 关**（统一索引 `70..170`）：
  - `第十章`(20) + `第十一章`(9) + `第十二章`(12) + `第十三章`(18) + `第十四章`(42) = 101 关。
  - `pack = 'p2'`，`packName = '月球危机'`，`packIndex = 0..100`（其中 `第十四章 1.超级武器` 为 `packIndex = 59` / 统一索引 `129`；`第十四章 42.攻占大厅下` 为 `packIndex = 100` / 统一索引 `170`）。
  - **关键红线**：`NewLevelData.as` 中 `p2` 的 `scoreObj` 键名有 **`+100` 偏移**：`p2_${diff}_${packIndex + 100}`（例如 `p2_0_100` ～ `p2_3_200`）！
- **4 个难度档位**（`DifficultBox.as`）：
  ```js
  export const DIFFICULTY_LEVELS = [
    { index: 0, label: '普通' },
    { index: 1, label: '噩梦' },
    { index: 2, label: '地狱' },
    { index: 3, label: '炼狱' },
  ];
  export const P1_LEVEL_COUNT = 70;
  export const P2_LEVEL_COUNT = 101;
  export const P2_SCORE_OFFSET = 100;
  ```
- 给 `FREE_HEART_LEVELS` 中每项补充 `pack`（`'p1'` 或 `'p2'`）、`packName`（`'自由之心'` 或 `'月球危机'`）、`packIndex`（`0..69` 或 `0..100`），并同时导出 `export const STORY_LEVELS = FREE_HEART_LEVELS;`。
- 导出 `storyLevelScoreKey(levelOrIndex, diff)`：
  - 若 `lv.pack === 'p1'` 返回 `p1_${diff}_${lv.packIndex}`；
  - 若 `lv.pack === 'p2'` 返回 `p2_${diff}_${lv.packIndex + P2_SCORE_OFFSET}`。
- 保持 `freeHeartLabel(lv)` 导出，格式化为：
  - 序章：`自由之心 · 序章 原能魔方`
  - 其他：`${lv.packName} · ${lv.chapter} ${lv.section}-${lv.name}`

### 3. 开关覆盖逻辑（`applySpecialFeatureFlags`）
- 正常写入 `SPECIAL_FEATURE_FLAGS` 中每一项。
- 若保存后 `data.modUnlockAll || data.modAllLevelsPassed` 为 `true`，则强制将 `data.modUnlockPrologue = true`（确保开启全解锁/全通关时序章也一并处于解锁状态，且这两个全局开关会覆盖掉手动选关进度）。

### 4. 按难度检测与精准设置进度（方案 A：高难度自动联动低难度）
- 导出 `detectClearedLevelByDifficulty(data, diff = 0)`：
  - 校验 `diff` 钳制到 `0..3` 整数。
  - 遍历 `data?.newLevelData?.scoreObj || {}`：
    - 匹配 `/^p1_(\d+)_(\d+)$/` 且难度等于 `diff`、`0 <= lv < P1_LEVEL_COUNT`、`Number(v) >= 0` → 统一索引 `lv`；
    - 匹配 `/^p2_(\d+)_(\d+)$/` 且难度等于 `diff`、`P2_SCORE_OFFSET <= rawLv < P2_SCORE_OFFSET + P2_LEVEL_COUNT`、`Number(v) >= 0` → 统一索引 `P1_LEVEL_COUNT + (rawLv - P2_SCORE_OFFSET)`。
  - 返回该难度下最大已通关统一索引（无记录时返回 `-1`；若 `diff === 0` 且 `scoreObj` 全为空，可回退由 `p2.lockNum` / `p1.lockNum` 推算）。
- 导出 `detectAllDifficultyProgress(data)`：返回长度为 4 的数组 `[{ index: 0, label: '普通', clearedIndex, clearedLabel }, ...]`。
- 保留 `detectClearedLevelIndex(data)` 调用 `detectClearedLevelByDifficulty(data, 0)`。
- 升级 `applyStoryProgressToLevel(data, clearedIndex, difficulty = 0)`（严格遵守 **方案 A**）：
  - 参数校验：`idx` 必须为 `-1 .. STORY_LEVELS.length - 1`（即 `-1 .. 170`）的整数；`diff` 必须为 `0 .. 3` 的整数（默认 `0`）。
  - 初始化 `data.newLevelData`，保证 `p1.levelsMax = P1_LEVEL_COUNT`（70）、`p2.levelsMax = P2_LEVEL_COUNT`（101）。
  - 解析现有 `nld.scoreObj`：
    - 保留非 `p1_*` / `p2_*` 的其他键（如有）。
    - 将已有的 `p1_<d>_<lv>`（`0..69`）与 `p2_<d>_<lv+100>`（`0..100`）按 `byDiff[d]`（`Map<unifiedIdx, score>`）整理好。
  - 按 **方案 A** 更新 `byDiff`：
    1. **目标难度 `diff`**：
       - 对 `u = 0 .. idx`：保留原有 `>= 0` 的分数，否则写入 `u === 0 ? 1 : 10050`；
       - 删除所有 `u > idx` 的记录。
    2. **所有更低难度 `d < diff`**（贴合游戏原版规则 `NewLevelData.setScore`）：
       - 对 `u = 0 .. idx`：若原本未通关，自动补齐 `u === 0 ? 1 : 10050`；
       - 保留原本 `u > idx` 的已有记录不删。
    3. **所有更高难度 `d > diff`**：
       - 若原本存在 `u > idx` 的记录（例如用户把低难度回退到前面某一关），自动裁剪删除 `u > idx`，避免出现“高难度进度超过低难度”导致星级与解锁错乱；`u <= idx` 的原有记录原样保留不动！
  - 重建 `nld.scoreObj`：将 `byDiff[0..3]` 中所有条目按 `storyLevelScoreKey(u, d)` 写回。
  - 重新计算全难度最远通关索引 `maxCleared`（4 个难度中最大已通关统一索引，均未通关则为 `-1`），精准更新双战役解锁数：
    - 若 `maxCleared < 0`：
      - `nld.p1.lockNum = 1;`
      - `nld.p2.lockNum = 0;`
      - `nld.levelPack = 'p1';`
    - 若 `0 <= maxCleared < P1_LEVEL_COUNT`（在自由之心内）：
      - `nld.p1.lockNum = Math.min(P1_LEVEL_COUNT, maxCleared + 2);`
      - `nld.p2.lockNum = nld.p1.lockNum >= 67 ? 1 : 0;`（对齐 `LevelChooseUI.as` 第 108 行规则）
      - `nld.levelPack = 'p1';`
    - 若 `maxCleared >= P1_LEVEL_COUNT`（在月球危机内，`70..170`）：
      - `const p2Cleared = maxCleared - P1_LEVEL_COUNT;`（`0..100`）
      - `nld.p1.lockNum = P1_LEVEL_COUNT;`（70）
      - `nld.p2.lockNum = Math.min(P2_LEVEL_COUNT, p2Cleared + 2);`（最大 101，当选 `攻占大厅下` 即 `p2Cleared = 100` 时，`p2.lockNum = 101`）
      - `nld.levelPack = 'p2';`
  - 同步取消全局覆盖开关：`data.modUnlockAll = false; data.modAllLevelsPassed = false;`（**保留 `data.modUnlockPrologue` 不被强行清空**）。
  - 返回 `{ label, difficulty: diff, difficultyLabel, index: idx, p1LockNum: nld.p1.lockNum, p2LockNum: nld.p2.lockNum }`。

---

## 三、修改器前端界面改造（`swf2es-web/src/modifier-ui.mjs`）

### 1. 导入新符号
从 `./modifier-engine.mjs` 导入 `DIFFICULTY_LEVELS`, `STORY_LEVELS`, `detectClearedLevelByDifficulty`, `detectAllDifficultyProgress`（同时兼容原有导出）。

### 2. 状态与渲染（`renderFeaturesTab`）
- 在 `mountModifierUI` 内新增 `let selectedStoryDiff = 0;`（切换槽位时保持当前难度或默认 0）。
- 在「战斗与功能开关」卡片中自动渲染包含 `modUnlockPrologue` 在内的所有开关。
- 在「剧情进度精准跳关」卡片中：
  - 标题更新为：`剧情进度精准跳关（自由之心 70 关 + 月球危机 101 关 · 按难度控制）`
  - 增加覆盖提示横幅 `<div id="mwt-mod-story-override" class="mwt-mod-tip" hidden>...</div>`：
    - 当勾选了 `modUnlockAll` 或 `modAllLevelsPassed` 时显示：`⚠️ 当前已勾选「关卡全解锁 / 所有关卡通关」，保存开关后将直接覆盖下方精准剧情进度（并一并解锁序章）。如需按难度精准跳关，请先取消勾选这两项。`
  - 增加四难度当前进度简明一览条（用小标签/芯片展示 `普通 / 噩梦 / 地狱 / 炼狱` 各自当前已通关到哪一关）。
  - 增加难度下拉框 `<select id="mwt-mod-story-diff" class="mwt-mod-select">`（选项 0~3：普通 / 噩梦 / 地狱 / 炼狱）+ 关卡下拉框 `<select id="mwt-mod-story" class="mwt-mod-select">`（按 `自由之心 · 序章` ～ `自由之心 · 第九章`、`月球危机 · 第十章` ～ `月球危机 · 第十四章` 分 `<optgroup>`）+ 按钮 `应用该难度进度（自动备份）`（保持 `data-mod-action="save-story"`）。
  - 在下方说明文字中简要写清方案 A 规则：`按游戏原版规则：提高高难度进度时，更低难度会同步补齐到同一关；若把低难度往回调，高于它的难度也会同步裁齐。`

### 3. 实时联动交互（`syncFeaturesOverrideState`）
- 新增辅助函数 `syncFeaturesOverrideState()`，在 `renderFeaturesTab()` 结尾及监听 `[data-flag-key="modUnlockAll"]` / `[data-flag-key="modAllLevelsPassed"]` 的 `change` 事件时调用：
  - 判断 `const overridden = Boolean(unlockAllCb?.checked || passAllCb?.checked);`
  - 若 `overridden === true`：
    - 显示 `#mwt-mod-story-override`；
    - 禁用 `#mwt-mod-story-diff`、`#mwt-mod-story`、`[data-mod-action="save-story"]`，并给剧情卡片加上轻微弱化视觉（如 `opacity: 0.58`）；
    - 自动勾选 `input[data-flag-key="modUnlockPrologue"]` 并将其设为 `disabled`（提示已被全解锁/全通关包含）。
  - 若 `overridden === false`：
    - 隐藏 `#mwt-mod-story-override`；
    - 恢复上述控件可用及 `opacity: 1`；
    - 解除 `modUnlockPrologue` 的 `disabled` 状态，允许独立勾选或取消。
- 当 `#mwt-mod-story-diff` 发生 `change` 事件时：
  - 更新 `selectedStoryDiff = Number(t.value) || 0;`
  - 自动将 `#mwt-mod-story` 的选中值切换为 `String(detectClearedLevelByDifficulty(d, selectedStoryDiff))`。
- 点击 `save-story` 时：
  - 读取 `diff = Number(panels.features.querySelector('#mwt-mod-story-diff')?.value || 0)` 和 `levelIdx = Number(panels.features.querySelector('#mwt-mod-story')?.value)`；
  - 调用 `applyStoryProgressToLevel(d, levelIdx, diff)`；
  - 调用 `persistCurrentRoot('story', `「${res.difficultyLabel}」难度进度已设为「${res.label}」`)`。

---

## 四、自动验收扩展（`swf2es-web/scripts/smoke-test.mjs`）

在 `testModifierM3` 中保留现有全部 9 项校验，并**新增 1 项综合校验 `storyProgressOk`**（同步加入 `allOk` 判定列表）：
1. 在「开关与剧情」标签页：
   - 选择难度 `2`（地狱）、关卡 `170`（月球危机 · 第十四章 42-攻占大厅下），点击 `[data-mod-action="save-story"]` 并等待成功提示；
   - 读取落盘存档并验证：
     - `d.newLevelData.p1.lockNum === 70`
     - `d.newLevelData.p2.lockNum === 101`
     - `d.newLevelData.scoreObj.p2_2_200 >= 0`（地狱 攻占大厅下）
     - `d.newLevelData.scoreObj.p2_0_200 >= 0` 且 `d.newLevelData.scoreObj.p2_1_200 >= 0`（方案 A 低难度联动）
     - `d.newLevelData.scoreObj.p2_3_200 === undefined`（更高难度炼狱未被误写入）
     - `d.modUnlockAll === false && d.modAllLevelsPassed === false`
2. 独立勾选 `modUnlockPrologue` 并点 `save-features`：
   - 验证 `d.modUnlockPrologue === true && d.modUnlockAll === false`。
3. 勾选 `modUnlockAll`：
   - 验证前端 `#mwt-mod-story` 与 `[data-mod-action="save-story"]` 立即进入 `disabled === true` 覆盖状态，且 `#mwt-mod-story-override` 可见；
   - 点击 `save-features` 保存后验证 `d.modUnlockAll === true && d.modUnlockPrologue === true`。
   - 测试收尾前取消勾选 `modUnlockAll` 再保存一次（或不破坏后续既有测试）。

---

## 五、自检要求
- 确认 `swf2es-web/scripts/build.mjs` 的 `buildSaveRuntimeBundle()` 能无误合并 `modifier-engine.mjs` 与 `modifier-ui.mjs`（注意不要引入新的跨文件默认导入或重名顶层标识符；所有导入沿用 `import { ... } from './...';` 格式）。
- 仅做静态代码语法与一致性核查，完成后输出清晰中文改动清单，交由 Antigravity 执行 SWF 重编、打包与 Edge 真机验收。
