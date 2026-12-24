// M3 官方网页版修改器核心数据引擎（零外部依赖，纯前端无 Go 后台）
// 100% 对齐老版 modifier.html、server/editor.go、server/car_affix.go 与游戏源码 AdditionalDefine.as / ServerUI.as。

import {
  decodeSaveContainer,
  normalizeToV2Container,
  encodeSavePayload,
  inspectSaveBytes,
  rawIndexToDisplaySlot,
  displaySlotToRawIndex,
} from './save-codec.mjs';

export const RANK_NAMES = [
  '新兵', '下士', '中士', '上士', '少尉', '中尉', '上尉', '少校', '中校', '上校',
  '少将', '中将', '上将', '五星上将', '元帅', '大元帅', '大元帅+1', '大元帅+2', '大元帅+3', '大元帅+4',
  '钢铁元帅', '钢铁元帅+1', '钢铁元帅+2', '钢铁元帅+3', '钢铁元帅+4',
  '行星元帅', '行星元帅+1', '行星元帅+2', '行星元帅+3', '行星元帅+4',
];

export const CUSTOM_CARS = [
  ['platinumChariots', '白金战车'], ['optimusPrime', '擎天柱'], ['megatron', '威震天'],
  ['avanty', '亡语者'], ['optimusPrime2', '擎天柱Ⅱ'], ['mcQueen', '闪电'],
  ['moumou', '法拉利梦幻'], ['bentley', '精灵斗士'], ['prime', '补天士'],
  ['adui_z', '奥迪Z'], ['kamikaze', '神风追击'], ['deathgod', '死灵骑士'],
  ['jufengzhichui', '飓风之锤'], ['yueguang', '月光'], ['hundunlizhi', '混沌荔枝'],
];

export const CUSTOM_WEAPONS = [
  ['armsItems', 'dragonHead', '龙之怒'], ['armsItems', 'beelzebub', '魔王专用'],
  ['armsItems', 'nuclearBomb', '基洛夫'], ['armsItems', 'hanbingfengbao', '寒冰风暴'],
  ['armsItems', 'lightlizhi', '曙光荔枝'], ['armsItems', 'kaisazhilei', '凯撒之泪'],
  ['armsItems', 'moumouGun', '小小的太阳'], ['armsItems', 'shenfenpao', '神风追击'],
  ['armsItems', 'conAries', '白羊座'], ['armsItems', 'conVirgo', '处女座'],
  ['armsItems', 'conTaurus', '金牛座'], ['armsItems', 'conCancer', '巨蟹座'],
  ['armsItems', 'conCapricornus', '摩羯座'], ['armsItems', 'conSagittarius', '射手座'],
  ['armsItems', 'conLeo', '狮子座'], ['armsItems', 'conPisces', '双鱼座'],
  ['armsItems', 'conGemini', '双子座'], ['armsItems', 'conAquarius', '水瓶座'],
  ['armsItems', 'conLibra', '天秤座'], ['armsItems', 'conScorpio', '天蝎座'],
  ['subItems', 'windSword', '塞巴斯塔（副武器）'], ['subItems', 'skullHeads', '黑寡妇（副武器）'],
  ['subItems', 'blueKnife', '龙吟（副武器）'], ['subItems', 'killPig', '杀猪刀（副武器）'],
  ['subItems', 'shilongren', '噬龙刃（副武器）'], ['subItems', 'darklizhi', '暗黑荔枝（副武器）'],
];

export const SPECIAL_FEATURE_FLAGS = [
  ['modInfiniteEnergy', '无限能量'],
  ['modGod', '车身无敌'],
  ['modOneHit', '一击必杀'],
  ['modUnlockAll', '关卡全解锁'],
  ['modAllLevelsPassed', '所有关卡通关'],
  ['modUnlockPrologue', '解锁序章（可重玩序章）'],
  ['modCraftFree', '研发无视全部条件'],
  ['modNoExtraCooldown', '副本挑战无冷却'],
  ['modNoTaskCooldown', '任务无冷却时间'],
  ['modSkillTrainFree', '技能升级无消耗（含人物训练）'],
  ['modFreeBuy', '购买无需花费（G/M币与材料）'],
  ['modNoSkillCooldown', '战斗技能无冷却时间'],
  ['modInfiniteGift', '礼包无限领取（含等级礼包等）'],
  ['disableAutoCollectLifePer', '（非托管时）禁止自动拾取医疗箱'],
  ['autoCollectLifePerInAuto', '（托管时）自动拾取医疗箱'],
];

export const CHIP_AFFIXES = [
  ['dps_pro', 'DPS百分比提升'], ['dps', 'DPS提升'], ['crit_pro', '暴击几率提升'], ['crit_mul', '暴击伤害提升'],
  ['coin', '金币获取提升'], ['exp', '经验获取提升'], ['achieve', '功勋获取提升'], ['energy_max', '能量上限提升'],
  ['energy_rate', '能量回复提升'], ['life_max', '耐久上限提升'], ['life_rate', '耐久回复提升'], ['life_steal', '击中回复耐久'],
  ['defence_max', '防御上限提升'], ['lifeBall', '药箱回复提高'], ['allAdd', '全能训练提升'], ['lifeAdd', '体能训练提升'],
  ['attackAdd', '射击训练提升'], ['subAdd', '控制训练提升'], ['defenceAdd', '防御训练提升'],
];

export const PURPLE_COMBAT_AFFIXES = ['dps_pro', 'dps', 'crit_pro', 'crit_mul', 'allAdd', 'attackAdd', 'subAdd'];
export const CHIP_CAPS = { white_chip: 1, blue_chip: 2, yellow_chip: 4, orange_chip: 6, green_chip: 8 };

