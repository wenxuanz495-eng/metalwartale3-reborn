# 68.1 碧蓝蜘蛛战士 · 路径索引

> 本夹档案：`碧蓝蜘蛛战士-档案-20261225.md`（图鉴外变色怪/改型变体，父＝68 红蛛杀手；2026-12-25 建档，轻量档）。同夹 `碧蓝蜘蛛战士-档案-20261010.md` 为 2026-10-10 旧稿合并指针，勿引用旧结论。
> id＝`Bluespid`（敌表 index 93；arms 1000152）；swf `swf\Bluespid.swf`（SHA-256 前 8 `b05ec38e`，当前 11.3 嵌入表/尾段变体批；按同批口径记 11.3 新增、待复核，搬运嫌疑待裁定）。
> **核心**：**11-6 胜利突围（1-4-25）首秀即 boss×1＋champion×3，四波全含（100%）**；11-7 齐心协力 boss×2 且四波全含；1-4-27 champion×2；全 **36 关/83 行/1,210 只**（1-4-25~99，前 24 关零出场）；与 68 本体差异＝敌表仅 defenceType `boom→energy` 一处不同，武器改 energy「横向攻击炮」4 发×2 轮 30° 散射 hurt1（本体 boom 5 连发 hurt0.2）。

## 嵌入表/源码锚点

- 敌表：`decompiled\embedded-xml-assets\5_EmbedXml_xmlClass8_…` → `enemy index="93" id="Bluespid"`（`name`＝碧蓝蜘蛛战士；imgList `stand,move,shoot1,die`；hitRect -80,-100,160,100／hurtRect -67,-99,124,53／baseLife 2／energy／vx 240/270/300／vy 600／jumpHeight 600／jumpNum 1／grapRect -337,-92,162,112／hoverRect -297,-43,178,54／hoverAndAttack／nextAttackTime 六档；无 attackHitData、无 description）。
- 武器表：`decompiled\embedded-xml-assets\4_EmbedXml_xmlClass9_…` → `arms index="1000152" id="Bluespid"` 单档「横向攻击炮」（energy/hurt1/bulletNum4/shootNum2/shootGap0.3/angleRange30/bulletAngle0/bulletSpeed15/`Bluespid/bullet1`/`sub/motion_hit_effect`/shoot1）。
- 生成路径：`BodyGroup.as:573-586` 默认分支 → `addNormal_Land("Bluespid",1,false)`（`:1382-1425`）= `Normal_Land_AI`＋`ElectricSawAnimation`＋`GroundMotion`＋`Ostrich_arr`；无专属 AI、无专属换色滤镜。
- 关卡表：`decompiled\embedded-xml-assets\17_EmbedXml_xmlClass11_…` → 按中文名"碧蓝蜘蛛战士"引用（id 零直引）；11-6＝`level id="1-4-25"`（表头 name 属性顺利突围／表内名第十一章 6.胜利突围）：enemy1~3 champion×1＋enemy4 boss×1＋champion×2，`<boss><life>` 2,000 万/3,000 万/4,000 万/6,000 万；11-7＝`1-4-26 齐心协力`：enemy1~3 普通 8/12/10＋enemy4 boss×2，`<boss><life>` 3,000 万/4,000 万/5,000 万/8,000 万。
- 掷骰名单：`GameDefine.as:212-214` 两名单均不含本怪（词条/冠军掷骰全开放）。
- 图鉴：`BookUI.as:105-111` nameArr 零命中（图鉴外）；`整理\图鉴顺序-BookUI.json` 无。

## 资源

- `swf\Bluespid.swf`（SHA-256 `b05ec38e5715895f…`；父 68 `swf\Spidkiller.swf` `cc4b20c913cd70bf…`）；`runtime\swf\enemy\Bluespid.swf` 等分发副本同名。
- 音频（轻量档）：噪声案 2.3 记出生静音；静音版死亡音清单 `Bluespid.swf：28`；68 档载共享开火音 42f48872 的 10 家名单含本怪。
- 图鉴图标：无（图鉴外）；实机逐帧图未另行导出。

## 交叉

- 68 红蛛杀手（本体，`..\68，红蛛杀手\`）——`Spidkiller`（index 71）；本怪与本体在 11-6 同关混编（本体普通 12+10 只）。
- 11-7 同关：36.1 圣堂二型战机（boss 双单位同台）／悬浮A1／X-7轰炸机／红色破袭者／冲刺者-2型。
- 17 蜘蛛炮台、4 自爆蜘蛛机（蜘蛛系异族对照）；变色怪纲领：`..\..\整理\变色怪总览-20261009.md`；总账：`..\..\整理\README.md`。
