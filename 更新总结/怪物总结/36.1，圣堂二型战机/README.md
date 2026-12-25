# 36.1 圣堂二型战机 · 路径索引

> 本夹档案：`圣堂二型战机-档案-20261225.md`（图鉴外变色怪/改型变体，父＝36 圣堂战机；2026-12-25 复核建档，轻量档）。同夹 `圣堂二型战机-档案-20261009.md` 为 2026-10-09 旧稿合并指针，勿引用旧结论。
> id＝`PinkTemplar`（敌表 index 95；表名"圣堂II型战机"）；swf `swf\PinkTemplar.swf`（SHA-256 前 8 `ff5a073a`，当前 11.3 嵌入表/尾段变体批；按同批口径记 11.3 新增、待复核，搬运嫌疑待裁定）。
> **核心**：**11-7 齐心协力（1-4-26）唯一 boss 行×1＋3 champion 行×1，四波全含（100%）**；此后 1-4-27~99 普通兵填场，共 **38 关/67 行/809 只**；与 36 本体差异＝无专属 AI/无 5 段扫线，武器改 1000154「轰炸」3 发 30° 扇形垂直弹 hurt2（无跟踪），baseLife 1.6、vx 200/240/280、判定 55×40 单 hurtRect。

## 嵌入表/源码锚点

- 敌表：`decompiled\embedded-xml-assets\5_EmbedXml_xmlClass8_…` → `enemy index="95" id="PinkTemplar"`（`name`＝圣堂II型战机；imgList `fly,shoot_1,die`；hitRect/hurtRect -24,-35,55,40；baseLife 1.6／baseExp 1／baseCoin 1／energy／airRange -400,-600／vx 200/240/280／vy 200／tweenValue 0.1／grapRect -80,-300,160,150／hoverRect -180,-200,178,100／attackDelay 0／hoverAndAttack／nextAttackTime 六档；无 attackHitData、无 description、无 levelGrow）。
- 武器表：`decompiled\embedded-xml-assets\4_EmbedXml_xmlClass9_…` → `arms index="1000154" id="PinkTemplar"` 单档「轰炸」（energy/hurt2/bulletNum3/angleRange30/bulletAngle90/attackGap0.5/attackDelay0.1/recoil1/bulletSpeed15/bulletLife2/bulletWidth10/`PinkTemplar/bullet_1`/`sub/energy_hit_effect`/shoot_1/grapRectIndex0）。
- 生成路径：`BodyGroup.as:573-586` 默认分支 → `addNormal_Fly("PinkTemplar",1,false)`（`:1466-1491`）= `Normal_Fly_AI`＋`Normal_Animation`（fly）＋`SuspendMotion`＋`BansheeFighter_arr`；无专属 AI、无专属换色滤镜。
- 关卡表：`decompiled\embedded-xml-assets\17_EmbedXml_xmlClass11_…` → 按中文名"圣堂II型战机"引用（id 零直引）；11-7＝`level id="1-4-26" name="齐心协力"`（表内名第十一章 7.齐心协力）：enemy1~3 champion×1＋enemy4 boss×1；`<boss><life>` 3,000 万/4,000 万/5,000 万/8,000 万；11-6＝`1-4-25`（表头顺利突围/表内第十一章 6.胜利突围）无本怪。
- 掷骰名单：`GameDefine.as:212-214` 两名单均不含本怪（词条/冠军掷骰全开放）。
- 图鉴：`BookUI.as:105-111` nameArr 零命中（图鉴外）；`整理\图鉴顺序-BookUI.json` 无。

## 资源

- `swf\PinkTemplar.swf`（SHA-256 `ff5a073af1ffcde1…`；父 36 `swf\HavenFighter.swf` `20f02bc62f6e0f00…`）；`runtime\swf\enemy\PinkTemplar.swf` 等分发副本同名。
- 音频（轻量档未全审计）：静音版死亡音清单 `PinkTemplar.swf：51`（die 时间轴死亡音 cid 51）。
- 图鉴图标：无（图鉴外）；实机逐帧图未另行导出。

## 交叉

- 36 圣堂战机（本体，`..\36，圣堂战机\`）——`HavenFighter`（index 23）；旧注 idx 28/第八军团常客已在 36 档、README 与总账更正为 index 95、出场集中 1-4-26~99。
- 11-7 同关：68.1 碧蓝蜘蛛战士（boss 双单位同台）／悬浮A1／X-7轰炸机／红色破袭者／冲刺者-2型。
- 变色怪纲领：`..\整理\变色怪总览-20261009.md`；总账：`..\整理\README.md`。