const CHIP_RANGE_TABLES = {
  dps: [[11, 25, 152], [21, 176, 430], [31, 462, 789], [41, 829, 1215], [51, 1261, 1698], [61, 1749, 2231], [71, 2287, 2812], [81, 2872, 3436], [91, 3500, 4099], [101, 4167, 4800], [111, 4873, 5538], [121, 5614, 6310], [131, 6500, 8000], [141, 8500, 10000], [99999, 8000, 12000]],
  dps_pro: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  crit_pro: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  crit_mul: [[11, 0.11, 0.2], [21, 0.21, 0.3], [31, 0.31, 0.4], [41, 0.41, 0.5], [51, 0.51, 0.6], [61, 0.61, 0.8], [71, 0.81, 1], [81, 1.01, 1.2], [91, 1.21, 1.4], [101, 1.41, 1.6], [111, 1.61, 1.8], [121, 1.81, 2], [131, 2.01, 2.2], [141, 2.21, 2.4], [99999, 2.3, 2.6]],
  life_max: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  life_rate: [[11, 10, 39], [21, 47, 151], [31, 167, 339], [41, 362, 601], [51, 632, 939], [61, 977, 1351], [71, 1397, 1839], [81, 1892, 2401], [91, 2462, 3039], [101, 3107, 3751], [111, 3827, 4539], [121, 4624, 5401], [131, 5500, 6500], [141, 6500, 7500], [99999, 10000, 20000]],
  life_steal: [[11, 20, 65], [21, 78, 253], [31, 278, 565], [41, 603, 1003], [51, 1053, 1565], [61, 1628, 2253], [71, 2328, 3062], [81, 3153, 4003], [91, 4103, 5065], [101, 5178, 6253], [111, 6378, 7565], [121, 7703, 9003], [131, 10000, 12000], [141, 12000, 14000], [99999, 15000, 20000]],
  defence_max: [[11, 20, 64], [21, 70, 128], [31, 135, 192], [41, 199, 257], [51, 263, 321], [61, 327, 385], [71, 392, 450], [81, 456, 514], [91, 520, 578], [101, 585, 642], [111, 649, 707], [121, 713, 771], [131, 800, 900], [141, 901, 1000], [99999, 1000, 1200]],
  exp: [[11, 1, 20], [31, 21, 40], [51, 41, 60], [71, 61, 80], [91, 81, 100], [111, 101, 120], [131, 121, 140], [141, 141, 160], [99999, 161, 180]],
  coin: [[11, 0.01, 0.1], [31, 0.11, 0.2], [51, 0.21, 0.3], [71, 0.31, 0.4], [91, 0.41, 0.5], [111, 0.51, 0.6], [131, 0.61, 0.7], [141, 0.71, 0.8], [99999, 0.71, 0.9]],
  achieve: [[11, 0.01, 0.1], [31, 0.11, 0.2], [51, 0.21, 0.3], [71, 0.31, 0.4], [91, 0.41, 0.5], [111, 0.51, 0.6], [131, 0.61, 0.7], [141, 0.71, 0.8], [99999, 0.71, 0.9]],
  lifeBall: [[11, 0.01, 0.08], [31, 0.09, 0.16], [51, 0.17, 0.24], [71, 0.25, 0.32], [91, 0.33, 0.4], [111, 0.41, 0.48], [131, 0.49, 0.56], [141, 0.57, 0.64], [99999, 0.6, 0.7]],
};
const CHIP_RANGE_MODES = {
  dps: 'int', dps_pro: 'per3', crit_pro: 'per2', crit_mul: 'per2',
  life_max: 'per3', life_rate: 'int', life_steal: 'int', defence_max: 'int',
  exp: 'int', coin: 'per3', achieve: 'per3', lifeBall: 'per3',
};

export const CAR_AFFIXES = [
  ['allAdd', '全能训练提升', '%'], ['attackAdd', '射击训练提升', '%'],
  ['subAdd', '控制训练提升', '%'], ['lifeAdd', '体能训练提升', '%'],
  ['defence_max', '防御值提升', '点'], ['defence_mul', '防御百分比提升', '%'],
  ['life_value', '耐久值提升', '点'], ['life_max', '耐久百分比提升', '%'],
];
export const CAR_QUALITIES = {
  white: ['白色', 1, 0, 0],
  blue: ['蓝色', 1.2, 2, 4],
  yellow: ['金色', 1.5, 3, 5],
  orange: ['橙色', 1.8, 5, 7],
  green: ['绿色', 2.8, 7, 7],
};
export const CAR_ARMORS = {
  mixed: '混合装甲',
  motion: '爆炸反应装甲',
  energy: '复合装甲',
  boom: '电磁干扰装甲',
};
const CAR_LATE_DEFENCE = [[1900, 2150], [2300, 2600], [2700, 3000], [3200, 3600], [3800, 4500], [4500, 5200], [5300, 6400], [6800, 8000]];
const CAR_LATE_LIFE = [[120000, 150000], [160000, 210000], [220000, 290000], [300000, 380000], [400000, 520000], [500000, 640000], [700000, 850000], [900000, 1000000]];

export const P1_LEVEL_COUNT = 70;
export const P2_LEVEL_COUNT = 101;
export const P2_SCORE_OFFSET = 100;

const FREE_HEART_CHAPTERS = [
  ['序章', ['原能魔方']],
  ['第一章', ['追寻审判者', '空中突袭', '突击者队长', '废墟城市', '神秘研究所', '城市杀手']],
  ['第二章', ['北方使者', '护送任务', '夺取战舰', '攻占土伦港', '海神号沉没', '至急救援', '全军覆没']],
  ['第三章', ['重兵压阵', '千里奔袭', '消灭副官', '四面合围', '攻城坦克', '乘胜追击', '相持不下', '突围而出']],
  ['第四章', ['退守登曼', '登曼初战', '迂回作战', '围攻月都', '阻击援军', '铁鸦的末日', '终结审判者', '四月行动', '决战月都']],
  ['第五章', ['挺进南斯', '城北鏖兵', '突入城区', '第八军团', '先知现身', '千里追击', '浴血奋战']],
  ['第六章', ['肃清残敌', '建立阵地', '稳固阵地', '北部防线', '南部防线']],
  ['第七章', ['战火重燃', '空中堡垒', '敌势如潮', '援军抵达', '暴君必死', '战争总动员', '隐形的敌人', '北线受挫', '机械路霸', '重归暗影']],
  ['第八章', ['卡斯堡垒', '登岛作战', '老友重逢', '猛犸战神', '城下鏖战', '堡垒激战', '决斗外场', '决斗内场']],
  ['第九章', ['战争工厂', '巨兽熔炉', '风暴战士', '风暴熄灭', '荣耀殿堂', '激光上校', '雷电止境', '电光之影', '黑暗复生']],
  ['第十章', ['敌军来袭', '突击部队', '声东击西', '天使陨落', '强行登陆', '天降神兵', '突入基地', '钢铁之墓', '疯狂进攻', '主动出击', '第二波攻击', '杀戮者来袭', '全力进攻', '进攻受挫', '渗透破坏', '歪打误撞', '乘势攻击', '攻陷基地', '断其后路', '合击上校']],
  ['第十一章', ['新的进攻', '坚守哨站', '急速突击', '身陷重围', '内外合击', '胜利突围', '齐心协力', '棋差一招', '绝境逢生']],
  ['第十二章', ['风卷残云', '全军出击', '城外初战', '城头激战', '稳守后方', '死亡使者', '城墙攻防战1', '城墙攻防战2', '巨兽恩佐斯', '追击战1', '追击战2', '凤凰战舰']],
  ['第十三章', ['珍惜矿洞', '危险临近', '绿色魔影', '艰难前进', '孤军深入', '赤色风暴', '急速支援', '团团围困', '破敌突围', '强攻大门上', '强攻大门下', '紫色闪电', '快速通过', '摧毁核心', '第五统领', '最后攻击', '矿洞大战', '决战镇压者']],
  ['第十四章', ['超级武器', '陨落的基地', '愤怒复仇', '卷土重来', '坚守待援', '击破攻城者', '源源不断', '抢占要地', '截断援兵', '乘势进攻', '击杀信使', '击破章鱼上校', '总攻开始', '遭遇援军', '击杀监军', '误入雷区', '杀出重围', '决战火焰', '围城战上', '围城战下', '击败守门人', '切断支援', '横扫战场', '摧毁锻炉', '进入通道', '生死绝境', '狭路相逢', '进攻研究所', '截取资料', '击杀看守者', '作战中心', '剑盾卫士', '剑盾队长', '势如破竹', '负隅顽抗', '胜利在望', '突袭作战', '强行侦查', '排除阴影', '攻占大厅上', '攻占大厅中', '攻占大厅下']],
];

export const FREE_HEART_LEVELS = (() => {
  const out = [];
  for (const [chapter, names] of FREE_HEART_CHAPTERS) {
    names.forEach((name, pos) => {
      const index = out.length;
      const pack = index < P1_LEVEL_COUNT ? 'p1' : 'p2';
      out.push({
        index,
        chapter,
        section: chapter === '序章' ? 0 : pos + 1,
        name,
        pack,
        packName: pack === 'p1' ? '自由之心' : '月球危机',
        packIndex: pack === 'p1' ? index : index - P1_LEVEL_COUNT,
      });
    });
  }
  return out;
})();

