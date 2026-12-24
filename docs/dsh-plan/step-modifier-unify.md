# Step Spec: 统一与增强网页修改器（4 个新特殊开关 + 技能与训练自定义）

## Workspace & Hard Rules
- Workspace: `d:\superalloy\GitHub\正在开发\metalwartale3-swf2es`
- **DO NOT** touch `decompiled\gamefile\scripts\Game.as`, `runtime\感谢公告.txt`, `swf2es-web\dist\*`, or anything outside this repo.
- **DO NOT** run `build_swf.bat`, `node`, `pwsh`, or grep large minified bundles. Only edit the source files listed below and `config\build\swf-script-patches.txt`. The coordinator (Antigravity) will review `git diff`, rebuild the SWF & web bundles, and run smoke tests.
- Every newly edited `.as` file under `decompiled\gamefile\scripts\` MUST be registered (relative path with backslashes, e.g. `UI\shop\OneShopUI.as`) in `config\build\swf-script-patches.txt` (avoid adding duplicates if already present).

---

## Task 1: `GameData.as` — 新增 4 个开关 + 清理 `modCraftFree` 强改技能旧逻辑
File: `decompiled\gamefile\scripts\gameAll\data\GameData.as`

1. Add 4 public boolean fields (default `false`) next to `modAllLevelsPassed` / `modVipFollowStory`:
   - `public var modSkillTrainFree:Boolean = false;`
   - `public var modFreeBuy:Boolean = false;`
   - `public var modNoSkillCooldown:Boolean = false;`
   - `public var modInfiniteGift:Boolean = false;`
2. In `inData_byObj(obj:Object, fleshB:Boolean = false)`:
   - Deserialize all 4 booleans with `obj.hasOwnProperty("...") ? Boolean(obj....) : false;` alongside the other `mod*` flags.
3. In `completeModCraftResearch()` (around lines 550–567):
   - **REMOVE** the `for each(skill0 in Game.defineGroup.skill.arr)` loop that forces skills (`rocket`, `plasma`, `lighting`, `change`) to `maxLevel`!
   - Keep only unlocking `this.armsItems.unlockSite(int(n))` and `this.subItems.unlockSite(int(n))`.
4. In `delNowGoodsDefine(d0:GoodsDefine)` (around line 321):
   - At the very start of the method, if `this.modFreeBuy` is `true`, `return;` immediately (do not deduct GCoin, `superalloy_X/Y/Z`, or `justice_badge`).

---

## Task 2: `PlayerTrainUI.as` — 技能升级与人物训练无消耗 (`modSkillTrainFree`)
File: `decompiled\gamefile\scripts\UI\research\PlayerTrainUI.as`

**CRITICAL CONSTRAINT**: **MUST KEEP** all player level requirements (`mustLevel`) and `maxLevel` checks intact! Do NOT bypass player level requirements or the 150-level cap. Only waive G币, M币, and material costs.

When `this.GD != null && this.GD.modSkillTrainFree`:
1. `getTrainBatchCost(...)`: return `0`.
2. `getSkillBatchCost(...)`: still compute `result0.mustLevel` normally across the requested levels, but leave `result0.GCoin = 0` and `result0.MCoin = 0`.
3. `confirmAllTrain()`: skip MCoin/GCoin insufficiency checks and skip `decMCoin` / `addCoin(-cost)`, directly calling `this.completeAllTrain()`.
4. `confirmSkillBatch()`: keep `mustLevel` check, skip GCoin/MCoin insufficiency checks and skip `decMCoin`, directly calling `this.completeSkillBatch()` (and in `completeSkillBatch()`, do not call `addCoin` if `modSkillTrainFree`).
5. `btnClick()`, `quickUpgrade()`, `upgradeComplete()`: if `modSkillTrainFree`, skip `decMCoin` and `addCoin(-gcoin0)`.
6. `trainSkill()` and `trainTrain()`:
   - Still compute `mustLevelB` and `maxLevelB` normally.
   - Set `coin0 = 0`, `coinB = true`, `this.gotoShop_btn.visible = false`, `this.pay_btn.visible = false`.

---

## Task 3: 购买无需花费 (`modFreeBuy`) — 商店、兑换、公会商店
Inspect and patch:
1. `decompiled\gamefile\scripts\UI\shop\OneShopUI.as`:
   - In `yesBuy()`: if `this.GD.modFreeBuy`, skip `decMCoin` / `buyPropNd` and directly call `this.buyAffterFun(); Game.uiGroup.saveDataNoUI();`.
   - In `showHeartPriceBuy(d0)` & `heartPriceBuy(exchangeNum)`: if `this.GD.modFreeBuy`, allow buying even when `heartNum < price` (pass a sensible max count like `Math.max(99, int(heartNum / Math.max(1, price)))` to `showBarterCheck`), skip `heartNum < heartCost` check, and skip `useItemsNum("ertongaixin", heartCost)`. Still keep bag space checks!
   - In `showMaterialBarter(targetId)` & `materialBarter(exchangeNum)`: if `this.GD.modFreeBuy`, allow bartering even with 0 source items (pass max count `Math.max(99, sourceNum)`), skip source insufficiency check and skip `useItemsNum(sourceId, exchangeNum)`. Keep bag space checks!
2. Inspect `decompiled\gamefile\scripts\UI\dialog\CheckTip.as` (or whichever class implements `showShopCheck` / shop affordability check):
   - When `Game.gameData != null && Game.gameData.modFreeBuy`, treat shop/exchange affordability as satisfied so the confirm/buy button is clickable and shows free/enabled state even when player has 0 G币, 0 M币, or 0 materials (while still respecting bag space / quantity limits).
3. `decompiled\gamefile\scripts\UI\shop\OneExchangeUI.as`:
   - When `Game.gameData != null && Game.gameData.modFreeBuy`, allow exchanging even with 0 required materials/currency and skip deducting materials/currency (still check bag space).
4. `decompiled\gamefile\scripts\UI\union\UnionShop.as`:
   - When `Game.gameData != null && Game.gameData.modFreeBuy`, allow purchasing even with 0 union contribution/G币/M币 and skip deducting currency (still check bag space / unique item checks).

Register all modified shop/dialog `.as` files in `config\build\swf-script-patches.txt`.

---

## Task 4: `OneSkill.as` — 战斗内主动技能无冷却 (`modNoSkillCooldown`)
File: `decompiled\gamefile\scripts\body\skill\OneSkill.as`

When `Game.gameData != null && Game.gameData.modNoSkillCooldown`:
1. `getUseB()`: return `this.enabled` (always usable as long as enabled).
2. `useSkill()`: for `skillType == "number"`, do NOT decrement `this.nowNum` (keep `this.nowNum = this.levelDefine.maxNum`).
3. `closeSkill()`: keep `this.cool_t = -1` (do not start cooldown).
4. `numberTimer()`: keep `this.nowNum = this.levelDefine.maxNum` and `this.cool_t = -1`.
5. `timeTimer()`: keep `this.cool_t = -1`; when `!this.timeUseB`, immediately restore `this.time_t = this.levelDefine.maxTime`.

---

## Task 5: 礼包无限领取 (`modInfiniteGift`)
Inspect and patch:
1. `decompiled\gamefile\scripts\gameAll\data\GiftData.as`:
   - When `Game.gameData != null && Game.gameData.modInfiniteGift`:
     - `getUnlock(index0)`, `getLevelUnlock(index0)`, `getOneUnlock(index0)` return `0`.
     - `setUnlock(index0)`, `setLevelUnlock(index0)`, `setOneUnlock(index0)`, `getGiftOneUnlock(index0)` return immediately without setting claimed state.
     - `GetStarShopedByID(id)`, `GetGrowShopedByID(id)`, `GetPrize51ByID(id)`, `GetPrize51_2ByID(id)`, `GetUnionContriGift()` return `0`; their corresponding `Add*` methods skip writing claimed state when `modInfiniteGift` is true.
2. Check `decompiled\gamefile\scripts\UI\gift\LeveLGiftUI.as`, `PayGiftUI.as`, `OnePayGiftUI.as`, `OneYuanUI.as`, `StarGiftUI.as`, `GrowGiftUI.as`, `UI\vip\VipGiftBar.as`, `UI\rank\RankGiftUI.as`:
   - If any of them block claiming based on a local/boolean flag (e.g. `oneYuanB`, `vipData.giftGetB`, `livenessData.giftGetB`, `conClaimed`, etc.) instead of `GiftData.get*Unlock()`, also allow re-claiming when `Game.gameData.modInfiniteGift` is `true` (while preserving bag space checks!).
   - Register any edited gift UI `.as` files in `config\build\swf-script-patches.txt`.

---

## Task 6: 网页修改器 (`swf2es-web/src/modifier-engine.mjs` & `modifier-ui.mjs`)
1. In `swf2es-web/src/modifier-engine.mjs`:
   - Add the 4 new flags to `SPECIAL_FEATURE_FLAGS`:
     ```js
     ['modSkillTrainFree', '技能升级无消耗（含人物训练）'],
     ['modFreeBuy', '购买无需花费（G/M币与材料）'],
     ['modNoSkillCooldown', '战斗技能无冷却时间'],
     ['modInfiniteGift', '礼包无限领取（含等级礼包等）'],
     ```
   - Export `TextWay` 5-digit codec helpers (matching `decompiled/gamefile/scripts/data/TextWay.as`):
     - `encodeTextWayCode(str)`: each char → `String(ch.charCodeAt(0)).padStart(5, '0')`
     - `decodeTextWayCode(code)`: every 5 digits → `String.fromCharCode(parseInt(chunk, 10))` (fallback: if input is already plain digits like `'5'` or number, parse cleanly).
   - Export skill & training metadata constants:
     ```js
     export const PLAYER_SKILLS = [
       { index: 0, key: 'jump', name: '反重力装置', max: 20 },
       { index: 1, key: 'rocket', name: '火箭推进器', max: 20 },
       { index: 2, key: 'plasma', name: '等离子护盾', max: 20 },
       { index: 3, key: 'change', name: '机甲变形', max: 20 },
       { index: 4, key: 'lighting', name: '卫星闪电炮', max: 20 },
     ];
     export const PLAYER_TRAINS = [
       { key: 'attackAdd', name: '射击训练', max: 150 },
       { key: 'subAdd', name: '控制训练', max: 150 },
       { key: 'lifeAdd', name: '耐久（体能）训练', max: 150 },
       { key: 'defenceAdd', name: '防御训练', max: 150 },
       { key: 'allAdd', name: '全能训练', max: 10000000 },
     ];
     ```
   - Export `readPlayerSkillsAndTrains(data)` and `applyPlayerSkillsAndTrains(data, { skills, trains })`:
     - `readPlayerSkillsAndTrains(data)` reads `data.playerData.skillArr` (using `repairDenseArray` + `decodeTextWayCode`) and each `data.playerData[key].level`.
     - `applyPlayerSkillsAndTrains(data, { skills, trains })`:
       - Validates every skill level is an integer in `0..skill.max` (throws clear Chinese error if out of range).
       - Validates every training level is an integer in `0..train.max`.
       - Ensures `data.playerData` and `data.playerData.skillArr` (length 5) exist, writes `encodeTextWayCode(String(lv))` to each index `0..4`.
       - For each training key, ensures `data.playerData[key]` object exists and writes BOTH `level = lv` AND `_value = 74 * lv` (`37 * 2 * lv`, matching `TrainAddData.setLevel`).
2. In `swf2es-web/src/modifier-ui.mjs`:
   - Fix the existing `COMMON_FIELD_GROUPS` save handler so if any `playerData.<trainKey>.level` is saved from "常用属性", it ALSO updates `playerData.<trainKey>._value = 74 * lv` (and clamps `0..150` for the 4 normal trainings, `0..10000000` for `allAdd`).
   - Add a dedicated section/card in the modifier UI (e.g. in the main/special or player tab where it's easy to find): **"自定义技能等级与人物训练（测试用）"** containing:
     - 5 skill level number inputs (`min="0" max="20"` with live upper-cap clamping & toast on out-of-range): 反重力装置、火箭推进器、等离子护盾、卫星闪电炮、机甲变形 (note: map each input to its exact `index` in `PLAYER_SKILLS`!).
     - 5 training level number inputs (`min="0" max="150"` for 射击/控制/耐久/防御, `min="0" max="10000000"` for 全能, with live upper-cap clamping).
     - Quick helper button: `一键满级（5技能20级 + 4常规训练150级）` (does not force 全能训练 to 10000000; leaves 全能训练 as-is or sets a sensible value if empty).
     - Save button: `保存技能与训练（自动备份）`, calling `applyPlayerSkillsAndTrains` + `persistCurrentRoot`.

## Done Criteria
- All 6 tasks implemented cleanly with minimal, targeted diffs.
- `config\build\swf-script-patches.txt` includes every modified `.as` file (no duplicates).
- No syntax errors in `.as` or `.mjs` files.
- Report exact list of modified files and summary of changes.