export const STORY_LEVELS = FREE_HEART_LEVELS;

export function storyLevelScoreKey(levelOrIndex, diff = 0) {
  const lv = typeof levelOrIndex === 'number' ? STORY_LEVELS[levelOrIndex] : levelOrIndex;
  if (!lv) throw new Error('未知关卡索引');
  const d = Math.max(0, Math.min(3, Math.trunc(Number(diff) || 0)));
  if (lv.pack === 'p1') return `p1_${d}_${lv.packIndex}`;
  if (lv.pack === 'p2') return `p2_${d}_${lv.packIndex + P2_SCORE_OFFSET}`;
  throw new Error('未知战役所属关卡');
}

export function repairDenseArray(value) {
  if (Array.isArray(value)) return value;
  const result = [];
  if (value && typeof value === 'object') {
    if (Array.isArray(value.$dense)) result.push(...value.$dense);
    for (const [k, item] of Object.entries(value)) {
      if (k !== '$dense' && /^\d+$/.test(k)) result[Number(k)] = item;
    }
  }
  return result;
}

export function normalizeAMFArrayMaps(value, depth = 0) {
  if (depth > 64 || value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = normalizeAMFArrayMaps(value[i], depth + 1);
    return value;
  }
  if (Array.isArray(value.$dense)) {
    const keys = Object.keys(value).filter(k => k !== '$dense');
    const allNumeric = keys.every(k => /^\d+$/.test(k));
    if (allNumeric) {
      let maxIndex = value.$dense.length - 1;
      for (const k of keys) {
        const idx = Number(k);
        if (idx > maxIndex) maxIndex = idx;
      }
      const arr = new Array(maxIndex + 1).fill(null);
      for (let i = 0; i < value.$dense.length; i++) arr[i] = normalizeAMFArrayMaps(value.$dense[i], depth + 1);
      for (const k of keys) arr[Number(k)] = normalizeAMFArrayMaps(value[k], depth + 1);
      return arr;
    }
  }
  for (const k of Object.keys(value)) {
    value[k] = normalizeAMFArrayMaps(value[k], depth + 1);
  }
  return value;
}

export function normalizeCurrencyMirrors(root) {
  if (!root || typeof root !== 'object' || !Array.isArray(root.localSlots)) return;
  for (let i = 0; i < 8; i++) {
    const slot = root.localSlots[i];
    if (!slot || typeof slot !== 'object' || !slot.data || typeof slot.data !== 'object') continue;
    const d = slot.data;
    if (Object.prototype.hasOwnProperty.call(d, 'GCoin')) d.GCoin2 = d.GCoin;
    if (Object.prototype.hasOwnProperty.call(d, 'MCoin')) d.MCoin2 = d.MCoin;
    if (Object.prototype.hasOwnProperty.call(d, 'level')) d.level2 = d.level;
    slot.index = i;
    if (typeof d.playerName === 'string' && d.playerName.trim()) {
      const lv = Number.isFinite(Number(d.level)) ? Math.max(0, Math.floor(Number(d.level))) : 0;
      slot.title = `${d.playerName.trim()}_${lv}`;
    }
  }
}

export function validateCarLevelLimits(value, depth = 0) {
  if (depth > 64 || !value || typeof value !== 'object') return;
  if (value.carItems && typeof value.carItems === 'object') {
    const cars = [
      ...repairDenseArray(value.carItems.equArr),
      ...repairDenseArray(value.carItems.arr),
    ];
    for (const car of cars) {
      if (!car || typeof car !== 'object') continue;
      const name = String(car.cnName || car.name || car.baseLabel || '未命名战车');
      for (const field of ['levelOverride', 'affixLevel']) {
        if (Object.prototype.hasOwnProperty.call(car, field) && car[field] != null) {
          const n = Number(car[field]);
          if (!Number.isFinite(n) || n < 0 || n > 210 || Math.trunc(n) !== n) {
            throw new Error(`战车「${name}」的 ${field} 必须是 0～210 的整数`);
          }
        }
      }
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) validateCarLevelLimits(item, depth + 1);
  } else {
    for (const v of Object.values(value)) validateCarLevelLimits(v, depth + 1);
  }
}

export function validateEditorValue(value, depth = 0) {
  if (depth > 64) throw new Error('存档嵌套层级超过 64 层');
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (value.length > 1024 * 1024) throw new Error('单个字符串长度超过 1 MB');
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('数值不能是 NaN 或 Infinity');
    if (Math.abs(value) > 9007199254740991) throw new Error('数值超出安全范围，可能导致存档精度损坏');
    return;
  }
  if (value instanceof Uint8Array) return;
  if (Array.isArray(value)) {
    if (value.length > 1000000) throw new Error('数组长度过大');
    for (const item of value) validateEditorValue(item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) validateEditorValue(v, depth + 1);
  }
}

export async function loadEditableSave(saveManager) {
  const bytes = await saveManager.getPrimaryBytes();
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, error: '当前还没有可编辑的存档。请先进入游戏完成新手教程并保存一次，或在「存档」弹窗中导入端游 game_save.bin。' };
  }
  const decoded = await decodeSaveContainer(bytes);
  if (!decoded.ok) return { ok: false, error: decoded.error };
  const root = normalizeAMFArrayMaps(normalizeToV2Container(decoded));
  const summary = await inspectSaveBytes(bytes);
  if (!summary.ok || summary.activeRoleCount === 0) {
    return { ok: false, error: '当前存档还没有有效角色，请先进入游戏创建角色并存档，或导入已有存档。' };
  }
  return {
    ok: true,
    root,
    summary,
    sha256: summary.sha256,
    size: bytes.byteLength,
  };
}

export function validatePlayerLevelLimits(root) {
  if (!root || typeof root !== 'object' || !Array.isArray(root.localSlots)) return;
  for (let i = 0; i < 8; i++) {
    const slot = root.localSlots[i];
    if (!slot || typeof slot !== 'object' || !slot.data || typeof slot.data !== 'object') continue;
    if (Object.prototype.hasOwnProperty.call(slot.data, 'level') && slot.data.level != null) {
      const stored = Number(slot.data.level);
      if (!Number.isInteger(stored) || stored < 0 || stored > PLAYER_MAX_LEVEL - 1) {
        const displayNo = String(rawIndexToDisplaySlot(i)).padStart(2, '0');
        throw new Error(
          `槽位 ${displayNo} 的人物等级超出合法上限：显示等级必须是 1～${PLAYER_MAX_LEVEL} 级（底层值 0～${PLAYER_MAX_LEVEL - 1}），已拒绝写入以防坏档`,
        );
      }
    }
  }
}

export async function commitEditableSave(saveManager, root, { expectedSha256 = null, label = 'modifier' } = {}) {
  const normalized = normalizeAMFArrayMaps(root);
  normalizeCurrencyMirrors(normalized);
  validatePlayerLevelLimits(normalized);
  validateCarLevelLimits(normalized);
  validateEditorValue(normalized);
  const encoded = await encodeSavePayload(normalized);
  return saveManager.saveModifiedBytes(encoded, { expectedSha256, label });
}

export function rankRequirement(level) {
  const rank = Math.max(1, level);
  if (level >= 24) return 600000;
  if (level >= 19) return 500000;
  if (level >= 15) return 400000;
  if (level >= 14) return 300000;
  return rank * rank * 500;
}

export function cumulativeRankMerit(level, current) {
  let total = 0;
  for (let i = 0; i < level; i++) total += rankRequirement(i);
  return total + current;
}

export function applyRankToSlotData(data, rankLevel, currentMerit) {
  const lv = Math.max(0, Math.min(RANK_NAMES.length - 1, Math.trunc(Number(rankLevel) || 0)));
  const max = rankRequirement(lv);
  const merit = Math.max(0, Math.min(max, Math.trunc(Number(currentMerit) || 0)));
  data.rankLevel = lv;
  data.playerRank = RANK_NAMES[lv];
  data.achieve = merit;
  data.allAchieve = cumulativeRankMerit(lv, merit);
}

export function getVipRank(data) {
  const nowVip = data && data.vipData && data.vipData.nowVip ? String(data.vipData.nowVip) : '';
  if (/^vipCard_11[1-4]$/.test(nowVip)) return parseInt(nowVip.slice(-1), 10);
  if (nowVip.startsWith('vipCard_1')) {
    const n = parseInt(nowVip.slice(8), 10);
    if (n >= 11 && n <= 14) return n - 10;
  }
  if (/^vipCard_[1-4]$/.test(nowVip)) return parseInt(nowVip.slice(8), 10);
  return 0;
}

export function isVipFollowStory(data) {
  return data?.modVipFollowStory !== false;
}

export function computeStoryVipRank(data) {
  if (!data || typeof data !== 'object') return 0;
  if (data.modAllLevelsPassed) return 4;
  const cleared = detectClearedLevelIndex(data);
  if (cleared >= 52) return 4;
  if (cleared >= 37) return 3;
  if (cleared >= 30) return 2;
  if (cleared >= 13) return 1;
  return 0;
}

export function applyVipRank(data, rank) {
  if (!data.vipData || typeof data.vipData !== 'object') data.vipData = {};
  const vip = data.vipData;
  if (typeof vip.giftGetB !== 'boolean') vip.giftGetB = false;
  if (typeof vip.experienceTime !== 'number') vip.experienceTime = -100;
  const isFollow = rank === 'follow' || Number(rank) < 0;
  data.modVipFollowStory = isFollow;
  const resolved = isFollow ? computeStoryVipRank(data) : Number(rank);
  const r = Math.max(0, Math.min(4, Math.trunc(resolved || 0)));
  if (r <= 0) {
    vip.nowVip = '';
    vip.durationTime = '';
    vip.buffGetB = false;
    vip.buffTime = 0;
    vip.experienceTime = -100;
  } else {
    vip.nowVip = `vipCard_${10 + r}`;
    vip.durationTime = '';
    vip.buffGetB = true;
    vip.buffTime = -100;
    vip.experienceTime = -100;
  }
  data.growVip = r > 0;
  return vip.nowVip;
}

export function applySpecialFeatureFlags(data, flagValues, vipRank) {
  for (const [key] of SPECIAL_FEATURE_FLAGS) {
    if (Object.prototype.hasOwnProperty.call(flagValues, key)) {
      data[key] = Boolean(flagValues[key]);
    }
  }
  if (data.modUnlockAll || data.modAllLevelsPassed) {
    data.modUnlockPrologue = true;
  }
  applyVipRank(data, vipRank);
  if (data.challengeTaskData) {
    data.challengeTaskData.readyAt = repairDenseArray(data.challengeTaskData.readyAt);
    data.challengeTaskData.failArr = repairDenseArray(data.challengeTaskData.failArr);
    data.challengeTaskData.taskReadyAt = repairDenseArray(data.challengeTaskData.taskReadyAt);
  }
  if (data.collectTaskData) {
    data.collectTaskData.readyAt = repairDenseArray(data.collectTaskData.readyAt);
    data.collectTaskData.taskReadyAt = repairDenseArray(data.collectTaskData.taskReadyAt);
  }
  if (data.taskData) {
    data.taskData.slotReadyAt = repairDenseArray(data.taskData.slotReadyAt);
    data.taskData.normalCardReadyAt = repairDenseArray(data.taskData.normalCardReadyAt);
  }
  if (data.modNoTaskCooldown) {
    if (data.challengeTaskData) data.challengeTaskData.taskReadyAt = [];
    if (data.collectTaskData) data.collectTaskData.taskReadyAt = [];
    if (data.taskData) data.taskData.slotReadyAt = [0, 0, 0, 0, 0];
  }
  if (data.modNoExtraCooldown) {
    if (data.extraData) data.extraData.cooldownReadyAt = repairDenseArray(data.extraData.cooldownReadyAt).map(() => 0);
    if (data.weekExtraData) {
      for (const item of repairDenseArray(data.weekExtraData.arr)) {
        if (item && typeof item === 'object') item.readyAt = 0;
      }
    }
    if (data.specialExtraData) data.specialExtraData.readyAt = repairDenseArray(data.specialExtraData.readyAt).map(() => 0);
    if (data.challengeTaskData) data.challengeTaskData.taskReadyAt = [];
  }
}

export function freeHeartLabel(lv) {
  if (!lv) return '未开始';
  const packName = lv.packName || '自由之心';
  return lv.chapter === '序章' ? `${packName} · 序章 ${lv.name}` : `${packName} · ${lv.chapter} ${lv.section}-${lv.name}`;
}

export function detectClearedLevelIndex(data) {
  const scoreObj = data?.newLevelData?.scoreObj;
  const entries = scoreObj && typeof scoreObj === 'object' ? Object.entries(scoreObj) : [];
  let best = -1;
  for (const [k, rawV] of entries) {
    const score = Number(rawV);
    if (!Number.isFinite(score) || score < 0) continue;
    let m = /^p1_0_(\d+)$/.exec(k);
    if (m) {
      const lv = Number(m[1]);
      if (lv >= 0 && lv < P1_LEVEL_COUNT && lv > best) best = lv;
      continue;
    }
    m = /^p2_0_(\d+)$/.exec(k);
    if (m) {
      const rawLv = Number(m[1]);
      if (rawLv >= P2_SCORE_OFFSET && rawLv < P2_SCORE_OFFSET + P2_LEVEL_COUNT) {
        const unified = P1_LEVEL_COUNT + (rawLv - P2_SCORE_OFFSET);
        if (unified > best) best = unified;
      }
    }
  }
  if (best >= 0) return best;
  if (entries.length === 0 && data?.newLevelData) {
    const nld = data.newLevelData;
    const p2Lock = Math.trunc(Number(nld.p2?.lockNum || 0));
    if (p2Lock >= 2) {
      const p2Cleared = p2Lock >= P2_LEVEL_COUNT ? P2_LEVEL_COUNT - 1 : p2Lock - 2;
      return P1_LEVEL_COUNT + Math.max(0, Math.min(P2_LEVEL_COUNT - 1, p2Cleared));
    }
    const p1Lock = Math.trunc(Number(nld.p1?.lockNum || 0));
    if (p1Lock >= 2) {
      const p1Cleared = p1Lock >= P1_LEVEL_COUNT ? P1_LEVEL_COUNT - 1 : p1Lock - 2;
      return Math.max(-1, Math.min(P1_LEVEL_COUNT - 1, p1Cleared));
    }
  }
  return -1;
}

export function applyStoryProgressToLevel(data, clearedIndex, options = {}) {
  if (!data || typeof data !== 'object') throw new Error('存档数据无效');
  const idx = Number(clearedIndex);
  if (!Number.isInteger(idx) || idx < -1 || idx > STORY_LEVELS.length - 1) {
    throw new Error('未知关卡进度');
  }
  const hasExplicitFollow = Boolean(options && typeof options === 'object' && Object.prototype.hasOwnProperty.call(options, 'followVip'));
  const followVip = hasExplicitFollow ? Boolean(options.followVip) : isVipFollowStory(data);

  if (!data.newLevelData || typeof data.newLevelData !== 'object') {
    data.newLevelData = {
      levelPack: 'p1',
      p1: { levelsMax: P1_LEVEL_COUNT, lockNum: 1 },
      p2: { levelsMax: P2_LEVEL_COUNT, lockNum: 0 },
      scoreObj: {},
    };
  }
  const nld = data.newLevelData;
  if (!nld.p1 || typeof nld.p1 !== 'object') nld.p1 = { levelsMax: P1_LEVEL_COUNT, lockNum: 1 };
  if (!nld.p2 || typeof nld.p2 !== 'object') nld.p2 = { levelsMax: P2_LEVEL_COUNT, lockNum: 0 };
  nld.p1.levelsMax = P1_LEVEL_COUNT;
  nld.p2.levelsMax = P2_LEVEL_COUNT;
  if (!nld.scoreObj || typeof nld.scoreObj !== 'object') nld.scoreObj = {};

  const keptOther = {};
  const byDiff = [new Map(), new Map(), new Map(), new Map()];
  for (const [key, rawV] of Object.entries(nld.scoreObj)) {
    const score = Number(rawV);
    let m = /^p1_(\d+)_(\d+)$/.exec(key);
    if (m) {
      const d = Number(m[1]);
      const lv = Number(m[2]);
      if (d >= 0 && d <= 3 && lv >= 0 && lv < P1_LEVEL_COUNT && Number.isFinite(score) && score >= 0) {
        byDiff[d].set(lv, score);
      }
      continue;
    }
    m = /^p2_(\d+)_(\d+)$/.exec(key);
    if (m) {
      const d = Number(m[1]);
      const rawLv = Number(m[2]);
      if (
        d >= 0 &&
        d <= 3 &&
        rawLv >= P2_SCORE_OFFSET &&
        rawLv < P2_SCORE_OFFSET + P2_LEVEL_COUNT &&
        Number.isFinite(score) &&
        score >= 0
      ) {
        byDiff[d].set(P1_LEVEL_COUNT + (rawLv - P2_SCORE_OFFSET), score);
      }
      continue;
    }
    keptOther[key] = rawV;
  }

  // 四难度共用同一解锁线：普通难度写入 0..idx，同时四难度一律裁掉 > idx 的记录（<= idx 高难度星级原样保留）。
  for (let d = 0; d <= 3; d++) {
    const map = byDiff[d];
    for (const u of [...map.keys()]) {
      if (u > idx) map.delete(u);
    }
  }
  const normalMap = byDiff[0];
  for (let u = 0; u <= idx; u++) {
    if (!normalMap.has(u)) normalMap.set(u, u === 0 ? 1 : 10050);
  }

  const scoreObj = { ...keptOther };
  for (let d = 0; d <= 3; d++) {
    for (const [u, score] of byDiff[d]) {
      scoreObj[storyLevelScoreKey(u, d)] = score;
    }
  }
  nld.scoreObj = scoreObj;

  if (idx < 0) {
    nld.p1.lockNum = 1;
    nld.p2.lockNum = 0;
    nld.levelPack = 'p1';
  } else if (idx < P1_LEVEL_COUNT) {
    nld.p1.lockNum = Math.min(P1_LEVEL_COUNT, idx + 2);
    nld.p2.lockNum = nld.p1.lockNum >= 67 ? 1 : 0;
    nld.levelPack = 'p1';
  } else {
    const p2Cleared = idx - P1_LEVEL_COUNT;
    nld.p1.lockNum = P1_LEVEL_COUNT;
    nld.p2.lockNum = Math.min(P2_LEVEL_COUNT, p2Cleared + 2);
    nld.levelPack = 'p2';
  }

  if (Array.isArray(data.levelsLock)) data.levelsLock = [1, 0, 0, 0, 0];
  data.modUnlockAll = false;
  data.modAllLevelsPassed = false;

  if (followVip) {
    applyVipRank(data, -1);
  } else if (hasExplicitFollow) {
    data.modVipFollowStory = false;
  }

  const label = idx >= 0 && STORY_LEVELS[idx] ? freeHeartLabel(STORY_LEVELS[idx]) : '未开始（仅解锁第一关）';
  return {
    label,
    index: idx,
    p1LockNum: nld.p1.lockNum,
    p2LockNum: nld.p2.lockNum,
    vipFollow: Boolean(data.modVipFollowStory),
    vipRank: getVipRank(data),
  };
}

export function countSpecialCard(data, cardName) {
  const arr = repairDenseArray(data?.propsItems?.arr);
  const found = arr.find(x => x && x.name === cardName);
  return found ? Number(found.nowNum || 0) : 0;
}

export function adjustSpecialCard(data, cardName, delta) {
  const props = data?.propsItems;
  if (!props || typeof props !== 'object') throw new Error('该存档的道具背包数据不完整');
  props.arr = repairDenseArray(props.arr);
  const idx = props.arr.findIndex(x => x && x.name === cardName);
  const meta =
    cardName === 'research_upgrade_card'
      ? { cnName: '研发升级卡', imgLabel: 'itemsUI/achieve_card_3' }
      : { cnName: '精英副本挑战卡', imgLabel: 'itemsUI/turntable_14' };

  if (delta < 0) {
    if (idx < 0) throw new Error(`该存档目前没有${meta.cnName}`);
    props.arr[idx].nowNum = Number(props.arr[idx].nowNum || 0) + delta;
    if (props.arr[idx].nowNum <= 0) props.arr.splice(idx, 1);
    return countSpecialCard(data, cardName);
  }

  if (idx >= 0) {
    props.arr[idx].nowNum = Number(props.arr[idx].nowNum || 0) + delta;
  } else {
    const max = Number(props.bagMaxNum || 100);
    if (props.arr.length >= max) throw new Error('道具背包已满，请先腾出一个格子');
    const used = new Set(props.arr.map(x => Number(x && x.site)));
    let site = 0;
    while (site < max && used.has(site)) site++;
    props.lastID = Number(props.lastID || 0) + 1;
    props.arr.push({
      addArr: [],
      affixLevel: 0,
      buyDate: '',
      cnName: meta.cnName,
      define: {},
      exploreIndex: -1,
      id: String(props.lastID),
      imgLabel: meta.imgLabel,
      name: cardName,
      newB: true,
      nowNum: delta,
      site,
      type: 'card',
    });
  }
  return countSpecialCard(data, cardName);
}

function findFreeBagSite(group) {
  if (!group || typeof group !== 'object') throw new Error('对应装备背包数据不完整');
  group.arr = repairDenseArray(group.arr);
  const max = Number(group.bagMaxNum || 0);
  if (max > 0 && group.arr.length >= max) throw new Error('对应装备背包已满，请先在游戏内腾出一个格子');
  const used = new Set(group.arr.map(x => Number(x && x.site)));
  const limit = max > 0 ? max : group.arr.length + 10;
  for (let i = 0; i < limit; i++) {
    if (!used.has(i)) return i;
  }
  return group.arr.length;
}

export function addCustomCarToSlot(data, carId) {
  const entry = CUSTOM_CARS.find(([id]) => id === carId);
  if (!entry) throw new Error('未知定制战车');
  const [id, name] = entry;
  const group = data.carItems;
  if (!group) throw new Error('车身背包数据不完整');
  const existing = [...repairDenseArray(group.arr), ...repairDenseArray(group.equArr)];
  if (existing.some(x => x && x.baseLabel === id)) {
    throw new Error(`「${name}」已经在该角色存档中，不能重复加入`);
  }
  const site = findFreeBagSite(group);
  group.lastID = Number(group.lastID || 0) + 1;
  group.arr.push({
    affixLevel: 0,
    baseLabel: id,
    buyDate: '',
    cnName: name,
    color: 'white',
    defenceType: 'mixed',
    exploreIndex: -1,
    extraObj: {},
    id: String(group.lastID),
    imgLabel: `car/${id}_items`,
    name: id,
    newB: true,
    site,
    strengthenNum: 0,
    type: 'car',
    upgradeNum: 0,
  });
  return name;
}

export function addCustomWeaponToSlot(data, weaponIndex) {
  const entry = CUSTOM_WEAPONS[Number(weaponIndex)];
  if (!entry) throw new Error('未知定制武器');
  const [bag, id, rawName] = entry;
  const name = rawName.replace('（副武器）', '');
  const group = data[bag];
  if (!group) throw new Error('对应武器背包数据不完整');
  const base = `${id}_lv1`;
  const existing = [...repairDenseArray(group.arr), ...repairDenseArray(group.equArr)];
  if (existing.some(x => x && x.baseLabel === base)) {
    throw new Error(`「${name}」已经在该角色存档中，不能重复加入`);
  }
  const site = findFreeBagSite(group);
  group.lastID = Number(group.lastID || 0) + 1;
  group.arr.push({
    add: {},
    addSelf: {},
    baseEnergy: 0,
    baseEnergyRate: 0,
    baseLabel: base,
    buyDate: '',
    chipHole: {},
    cnName: name,
    color: 0,
    define: null,
    dpsHurt: 0,
    exploreIndex: -1,
    holeArr: [],
    id: String(group.lastID),
    imgLabel: `${bag === 'subItems' ? 'sub/' : 'arms/'}${id}_lv1`,
    maxEnergy: 0,
    maxEnergyRate: 0,
    maxHoleNum: 4,
    name,
    newB: true,
    nowEnergy: 0,
    nowHoleNum: 0,
    site,
    strengLevel: 0,
    type: 'arms',
    type2: 'arms',
  });
  return { name, bagLabel: bag === 'subItems' ? '副武器背包' : '主武器背包' };
}

export function listEditableCars(data) {
  const g = data?.carItems || {};
  return [...repairDenseArray(g.equArr), ...repairDenseArray(g.arr)].filter(x => x && x.type === 'car' && !x.skinB);
}

export function carAffixRange(name, level) {
  const lv = Math.max(1, Math.min(210, Math.trunc(Number(level) || 1)));
  const band = Math.min(20, Math.floor(Math.min(lv, 209) / 10));
  if (name === 'allAdd') return [Number((0.01 + 0.02 * band).toFixed(3)), Number((0.05 + 0.02 * band).toFixed(3))];
  if (['attackAdd', 'subAdd', 'lifeAdd', 'defence_mul', 'life_max'].includes(name)) {
    return [Number((0.06 + 0.04 * band).toFixed(3)), Number((0.1 + 0.04 * band).toFixed(3))];
  }
  const defence = [
    [15, 128], [143, 271], [286, 414], [428, 557], [571, 700], [714, 843], [857, 986],
    [1000, 1128], [1143, 1281], [1286, 1414], [1428, 1557], [1571, 1700], [1714, 1843],
    ...CAR_LATE_DEFENCE,
  ];
  const life = [
    [40, 573], [700, 2440], [2700, 5640], [6033, 10173], [10700, 16040], [16700, 23240],
    [24033, 31773], [32700, 41640], [42700, 52840], [54033, 65373], [66700, 79240],
    [80700, 94440], [96033, 110973],
    ...CAR_LATE_LIFE,
  ];
  return (name === 'defence_max' ? defence : name === 'life_value' ? life : null)?.[band] || null;
}

export function applyCarForge(car, { vehicleLevel, quality, armor, affixes }) {
  const vLv = Number(vehicleLevel);
  if (!Number.isInteger(vLv) || vLv < 1 || vLv > 210) throw new Error('战车等级必须是 1～210 的整数');
  const q = CAR_QUALITIES[quality];
  if (!q) throw new Error('战车品质无效');
  if (!CAR_ARMORS[armor]) throw new Error('装甲元素无效');
  if (affixes.length < q[2] || affixes.length > q[3]) {
    throw new Error(`${q[0]}品质必须拥有 ${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`} 条词条`);
  }
  const extra = {};
  const seen = new Set();
  for (const row of affixes) {
    const name = row.name;
    const val = Number(row.value);
    const range = carAffixRange(name, vLv);
    if (!CAR_AFFIXES.some(x => x[0] === name) || seen.has(name)) {
      throw new Error(`战车词条无效或重复：${name}`);
    }
    if (!Number.isFinite(val) || !range || val < range[0] - 1e-9 || val > range[1] + 1e-9) {
      const cn = (CAR_AFFIXES.find(x => x[0] === name) || [name, name])[1];
      throw new Error(`词条「${cn}」必须在 ${range ? `${range[0]} ～ ${range[1]}` : '合法范围'} 之间`);
    }
    seen.add(name);
    extra[name] = Math.round(val * 1000) / 1000;
  }
  car.levelOverride = vLv;
  car.affixLevel = vLv;
  car.color = quality;
  car.defenceType = armor;
  car.extraObj = extra;
  return `${String(car.cnName || car.name || car.baseLabel)}（战车 ${vLv} 级 · ${q[0]}品质 · ${affixes.length} 词条）`;
}

export function listEditableChips(data) {
  return repairDenseArray(data?.materialsItems?.arr).filter(x => x && x.type === 'chip');
}

export function isPurpleChip(chip) {
  return Boolean(chip && String(chip.name || '').includes('purple_chip'));
}

export function chipAffixCap(chip) {
  return isPurpleChip(chip) ? 7 : (CHIP_CAPS[String(chip?.name || '')] || Math.max(1, repairDenseArray(chip?.addArr).length));
}

export function purpleGrowthLevel(level) {
  return Math.max(10, Math.min(50, 10 + Math.floor(((level - 90) * 2) / 3)));
}

export function chipAllowedNames(chip, level) {
  return isPurpleChip(chip)
    ? PURPLE_COMBAT_AFFIXES
    : CHIP_AFFIXES.map(x => x[0]).filter(n => level >= 50 || !n.endsWith('Add'));
}

function chipConfiguredRange(name, actualLevel) {
  if (['energy_max', 'energy_rate'].includes(name)) {
    if (actualLevel <= 11) return [0.06, 0.1];
    if (actualLevel <= 21) return [0.11, 0.15];
    if (actualLevel <= 31) return [0.16, 0.2];
    if (actualLevel <= 41) return [0.21, 0.25];
    if (actualLevel <= 51) return [0.26, 0.3];
    if (actualLevel <= 61) return [0.31, 0.35];
    if (actualLevel <= 71) return [0.36, 0.4];
    if (actualLevel <= 81) return [0.41, 0.45];
    if (actualLevel <= 91) return [0.46, 0.5];
    if (actualLevel <= 101) return [0.51, 0.55];
    if (actualLevel <= 111) return [0.56, 0.6];
    if (actualLevel <= 121) return [0.61, 0.65];
    if (actualLevel <= 131) return [0.66, 0.7];
    if (actualLevel <= 141) return [0.71, 0.75];
    return [0.71, 0.8];
  }
  if (['allAdd', 'lifeAdd', 'attackAdd', 'subAdd', 'defenceAdd'].includes(name)) {
    if (actualLevel <= 71) return [0.01, 0.03];
    if (actualLevel <= 81) return [0.04, 0.06];
    if (actualLevel <= 91) return [0.07, 0.08];
    if (actualLevel <= 101) return [0.09, 0.1];
    if (actualLevel <= 111) return [0.11, 0.12];
    if (actualLevel <= 131) return [0.13, 0.14];
    if (actualLevel <= 141) return [0.15, 0.16];
    return [0.15, 0.18];
  }
  const rows = CHIP_RANGE_TABLES[name];
  if (!rows) return null;
  const row = rows.find(r => actualLevel < r[0]) || rows[rows.length - 1];
  return [row[1], row[2]];
}

function chipTruncate(value, digits) {
  const scale = 10 ** digits;
  return Math.floor((value + 1e-12) * scale) / scale;
}

function chipStoredEndpoint(value, mode, upper = false) {
  const v = upper ? value - 1e-9 : value;
  if (mode === 'int') return Math.floor(v);
  if (mode === 'per2') return chipTruncate(v, 2);
  if (mode === 'per3') return v >= 100 ? Math.floor(v) : v >= 1 ? chipTruncate(v, 1) : chipTruncate(v, 3);
  return chipTruncate(v, 3);
}

export function chipValueRange(name, level) {
  const zeroBased = Math.max(0, Math.trunc(Number(level) || 1) - 1);
  const energy = ['energy_max', 'energy_rate'].includes(name);
  const randomLow = zeroBased <= 1 ? zeroBased + 1 : Math.max(1, zeroBased - 4) + 1;
  const randomHigh = zeroBased <= 1 ? zeroBased + 1 : zeroBased;
  const low = randomLow + (energy ? 0 : 1);
  const high = randomHigh + (energy ? 0 : 1);
  const lowRange = chipConfiguredRange(name, low);
  const highRange = chipConfiguredRange(name, high);
  if (!lowRange || !highRange) return null;
  const mode = CHIP_RANGE_MODES[name] || (energy ? 'per3' : 'raw3');
  return [chipStoredEndpoint(lowRange[0], mode), chipStoredEndpoint(highRange[1], mode, true)];
}

export const PLAYER_MAX_LEVEL = 150;
export const CHIP_MAX_LEVEL = 156;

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

// TextWay 5 位字符编码（对齐 decompiled/gamefile/scripts/data/TextWay.as）。
export function encodeTextWayCode(str) {
  const s = String(str ?? '');
  let out = '';
  for (const ch of s) {
    out += String(ch.charCodeAt(0)).padStart(5, '0');
  }
  return out;
}

export function decodeTextWayCode(code) {
  if (code === null || code === undefined) return '';
  if (typeof code === 'number') return Number.isFinite(code) ? String(Math.trunc(code)) : '';
  const raw = String(code);
  if (!raw) return '';
  // 兼容未编码的纯数字（例如旧数据或外部直接写入的 "5"）。
  if (!/^\d+$/.test(raw) || raw.length % 5 !== 0) return raw;
  let out = '';
  for (let i = 0; i < raw.length; i += 5) {
    const n = parseInt(raw.slice(i, i + 5), 10);
    if (!Number.isFinite(n)) return raw;
    out += String.fromCharCode(n);
  }
  return out;
}

export function readPlayerSkillsAndTrains(data) {
  const player =
    data && typeof data === 'object' && data.playerData && typeof data.playerData === 'object'
      ? data.playerData
      : {};
  const skillArr = repairDenseArray(player.skillArr);
  const skills = {};
  for (const meta of PLAYER_SKILLS) {
    const lv = Number(decodeTextWayCode(skillArr[meta.index]));
    skills[meta.key] = Number.isFinite(lv) ? Math.max(0, Math.min(meta.max, Math.trunc(lv))) : 0;
  }
  const trains = {};
  for (const meta of PLAYER_TRAINS) {
    const lv = Number(player[meta.key]?.level);
    trains[meta.key] = Number.isFinite(lv) ? Math.max(0, Math.min(meta.max, Math.trunc(lv))) : 0;
  }
  return { skills, trains };
}

function resolveSkillOrTrainLevel(raw, label, max) {
  if (raw === '' || raw === null || raw === undefined || typeof raw === 'boolean') {
    throw new Error(`${label}等级必须是 0～${max} 的整数`);
  }
  const lv = Number(raw);
  if (!Number.isInteger(lv) || lv < 0 || lv > max) {
    throw new Error(`${label}等级必须是 0～${max} 的整数`);
  }
  return lv;
}

function pickSkillOrTrainInput(source, meta, index) {
  if (Array.isArray(source)) return source[index];
  if (source && typeof source === 'object') {
    if (Object.prototype.hasOwnProperty.call(source, meta.key)) return source[meta.key];
    if (Object.prototype.hasOwnProperty.call(source, meta.index)) return source[meta.index];
  }
  return undefined;
}

export function applyPlayerSkillsAndTrains(data, { skills, trains } = {}) {
  if (!data || typeof data !== 'object') throw new Error('存档数据无效');
  const skillLevels = new Map();
  for (const meta of PLAYER_SKILLS) {
    const raw = pickSkillOrTrainInput(skills, meta, meta.index);
    skillLevels.set(meta.key, resolveSkillOrTrainLevel(raw, `技能「${meta.name}」`, meta.max));
  }
  const trainLevels = new Map();
  PLAYER_TRAINS.forEach((meta, index) => {
    const raw = pickSkillOrTrainInput(trains, meta, index);
    trainLevels.set(meta.key, resolveSkillOrTrainLevel(raw, `训练「${meta.name}」`, meta.max));
  });

  if (!data.playerData || typeof data.playerData !== 'object') data.playerData = {};
  const player = data.playerData;
  const existing = repairDenseArray(player.skillArr);
  const skillArr = [];
  for (let i = 0; i < 5; i++) skillArr[i] = existing[i];
  for (const meta of PLAYER_SKILLS) {
    skillArr[meta.index] = encodeTextWayCode(String(skillLevels.get(meta.key)));
  }
  player.skillArr = skillArr;

  for (const meta of PLAYER_TRAINS) {
    const lv = trainLevels.get(meta.key);
    if (!player[meta.key] || typeof player[meta.key] !== 'object') player[meta.key] = {};
    player[meta.key].level = lv;
    player[meta.key]._value = 74 * lv;
  }
  return {
    skills: { ...Object.fromEntries(skillLevels) },
    trains: { ...Object.fromEntries(trainLevels) },
  };
}

export function applyChipForge(chip, { level, affixes }) {
  const lv = Number(level);
  if (!Number.isInteger(lv) || lv < 1 || lv > CHIP_MAX_LEVEL) {
    throw new Error(`芯片等级必须是 1～${CHIP_MAX_LEVEL} 的整数（原版满级人物自然产出上限为 156 级）`);
  }
  const cap = chipAffixCap(chip);
  if (affixes.length > cap) throw new Error(`词条数量超过上限（最多 ${cap} 条）`);
  if (isPurpleChip(chip) && affixes.length !== PURPLE_COMBAT_AFFIXES.length) {
    throw new Error('紫色芯片必须保留完整的 7 个固定战斗词条槽位');
  }
  const allowed = chipAllowedNames(chip, lv);
  const seen = new Set();
  const addArr = [];
  for (const row of affixes) {
    const name = row.name;
    const val = Number(row.value);
    if (!allowed.includes(name)) throw new Error(`词条「${name}」在当前芯片或等级下不可用`);
    if (seen.has(name)) throw new Error(`同一芯片不能出现重复词条：${name}`);
    seen.add(name);
    const range = chipValueRange(name, lv);
    if (!Number.isFinite(val) || !range || val < range[0] - 1e-9 || val > range[1] + 1e-9) {
      const cn = (CHIP_AFFIXES.find(x => x[0] === name) || [name, name])[1];
      throw new Error(`词条「${cn}」必须在 ${range ? `${range[0]} ～ ${range[1]}` : '合法范围'} 之间`);
    }
    addArr.push(`${name}:${Math.round(val * 1000) / 1000}`);
  }
  if (isPurpleChip(chip) && PURPLE_COMBAT_AFFIXES.some(n => !seen.has(n))) {
    throw new Error('紫色芯片的 7 个战斗词条类型固定，不允许替换或删除');
  }
  chip.affixLevel = lv - 1;
  chip.addArr = addArr;
  return `${String(chip.cnName || chip.name)}（${lv} 级 · ${addArr.length} 条词条）`;
}

// 战车属性为 0 重 roll + 长小数四舍五入清理（对齐 server/car_affix.go）
export function fixZeroCarAffixesInRoot(root) {
  const percentKeys = ['allAdd', 'attackAdd', 'subAdd', 'lifeAdd', 'defence_mul', 'defence_max', 'life_max'];
  const countMap = { white: [0, 0], blue: [2, 4], yellow: [3, 5], orange: [5, 7], green: [7, 7], purple: [7, 7] };
  let rerolled = 0;
  let rounded = 0;

  const roundPct = v => {
    if (v <= 0) return 0;
    const pct = Math.max(1, Math.round(v * 100));
    return pct / 100;
  };
  const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

  for (const slot of root.localSlots || []) {
    if (!slot?.data?.carItems) continue;
    for (const car of listEditableCars(slot.data)) {
      const color = String(car.color || 'white');
      const [minC, maxC] = countMap[color] || [2, 4];
      const extra = car.extraObj && typeof car.extraObj === 'object' ? car.extraObj : null;
      const entries = extra ? Object.entries(extra) : [];
      const allZero = entries.length === 0 || entries.every(([, v]) => !Number(v));

      if (allZero && (entries.length > 0 || minC > 0)) {
        const lv = Math.max(1, Number(car.affixLevel) || (1 + Math.max(0, Number(car.upgradeNum) || 0) * 5));
        car.affixLevel = lv;
        let keys = entries.map(([k]) => k);
        if (!keys.length) {
          const pool = [...percentKeys, 'life_value'].sort(() => Math.random() - 0.5);
          keys = pool.slice(0, Math.min(pool.length, randInt(minC, maxC)));
        }
        const out = {};
        for (const k of keys) {
          if (k === 'life_value') {
            out[k] = randInt(80 * lv, 900 * lv);
          } else {
            const minP = 2 + Math.floor(lv / 2);
            const maxP = Math.max(minP, Math.min(55, 8 + lv * 2));
            out[k] = randInt(minP, maxP) / 100;
          }
        }
        car.extraObj = out;
        rerolled++;
      } else if (extra && entries.length > 0) {
        let changed = false;
        const out = {};
        for (const [k, rawV] of entries) {
          const n = Number(rawV) || 0;
          const nv = percentKeys.includes(k)
            ? roundPct(n)
            : k === 'life_value'
              ? Math.max(0, Math.round(n))
              : Math.round(n * 100) / 100;
          if (Math.abs(n - nv) > 1e-9) changed = true;
          out[k] = nv;
        }
        if (changed) {
          car.extraObj = out;
          rounded++;
        }
      }
    }
  }
  return { rerolled, rounded };
}

export function prepareLivenessForSlot(data) {
  if (!data.livenessData || typeof data.livenessData !== 'object') data.livenessData = {};
  const lv = data.livenessData;
  lv.value = 100;
  lv.taskNumArr = [-1, -1, -1, -1, -1, -1, -1];
  lv.giftGetB = [false, false, false, false, false];
  if (!Object.prototype.hasOwnProperty.call(lv, 'firstGetB')) lv.firstGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'newGiftGetB')) lv.newGiftGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'upgradeGiftGetB')) lv.upgradeGiftGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'boughtArr')) lv.boughtArr = [];
}

export function completeActiveTasksForSlot(data) {
  let n = 0;
  const mark = o => {
    if (!o || typeof o !== 'object') return;
    if (String(o.state || '') === 'ing') {
      o.state = 'complete';
      n++;
      if (Object.prototype.hasOwnProperty.call(o, 'completeNum') && Object.prototype.hasOwnProperty.call(o, 'maxNum')) {
        const mx = Number(o.maxNum || o.getAllNum || 0);
        if (Number.isFinite(mx) && mx > 0) o.completeNum = mx;
      }
      if (Object.prototype.hasOwnProperty.call(o, 'targetNum') && Object.prototype.hasOwnProperty.call(o, 'nowNum')) {
        const tn = Number(o.targetNum || 0);
        if (Number.isFinite(tn) && tn > 0) o.nowNum = tn;
      }
    }
  };
  const walk = arr => {
    for (const x of repairDenseArray(arr)) mark(x);
  };
  if (data.taskData) {
    mark(data.taskData.nowTask);
    walk(data.taskData.task5);
  }
  if (data.challengeTaskData) {
    mark(data.challengeTaskData.nowTask);
    walk(data.challengeTaskData.arr);
    if (data.challengeTaskData.challengeFail) data.challengeTaskData.challengeFail = 'no';
  }
  if (data.collectTaskData) {
    mark(data.collectTaskData.nowTask);
    walk(data.collectTaskData.arr);
    if (data.collectTaskData.nowTask?.state === 'complete' && data.collectTaskData.nowTask.targetNum != null) {
      data.collectTaskData.nowNum = Number(data.collectTaskData.nowTask.targetNum || data.collectTaskData.nowNum || 0);
    }
  }
  if (data.weekTaskData) {
    mark(data.weekTaskData.nowTask);
    walk(data.weekTaskData.arr);
    if (data.weekTaskData.nowTask?.state === 'complete' && data.weekTaskData.nowTask.targetNum != null) {
      data.weekTaskData.nowNum = Number(data.weekTaskData.nowTask.targetNum || data.weekTaskData.nowNum || 0);
    }
  }
  return n;
}

export function getSortedEditableSlots(root) {
  const out = [];
  for (let displayNo = 1; displayNo <= 8; displayNo++) {
    const rawIdx = displaySlotToRawIndex(displayNo);
    const slot = root?.localSlots?.[rawIdx];
    if (slot && typeof slot === 'object' && slot.data) {
      const lv = Number.isFinite(Number(slot.data.level)) ? Math.floor(Number(slot.data.level)) + 1 : 1;
      out.push({
        rawIndex: rawIdx,
        displaySlot: displayNo,
        playerName: String(slot.data.playerName || '未命名角色').trim() || '未命名角色',
        displayLevel: lv,
        slot,
      });
    }
  }
  return out;
}

export { rawIndexToDisplaySlot, displaySlotToRawIndex };
