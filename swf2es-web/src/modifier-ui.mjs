// M3 官方浏览器版修改器内嵌弹窗 UI（6 标签页简洁深色设计，无 iframe、无 alert/confirm）
// 包含：游玩中强制弹窗退回标题界面护栏 + 每次写入前自动备份保护。

import {
  RANK_NAMES,
  CUSTOM_CARS,
  CUSTOM_WEAPONS,
  SPECIAL_FEATURE_FLAGS,
  CHIP_AFFIXES,
  PLAYER_MAX_LEVEL,
  CHIP_MAX_LEVEL,
  PLAYER_SKILLS,
  PLAYER_TRAINS,
  readPlayerSkillsAndTrains,
  applyPlayerSkillsAndTrains,
  CAR_AFFIXES,
  CAR_QUALITIES,
  CAR_ARMORS,
  FREE_HEART_LEVELS,
  STORY_LEVELS,
  repairDenseArray,
  loadEditableSave,
  commitEditableSave,
  applyRankToSlotData,
  getVipRank,
  isVipFollowStory,
  computeStoryVipRank,
  applySpecialFeatureFlags,
  applyVipRank,
  freeHeartLabel,
  detectClearedLevelIndex,
  applyStoryProgressToLevel,
  countSpecialCard,
  adjustSpecialCard,
  addCustomCarToSlot,
  addCustomWeaponToSlot,
  listEditableCars,
  carAffixRange,
  applyCarForge,
  listEditableChips,
  isPurpleChip,
  chipAffixCap,
  purpleGrowthLevel,
  chipAllowedNames,
  chipValueRange,
  applyChipForge,
  fixZeroCarAffixesInRoot,
  prepareLivenessForSlot,
  completeActiveTasksForSlot,
  getSortedEditableSlots,
} from './modifier-engine.mjs';

const MOD_STYLE_ID = 'mwt-modifier-ui-styles';

const QUICK_GROUPS = [
  {
    title: '角色基础',
    fields: [
      ['玩家名称', 'playerName', 'text'],
      ['人物等级（1～150 封顶）', 'level', 'level'],
      ['当前经验', 'nowExp', 'number'],
    ],
  },
  {
    title: '军衔与功勋',
    fields: [
      ['军衔（自动联动总功勋）', 'rankLevel', 'rank'],
      ['当前军衔功勋', 'achieve', 'merit'],
    ],
  },
  {
    title: '货币（自动同步防回档字段）',
    fields: [
      ['G 币', 'GCoin', 'number'],
      ['M 币', 'MCoin', 'number'],
    ],
  },
  {
    title: '耐久属性',
    fields: [
      ['基础耐久（进游戏按等级重算）', 'baseLife', 'number'],
      ['车身耐久（进游戏按战车重算）', 'carLife', 'number'],
      ['永久耐久（持久生效）', 'foreverLife', 'number'],
      ['当前耐久', 'nowLife', 'number'],
    ],
  },
  {
    title: '五项训练等级',
    fields: [
      ['全能训练', 'playerData.allAdd.level', 'number'],
      ['射击训练', 'playerData.attackAdd.level', 'number'],
      ['控制训练', 'playerData.subAdd.level', 'number'],
      ['体能训练', 'playerData.lifeAdd.level', 'number'],
      ['防御训练', 'playerData.defenceAdd.level', 'number'],
    ],
  },
  {
    title: '基础进度',
    fields: [
      ['当前难度', 'nowDifficult', 'number'],
      ['当前关卡', 'nowGameLevel', 'number'],
      ['教程状态', 'tutorial', 'number'],
    ],
  },
];

const SKILL_UI_ORDER = ['jump', 'rocket', 'plasma', 'lighting', 'change'];

function renderSkillTrainCard(d) {
  const { skills, trains } = readPlayerSkillsAndTrains(d);
  const skillMetaByKey = new Map(PLAYER_SKILLS.map(meta => [meta.key, meta]));
  const skillInputs = SKILL_UI_ORDER.map(key => {
    const meta = skillMetaByKey.get(key);
    if (!meta) return '';
    return `<label class="mwt-mod-field"><span>${modEscapeHtml(meta.name)}</span><input class="mwt-mod-input" type="number" min="0" max="${meta.max}" step="1" data-skill-level data-skill-key="${meta.key}" data-skill-index="${meta.index}" value="${Number(skills[meta.key] ?? 0)}"></label>`;
  }).join('');
  const trainInputs = PLAYER_TRAINS.map(meta => (
    `<label class="mwt-mod-field"><span>${modEscapeHtml(meta.name)}</span><input class="mwt-mod-input" type="number" min="0" max="${meta.max}" step="1" data-train-level data-train-key="${meta.key}" value="${Number(trains[meta.key] ?? 0)}"></label>`
  )).join('');
  return `
    <div class="mwt-mod-card" id="mwt-mod-skill-train-card">
      <h3>自定义技能等级与人物训练（测试用）</h3>
      <div class="mwt-mod-muted">技能等级 0～20；射击/控制/耐久/防御训练 0～150；全能训练 0～10000000。保存时会同步写入训练等级与 _value = 74 × 等级。</div>
      <div class="mwt-mod-grid">
        <div>
          <div class="mwt-mod-muted">人物技能（输入框与存档 skillArr 索引严格对应）</div>
          <div class="mwt-mod-grid">${skillInputs}</div>
        </div>
        <div>
          <div class="mwt-mod-muted">人物训练（等级与加成值联动）</div>
          <div class="mwt-mod-grid">${trainInputs}</div>
        </div>
      </div>
      <div class="mwt-mod-row">
        <button type="button" class="mwt-mod-btn" data-mod-action="skill-train-fill-max">一键满级（5技能20级 + 4常规训练150级）</button>
        <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-skill-train">保存技能与训练（自动备份）</button>
      </div>
    </div>
  `;
}

function modEscapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function modPathParts(path) {
  return String(path || '').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
}

function modGetPath(obj, path) {
  let cur = obj;
  for (const part of modPathParts(path)) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

function modSetPath(obj, path, value) {
  const parts = modPathParts(path);
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function modFlattenFields(value, prefix = '', out = []) {
  if (out.length >= 2000) return out;
  if (value === null || value === undefined || typeof value !== 'object') {
    out.push({ path: prefix, type: value === null ? 'null' : typeof value, value });
    return out;
  }
  if (value instanceof Uint8Array) {
    out.push({ path: prefix, type: 'bytes', value: `[${value.byteLength} bytes]` });
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length && out.length < 2000; i++) {
      modFlattenFields(value[i], `${prefix}[${i}]`, out);
    }
    return out;
  }
  for (const k of Object.keys(value).sort()) {
    if (out.length >= 2000) break;
    modFlattenFields(value[k], prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

function injectModifierStyles() {
  if (document.getElementById(MOD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MOD_STYLE_ID;
  style.textContent = `
    .mwt-mod-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10050;
      background: rgba(6, 10, 16, 0.8);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 14px;
      font: 14px/1.5 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #d6e2ec;
    }
    .mwt-mod-backdrop[hidden] { display: none; }
    .mwt-mod-dialog {
      width: min(980px, 100%);
      max-height: min(90dvh, 860px);
      display: flex;
      flex-direction: column;
      background: #101924;
      border: 1px solid #30465e;
      border-radius: 10px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.7);
      overflow: hidden;
    }
    .mwt-mod-gate {
      width: min(500px, 100%);
      background: #121c29;
      border: 1px solid #ff9d50;
      border-radius: 10px;
      padding: 20px 22px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .mwt-mod-gate h2 { margin: 0; font-size: 17px; color: #ffbe85; }
    .mwt-mod-gate p { margin: 0; font-size: 13.5px; color: #c7d6e3; }
    .mwt-mod-header {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 12px 16px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-mod-header h2 {
      margin: 0;
      font-size: 16px;
      color: #fff;
      white-space: nowrap;
    }
    .mwt-mod-header h2 b { color: #ff9d50; }
    .mwt-mod-slot-select {
      flex: 1 1 240px;
      min-width: 190px;
      max-width: 380px;
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid #3c5670;
      background: #0b131d;
      color: #fff;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-header-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-left: auto;
    }
    .mwt-mod-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      padding: 10px 16px;
      background: #0d1620;
      border-bottom: 1px solid #223447;
    }
    .mwt-mod-tab {
      background: #192534;
      color: #a9bfd2;
      border: 1px solid #2c4157;
      border-radius: 6px;
      padding: 6px 12px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-tab:hover { border-color: #ff9d50; color: #fff; }
    .mwt-mod-tab.is-active {
      background: #2b3f54;
      border-color: #ff9d50;
      color: #ffbd85;
      font-weight: 700;
    }
    .mwt-mod-body {
      padding: 14px 16px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .mwt-mod-toast {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      border: 1px solid #35526f;
      background: #162434;
      color: #cde3f7;
    }
    .mwt-mod-toast[hidden] { display: none; }
    .mwt-mod-toast[data-tone="ok"] {
      background: rgba(34, 153, 84, 0.16);
      border-color: #2ecc71;
      color: #b7f5cf;
    }
    .mwt-mod-toast[data-tone="warn"] {
      background: rgba(243, 156, 18, 0.16);
      border-color: #f39c12;
      color: #ffe2ad;
    }
    .mwt-mod-toast[data-tone="error"] {
      background: rgba(231, 76, 60, 0.18);
      border-color: #e74c3c;
      color: #ffc5bf;
    }
    .mwt-mod-panel[hidden] { display: none; }
    .mwt-mod-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 12px;
    }
    .mwt-mod-card {
      background: #141f2d;
      border: 1px solid #26384c;
      border-radius: 8px;
      padding: 13px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-mod-card[hidden] { display: none; }
    .mwt-mod-card h3 {
      margin: 0;
      font-size: 14px;
      color: #ffbe85;
    }
    .mwt-mod-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
      color: #9bb1c4;
    }
    .mwt-mod-input, .mwt-mod-select, .mwt-mod-textarea {
      width: 100%;
      padding: 7px 9px;
      border-radius: 6px;
      border: 1px solid #324a62;
      background: #0b131d;
      color: #eef5fb;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-input:focus, .mwt-mod-select:focus, .mwt-mod-textarea:focus {
      outline: none;
      border-color: #ff9d50;
    }
    .mwt-mod-textarea {
      min-height: 360px;
      font: 12px/1.45 Consolas, ui-monospace, monospace;
      resize: vertical;
    }
    .mwt-mod-btn {
      background: #243242;
      color: #fff;
      border: 1px solid #425a74;
      padding: 7px 13px;
      border-radius: 6px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      white-space: nowrap;
    }
    .mwt-mod-btn:hover:not(:disabled) { border-color: #ff9d50; background: #2c3d50; }
    .mwt-mod-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-mod-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      font-weight: 700;
    }
    .mwt-mod-btn.is-primary:hover:not(:disabled) { background: #e88337; }
    .mwt-mod-btn.is-danger {
      background: #3b2024;
      border-color: #8c3d44;
      color: #ffb8bd;
    }
    .mwt-mod-btn.is-sm { padding: 4px 9px; font-size: 12px; }
    .mwt-mod-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-mod-checks {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 8px;
    }
    .mwt-mod-check {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 11px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #26394d;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-mod-check input { width: 16px; height: 16px; accent-color: #ff9d50; margin: 0; }
    .mwt-mod-radios {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }
    .mwt-mod-radio {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #26394d;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-mod-radio input { accent-color: #ff9d50; margin: 0; }
    .mwt-mod-affix-row {
      display: grid;
      grid-template-columns: minmax(180px, 1.2fr) 120px minmax(150px, 1fr) 68px;
      gap: 8px;
      align-items: center;
      padding: 6px 8px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #24364a;
    }
    @media (max-width: 680px) {
      .mwt-mod-affix-row { grid-template-columns: 1fr 1fr; }
    }
    .mwt-mod-purple-box {
      padding: 9px 12px;
      border-radius: 7px;
      background: rgba(139, 92, 246, 0.14);
      border: 1px solid #8b5cf6;
      color: #ddd6fe;
      font-size: 12.5px;
    }
    .mwt-mod-table-wrap {
      max-height: 360px;
      overflow: auto;
      border: 1px solid #26384c;
      border-radius: 7px;
    }
    .mwt-mod-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
      background: #0d1520;
    }
    .mwt-mod-table th, .mwt-mod-table td {
      padding: 7px 9px;
      border-bottom: 1px solid #1d2d3f;
      text-align: left;
    }
    .mwt-mod-table th {
      position: sticky;
      top: 0;
      background: #152232;
      color: #ffbe85;
    }
    .mwt-mod-muted { font-size: 12px; color: #8fa3b4; }
    .mwt-mod-tip {
      padding: 9px 11px;
      border-radius: 6px;
      background: rgba(255, 157, 80, 0.12);
      border-left: 3px solid #ff9d50;
      color: #ffd7b5;
      font-size: 12.5px;
    }
  `;
  document.head.append(style);
}

export function mountModifierUI({ button, saveManager, isInGameSession, resetToTitleScreen } = {}) {
  injectModifierStyles();

  if (button) {
    button.disabled = false;
    button.title = '打开浏览器版官方存档修改器（修改前自动备份）';
  }

  // 1. 进入过存档后再点修改器时的重置画面提醒弹窗
  const gateBackdrop = document.createElement('div');
  gateBackdrop.id = 'mwt-modifier-gate';
  gateBackdrop.className = 'mwt-mod-backdrop';
  gateBackdrop.hidden = true;
  gateBackdrop.innerHTML = `
    <div class="mwt-mod-gate" role="alertdialog" aria-modal="true" aria-label="修改器安全提示">
      <h2>打开修改器前需要重新载入主题界面</h2>
      <p>检测到本轮游戏已经进入过存档。为彻底清理游戏内存残留、防止大厅或关卡里的旧数据覆盖你的修改结果，打开修改器前需要先<strong>重新载入主题界面</strong>（约 1 秒，不刷新整个网页）。</p>
      <div class="mwt-mod-tip">提醒：如果你当前还停在大厅界面或刚打完关卡尚未保存，请先点「取消」回游戏点一次保存；如果你已经退回到了主题界面，直接点下方按钮重新载入即可。</div>
      <div class="mwt-mod-row">
        <button type="button" class="mwt-mod-btn is-primary" data-gate-action="confirm">重新载入主题界面并打开修改器</button>
        <button type="button" class="mwt-mod-btn" data-gate-action="cancel">取消</button>
      </div>
    </div>
  `;
  document.body.append(gateBackdrop);

  // 2. 正式修改器 6 标签页弹窗
  const backdrop = document.createElement('div');
  backdrop.id = 'mwt-modifier-modal';
  backdrop.className = 'mwt-mod-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="mwt-mod-dialog" role="dialog" aria-modal="true" aria-label="官方存档修改器">
      <div class="mwt-mod-header">
        <h2>官方修改器 <b>· 免后台直改</b></h2>
        <select id="mwt-mod-slot" class="mwt-mod-slot-select"></select>
        <div class="mwt-mod-header-actions">
          <button type="button" class="mwt-mod-btn" data-mod-action="backup-now">立即备份</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-all">保存修改（自动备份）</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="close">关闭 (Esc)</button>
        </div>
      </div>
      <div class="mwt-mod-tabs" role="tablist">
        <button type="button" class="mwt-mod-tab is-active" data-mod-tab="basic">常用基础</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="features">开关与剧情</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="items">道具与定制</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="carForge">战车改造</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="chipForge">芯片洗练</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="advanced">高阶与测试</button>
      </div>
      <div class="mwt-mod-body">
        <div id="mwt-mod-toast" class="mwt-mod-toast" hidden></div>
        <div id="mwt-mod-empty" class="mwt-mod-card" hidden></div>

        <section id="mwt-mod-tab-basic" class="mwt-mod-panel"></section>
        <section id="mwt-mod-tab-features" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-items" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-carForge" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-chipForge" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-advanced" class="mwt-mod-panel" hidden></section>
      </div>
    </div>
  `;
  document.body.append(backdrop);

  const slotSelectEl = backdrop.querySelector('#mwt-mod-slot');
  const toastEl = backdrop.querySelector('#mwt-mod-toast');
  const emptyEl = backdrop.querySelector('#mwt-mod-empty');
  const panels = {
    basic: backdrop.querySelector('#mwt-mod-tab-basic'),
    features: backdrop.querySelector('#mwt-mod-tab-features'),
    items: backdrop.querySelector('#mwt-mod-tab-items'),
    carForge: backdrop.querySelector('#mwt-mod-tab-carForge'),
    chipForge: backdrop.querySelector('#mwt-mod-tab-chipForge'),
    advanced: backdrop.querySelector('#mwt-mod-tab-advanced'),
  };

  let activeTab = 'basic';
  let rootData = null;
  let loadedSha = null;
  let selectedRawIndex = -1;
  let selectedCarIdx = 0;
  let selectedChipIdx = 0;
  let itemQuery = '';
  let fieldQuery = '';
  let dirty = false;
  let featuresDirty = false;
  let carForgeDirty = false;
  let chipForgeDirty = false;
  let jsonDirty = false;

  function showToast(msg, tone = 'ok') {
    toastEl.dataset.tone = tone;
    toastEl.textContent = msg;
    toastEl.hidden = false;
  }

  function clearToast() {
    toastEl.hidden = true;
    toastEl.textContent = '';
  }

  function currentSlotData() {
    if (!rootData || selectedRawIndex < 0) return null;
    return rootData.localSlots?.[selectedRawIndex]?.data || null;
  }

  function switchTab(name) {
    activeTab = name;
    for (const btn of backdrop.querySelectorAll('.mwt-mod-tab')) {
      btn.classList.toggle('is-active', btn.dataset.modTab === name);
    }
    for (const [k, el] of Object.entries(panels)) {
      el.hidden = !rootData || k !== name;
    }
  }

  function renderSlotSelector() {
    const slots = getSortedEditableSlots(rootData);
    slotSelectEl.innerHTML = slots
      .map(s => {
        const no = String(s.displaySlot).padStart(2, '0');
        return `<option value="${s.rawIndex}">槽位 ${no} · ${modEscapeHtml(s.playerName)} · Lv.${s.displayLevel}</option>`;
      })
      .join('');
    if (!slots.some(s => s.rawIndex === selectedRawIndex)) {
      selectedRawIndex = slots[0]?.rawIndex ?? -1;
    }
    if (selectedRawIndex >= 0) slotSelectEl.value = String(selectedRawIndex);
  }

  function renderBasicTab() {
    const d = currentSlotData();
    if (!d) return;
    const cards = QUICK_GROUPS.map(group => {
      const fieldsHtml = group.fields
        .map(([label, path, type]) => {
          if (type === 'rank') {
            const curRank = Math.max(0, Math.min(RANK_NAMES.length - 1, Number(modGetPath(d, path)) || 0));
            const opts = RANK_NAMES.map(
              (n, i) => `<option value="${i}"${i === curRank ? ' selected' : ''}>${i + 1}. ${modEscapeHtml(n)}</option>`,
            ).join('');
            return `<label class="mwt-mod-field"><span>${modEscapeHtml(label)}</span><select class="mwt-mod-select" data-basic-path="${path}" data-basic-type="rank">${opts}</select></label>`;
          }
          const rawVal = modGetPath(d, path);
          const dispVal = type === 'level' ? Math.max(1, Math.min(PLAYER_MAX_LEVEL, (Number(rawVal) || 0) + 1)) : rawVal ?? '';
          const inputType = type === 'text' ? 'text' : 'number';
          const step = type === 'level' || type === 'merit' ? '1' : 'any';
          const trainMatch = /^playerData\.(allAdd|attackAdd|subAdd|lifeAdd|defenceAdd)\.level$/.exec(path);
          const trainMeta = trainMatch ? PLAYER_TRAINS.find(meta => meta.key === trainMatch[1]) : null;
          const extraAttrs = type === 'level'
            ? ` min="1" max="${PLAYER_MAX_LEVEL}"`
            : trainMeta
              ? ` min="0" max="${trainMeta.max}"`
              : '';
          return `<label class="mwt-mod-field"><span>${modEscapeHtml(label)}</span><input class="mwt-mod-input" type="${inputType}" step="${step}"${extraAttrs} data-basic-path="${path}" data-basic-type="${type}" value="${modEscapeHtml(dispVal)}"></label>`;
        })
        .join('');
      return `<div class="mwt-mod-card"><h3>${modEscapeHtml(group.title)}</h3>${fieldsHtml}</div>`;
    });
    panels.basic.innerHTML = `<div class="mwt-mod-grid">${cards.join('')}</div>${renderSkillTrainCard(d)}`;
  }

  function renderFeaturesTab() {
    const d = currentSlotData();
    if (!d) return;
    const checksHtml = SPECIAL_FEATURE_FLAGS.map(([key, label]) => {
      const checked =
        key === 'disableAutoCollectLifePer' || key === 'autoCollectLifePerInAuto'
          ? d[key] !== false
          : Boolean(d[key]);
      return `<label class="mwt-mod-check"><input type="checkbox" data-flag-key="${key}"${checked ? ' checked' : ''}><span>${modEscapeHtml(label)}</span></label>`;
    }).join('');

    const vipFollow = isVipFollowStory(d);
    const curVip = getVipRank(d);
    const storyVip = computeStoryVipRank(d);
    const vipLabels = ['无 VIP', '青铜', '白银', '黄金', '钻石'];
    const vipHtml =
      `<label class="mwt-mod-radio"><input type="radio" name="mwtModVip" value="-1"${vipFollow ? ' checked' : ''}><span>跟随关卡（当前：${vipLabels[storyVip]}）</span></label>` +
      vipLabels
        .map(
          (lb, i) =>
            `<label class="mwt-mod-radio"><input type="radio" name="mwtModVip" value="${i}"${!vipFollow && curVip === i ? ' checked' : ''}><span>${lb}</span></label>`,
        )
        .join('');

    const cleared = detectClearedLevelIndex(d);
    let storyOpts = `<option value="-1"${cleared < 0 ? ' selected' : ''}>未开始（仅解锁第一关）</option>`;
    let curGroup = null;
    for (const lv of STORY_LEVELS) {
      const groupLabel = `${lv.packName} · ${lv.chapter}`;
      if (groupLabel !== curGroup) {
        if (curGroup !== null) storyOpts += '</optgroup>';
        curGroup = groupLabel;
        storyOpts += `<optgroup label="${modEscapeHtml(groupLabel)}">`;
      }
      storyOpts += `<option value="${lv.index}"${cleared === lv.index ? ' selected' : ''}>${modEscapeHtml(freeHeartLabel(lv))}</option>`;
    }
    if (curGroup !== null) storyOpts += '</optgroup>';

    panels.features.innerHTML = `
      <div class="mwt-mod-card">
        <h3>战斗与功能开关（仅作用于当前选中槽位）</h3>
        <div class="mwt-mod-checks">${checksHtml}</div>
      </div>
      <div class="mwt-mod-card">
        <h3>VIP 等级（永久离线生效）</h3>
        <div class="mwt-mod-radios">${vipHtml}</div>
        <div class="mwt-mod-muted">「跟随关卡」按游戏原版剧情节点自动解锁 VIP（自由之心 2-7 青铜 / 4-9 白银 / 5-7 黄金 / 7-10 钻石；「所有关卡通关」自动钻石）；选择右侧 5 项则固定为指定 VIP。</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-features">保存开关与 VIP（自动备份）</button>
        </div>
      </div>
      <div id="mwt-mod-story-card" class="mwt-mod-card">
        <h3>剧情进度精准跳关（自由之心 70 关 + 月球危机 101 关）</h3>
        <div id="mwt-mod-story-override" class="mwt-mod-tip" hidden>⚠️ 当前已勾选「关卡全解锁 / 所有关卡通关」，保存开关后将直接覆盖下方精准剧情进度（并一并解锁序章）。如需精准跳关，请先取消勾选这两项。</div>
        <div class="mwt-mod-muted">本游戏 4 个难度共用同一条解锁线：选择普通难度已通关到哪一关后，该关及之前记为通关、下一关解锁、后续四难度同步锁定（高难度星级请进游戏挑战或直接勾选上方「所有关卡通关」）。</div>
        <div class="mwt-mod-row">
          <select id="mwt-mod-story" class="mwt-mod-select" style="flex:1 1 320px">${storyOpts}</select>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-story">应用剧情进度（自动备份）</button>
        </div>
      </div>
    `;
    syncFeaturesOverrideState();
  }

  function syncFeaturesOverrideState() {
    const container = panels.features;
    if (!container) return;
    const unlockAllCb = container.querySelector('[data-flag-key="modUnlockAll"]');
    const passAllCb = container.querySelector('[data-flag-key="modAllLevelsPassed"]');
    const overridden = Boolean(unlockAllCb?.checked || passAllCb?.checked);
    const banner = container.querySelector('#mwt-mod-story-override');
    const storySel = container.querySelector('#mwt-mod-story');
    const saveBtn = container.querySelector('[data-mod-action="save-story"]');
    const storyCard = container.querySelector('#mwt-mod-story-card');
    const prologueCb = container.querySelector('[data-flag-key="modUnlockPrologue"]');
    if (banner) banner.hidden = !overridden;
    if (storySel) storySel.disabled = overridden;
    if (saveBtn) saveBtn.disabled = overridden;
    if (storyCard) storyCard.style.opacity = overridden ? '0.58' : '1';
    if (prologueCb) {
      if (overridden) {
        prologueCb.checked = true;
        prologueCb.disabled = true;
      } else {
        prologueCb.disabled = false;
      }
    }
  }

  function renderItemsTab() {
    const d = currentSlotData();
    if (!d) return;
    const researchCnt = countSpecialCard(d, 'research_upgrade_card');
    const eliteCnt = countSpecialCard(d, 'elite_challenge_card');
    const carOpts = CUSTOM_CARS.map(([id, name]) => `<option value="${id}">${modEscapeHtml(name)}</option>`).join('');
    const weaponOpts = CUSTOM_WEAPONS.map(([, , name], i) => `<option value="${i}">${modEscapeHtml(name)}</option>`).join('');

    const rows = [];
    for (const group of ['materialsItems', 'propsItems']) {
      const arr = repairDenseArray(d[group]?.arr);
      arr.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const hay = `${item.cnName || ''} ${item.name || ''} ${item.type || ''}`.toLowerCase();
        if (itemQuery && !hay.includes(itemQuery.toLowerCase())) return;
        rows.push(`
          <tr>
            <td>${modEscapeHtml(item.cnName || '')}</td>
            <td><code>${modEscapeHtml(item.name || '')}</code></td>
            <td>${modEscapeHtml(item.type || '')}</td>
            <td><input class="mwt-mod-input" style="width:110px;padding:4px 7px" type="number" step="1" data-item-group="${group}" data-item-idx="${idx}" value="${Number(item.nowNum ?? 0)}"></td>
            <td>${item.affixLevel != null ? Number(item.affixLevel) + 1 : '—'}</td>
          </tr>
        `);
      });
    }

    panels.items.innerHTML = `
      <div class="mwt-mod-grid">
        <div class="mwt-mod-card">
          <h3>特殊卡快捷增减（立即自动备份保存）</h3>
          <div class="mwt-mod-row">
            <span>研发升级卡：<strong>${researchCnt}</strong> 张</span>
            <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="card-delta" data-card="research_upgrade_card" data-delta="1">+1 张</button>
            <button type="button" class="mwt-mod-btn is-sm" data-mod-action="card-delta" data-card="research_upgrade_card" data-delta="-1">-1 张</button>
          </div>
          <div class="mwt-mod-row">
            <span>精英副本挑战卡：<strong>${eliteCnt}</strong> 张</span>
            <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="card-delta" data-card="elite_challenge_card" data-delta="1">+1 张</button>
            <button type="button" class="mwt-mod-btn is-sm" data-mod-action="card-delta" data-card="elite_challenge_card" data-delta="-1">-1 张</button>
          </div>
        </div>
        <div class="mwt-mod-card">
          <h3>定制战车 & 定制武器发放（自动备份）</h3>
          <div class="mwt-mod-row">
            <select id="mwt-mod-custom-car" class="mwt-mod-select" style="flex:1 1 180px">${carOpts}</select>
            <button type="button" class="mwt-mod-btn is-primary" data-mod-action="add-custom-car">发进车身背包</button>
          </div>
          <div class="mwt-mod-row">
            <select id="mwt-mod-custom-weapon" class="mwt-mod-select" style="flex:1 1 180px">${weaponOpts}</select>
            <button type="button" class="mwt-mod-btn is-primary" data-mod-action="add-custom-weapon">发进武器背包</button>
          </div>
        </div>
      </div>
      <div class="mwt-mod-card">
        <h3>材料与道具背包数量编辑</h3>
        <div class="mwt-mod-row">
          <input id="mwt-mod-item-filter" class="mwt-mod-input" style="max-width:340px" placeholder="搜索中文名、内部名或类型…" value="${modEscapeHtml(itemQuery)}">
          <span class="mwt-mod-muted">修改下方数量后，点右上角「保存修改（自动备份）」生效</span>
        </div>
        <div class="mwt-mod-table-wrap">
          <table class="mwt-mod-table">
            <thead><tr><th>中文名</th><th>内部名</th><th>类型</th><th>数量</th><th>等级</th></tr></thead>
            <tbody>${rows.length ? rows.join('') : '<tr><td colspan="5" style="text-align:center;color:#7f95a9">没有匹配的材料或道具</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderCarForgeRowHtml(name, value, equipLevel) {
    const range = carAffixRange(name, equipLevel) || [0, 0];
    const opts = CAR_AFFIXES.map(
      ([k, cn]) => `<option value="${k}"${k === name ? ' selected' : ''}>${modEscapeHtml(cn)}</option>`,
    ).join('');
    return `
      <div class="mwt-mod-affix-row" data-car-affix-row>
        <select class="mwt-mod-select" data-car-affix-name>${opts}</select>
        <input class="mwt-mod-input" type="number" min="${range[0]}" max="${range[1]}" step="0.001" data-car-affix-val value="${Number(value)}">
        <span class="mwt-mod-muted" data-car-affix-range>允许 ${range[0]} ～ ${range[1]}</span>
        <button type="button" class="mwt-mod-btn is-sm is-danger" data-mod-action="car-del-affix">删除</button>
      </div>
    `;
  }

  function syncCarForgeUiState() {
    const levelInput = panels.carForge.querySelector('#mwt-car-vehicle-lv');
    const qualitySel = panels.carForge.querySelector('#mwt-car-quality');
    const countEl = panels.carForge.querySelector('#mwt-car-affix-count');
    const addBtn = panels.carForge.querySelector('[data-mod-action="car-add-affix"]');
    if (!levelInput || !qualitySel) return;
    const lv = Number(levelInput.value) || 1;
    const q = CAR_QUALITIES[qualitySel.value] || CAR_QUALITIES.white;
    const rows = [...panels.carForge.querySelectorAll('[data-car-affix-row]')];
    const selects = rows.map(r => r.querySelector('[data-car-affix-name]'));
    selects.forEach(sel => {
      const used = new Set(selects.filter(x => x !== sel).map(x => x.value));
      [...sel.options].forEach(o => { o.disabled = used.has(o.value); });
    });
    rows.forEach(row => {
      const n = row.querySelector('[data-car-affix-name]').value;
      const valInput = row.querySelector('[data-car-affix-val]');
      const r = carAffixRange(n, lv);
      row.querySelector('[data-car-affix-range]').textContent = r ? `允许 ${r[0]} ～ ${r[1]}` : '不可用';
      if (valInput && r) {
        valInput.min = String(r[0]);
        valInput.max = String(r[1]);
      }
    });
    if (countEl) {
      countEl.textContent = `当前词条 ${rows.length} 条（${q[0]}品质合法范围：${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`} 条，基础倍率 ×${q[1]}）`;
    }
    if (addBtn) addBtn.disabled = rows.length >= q[3];
  }

  function renderCarForgeTab() {
    const d = currentSlotData();
    if (!d) return;
    const cars = listEditableCars(d);
    if (!cars.length) {
      panels.carForge.innerHTML = '<div class="mwt-mod-card"><h3>战车改造</h3><div class="mwt-mod-muted">当前槽位没有可编辑的战车。</div></div>';
      return;
    }
    if (selectedCarIdx >= cars.length) selectedCarIdx = 0;
    const car = cars[selectedCarIdx];
    const carOpts = cars
      .map((c, i) => {
        const qName = CAR_QUALITIES[c.color]?.[0] || c.color || '未知';
        const showLv = Math.max(1, Math.min(210, Number(c.levelOverride || c.affixLevel || 1)));
        return `<option value="${i}"${i === selectedCarIdx ? ' selected' : ''}>${modEscapeHtml(c.cnName || c.name || c.baseLabel || '战车')} · ${qName} · 战车 ${showLv} 级</option>`;
      })
      .join('');
    const vehicleLv = Math.max(1, Math.min(210, Number(car.levelOverride || car.affixLevel || 1)));
    const qOpts = Object.entries(CAR_QUALITIES)
      .map(([k, q]) => `<option value="${k}"${k === String(car.color || 'white') ? ' selected' : ''}>${q[0]}（倍率 ×${q[1]}，词条 ${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`}）</option>`)
      .join('');
    const armorOpts = Object.entries(CAR_ARMORS)
      .map(([k, n]) => `<option value="${k}"${k === String(car.defenceType || 'mixed') ? ' selected' : ''}>${n}</option>`)
      .join('');
    const entries = Object.entries(car.extraObj || {}).filter(
      ([n, v]) => CAR_AFFIXES.some(x => x[0] === n) && Number.isFinite(Number(v)),
    );

    panels.carForge.innerHTML = `
      <div class="mwt-mod-card">
        <h3>战车改造（战车等级上限 210，词条档位与战车等级同步绑定）</h3>
        <div class="mwt-mod-row">
          <label class="mwt-mod-field" style="flex:1 1 320px"><span>选择战车（含已装备与背包）</span><select id="mwt-car-select" class="mwt-mod-select">${carOpts}</select></label>
        </div>
        <div class="mwt-mod-grid">
          <label class="mwt-mod-field"><span>战车等级（1～210，同步绑定词条等级）</span><input id="mwt-car-vehicle-lv" class="mwt-mod-input" type="number" min="1" max="210" step="1" value="${vehicleLv}"></label>
          <label class="mwt-mod-field"><span>品质</span><select id="mwt-car-quality" class="mwt-mod-select">${qOpts}</select></label>
          <label class="mwt-mod-field"><span>装甲元素</span><select id="mwt-car-armor" class="mwt-mod-select">${armorOpts}</select></label>
        </div>
        <div id="mwt-car-affix-count" class="mwt-mod-muted"></div>
        <div id="mwt-car-affix-list" style="display:flex;flex-direction:column;gap:6px">${entries.map(([n, v]) => renderCarForgeRowHtml(n, v, vehicleLv)).join('')}</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="car-add-affix">增加词条</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="car-fill-max">一键填充当前等级最大值</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="car-save">保存战车改造（自动备份）</button>
        </div>
      </div>
    `;
    syncCarForgeUiState();
  }

  function renderChipForgeRowHtml(chip, name, value, level) {
    const allowed = chipAllowedNames(chip, level);
    const range = chipValueRange(name, level) || [0, 0];
    const opts = allowed
      .map(n => {
        const cn = (CHIP_AFFIXES.find(x => x[0] === n) || [n, n])[1];
        return `<option value="${n}"${n === name ? ' selected' : ''}>${modEscapeHtml(cn)}</option>`;
      })
      .join('');
    const purple = isPurpleChip(chip);
    return `
      <div class="mwt-mod-affix-row" data-chip-affix-row>
        <select class="mwt-mod-select" data-chip-affix-name${purple ? ' disabled' : ''}>${opts}</select>
        <input class="mwt-mod-input" type="number" min="${range[0]}" max="${range[1]}" step="0.001" data-chip-affix-val value="${Number(value)}">
        <span class="mwt-mod-muted" data-chip-affix-range>允许 ${range[0]} ～ ${range[1]}</span>
        <button type="button" class="mwt-mod-btn is-sm is-danger" data-mod-action="chip-del-affix"${purple ? ' disabled' : ''}>删除</button>
      </div>
    `;
  }

  function syncChipForgeUiState() {
    const d = currentSlotData();
    const chips = d ? listEditableChips(d) : [];
    const chip = chips[selectedChipIdx];
    const lvInput = panels.chipForge.querySelector('#mwt-chip-lv');
    if (!chip || !lvInput) return;
    const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Number(lvInput.value) || 1));
    const cap = chipAffixCap(chip);
    const rows = [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')];
    const selects = rows.map(r => r.querySelector('[data-chip-affix-name]'));
    selects.forEach(sel => {
      const used = new Set(selects.filter(x => x !== sel).map(x => x.value));
      [...sel.options].forEach(o => { o.disabled = used.has(o.value); });
    });
    rows.forEach(row => {
      const n = row.querySelector('[data-chip-affix-name]').value;
      const valInput = row.querySelector('[data-chip-affix-val]');
      const r = chipValueRange(n, lv);
      row.querySelector('[data-chip-affix-range]').textContent = r ? `允许 ${r[0]} ～ ${r[1]}` : '当前等级不可用';
      if (valInput && r) {
        valInput.min = String(r[0]);
        valInput.max = String(r[1]);
      }
    });
    const growthEl = panels.chipForge.querySelector('#mwt-chip-growth');
    if (growthEl) growthEl.textContent = `紫色芯片成长共鸣（固定）：成长等级 ${purpleGrowthLevel(lv)}（随芯片等级自动计算，不可更改）`;
    const countEl = panels.chipForge.querySelector('#mwt-chip-count');
    if (countEl) countEl.textContent = `当前词条 ${rows.length} / ${cap} 条（上限由芯片颜色决定，不可重复）`;
    const addBtn = panels.chipForge.querySelector('[data-mod-action="chip-add-affix"]');
    if (addBtn) addBtn.disabled = isPurpleChip(chip) || rows.length >= cap;
  }

  function renderChipForgeTab() {
    const d = currentSlotData();
    if (!d) return;
    const chips = listEditableChips(d);
    if (!chips.length) {
      panels.chipForge.innerHTML = '<div class="mwt-mod-card"><h3>芯片洗练</h3><div class="mwt-mod-muted">当前材料背包中没有芯片。</div></div>';
      return;
    }
    if (selectedChipIdx >= chips.length) selectedChipIdx = 0;
    const chip = chips[selectedChipIdx];
    const chipOpts = chips
      .map((c, i) => `<option value="${i}"${i === selectedChipIdx ? ' selected' : ''}>${modEscapeHtml(c.cnName || c.name || '芯片')} · ${Number(c.affixLevel || 0) + 1} 级 · ${repairDenseArray(c.addArr).length} 词条</option>`)
      .join('');
    const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Number(chip.affixLevel || 0) + 1));
    const cap = chipAffixCap(chip);
    const entries = repairDenseArray(chip.addArr)
      .map(s => {
        const parts = String(s).split(':');
        return { name: parts[0], value: Number(parts.slice(1).join(':')) };
      })
      .filter(x => x.name && Number.isFinite(x.value))
      .slice(0, cap);

    panels.chipForge.innerHTML = `
      <div class="mwt-mod-card">
        <h3>芯片洗练（严格按原版 AdditionalDefine.as 校验；146 级起词条满档，150 级紫芯片共鸣满级）</h3>
        <div class="mwt-mod-grid">
          <label class="mwt-mod-field"><span>选择材料背包中的芯片</span><select id="mwt-chip-select" class="mwt-mod-select">${chipOpts}</select></label>
          <label class="mwt-mod-field"><span>芯片等级（1～${CHIP_MAX_LEVEL}）</span><input id="mwt-chip-lv" class="mwt-mod-input" type="number" min="1" max="${CHIP_MAX_LEVEL}" step="1" value="${lv}"></label>
        </div>
        <div id="mwt-chip-count" class="mwt-mod-muted"></div>
        ${isPurpleChip(chip) ? `<div id="mwt-chip-growth" class="mwt-mod-purple-box"></div>` : ''}
        <div id="mwt-chip-affix-list" style="display:flex;flex-direction:column;gap:6px">${entries.map(e => renderChipForgeRowHtml(chip, e.name, e.value, lv)).join('')}</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="chip-add-affix">增加词条</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="chip-fill-max">一键填充当前等级最大值</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="chip-save">保存芯片洗练（自动备份）</button>
        </div>
      </div>
    `;
    syncChipForgeUiState();
  }

  function renderAdvancedTab() {
    const d = currentSlotData();
    if (!d) return;
    const allFields = modFlattenFields(d);
    const filtered = allFields
      .filter(r => !fieldQuery || r.path.toLowerCase().includes(fieldQuery.toLowerCase()) || String(r.value).toLowerCase().includes(fieldQuery.toLowerCase()))
      .slice(0, 300);

    const rowsHtml = filtered
      .map(r => {
        const disabled = r.type === 'bytes' ? ' disabled' : '';
        return `
          <tr>
            <td><code>${modEscapeHtml(r.path)}</code></td>
            <td>${r.type}</td>
            <td><input class="mwt-mod-input" style="padding:4px 7px" data-field-path="${modEscapeHtml(r.path)}" data-field-type="${r.type}" value="${modEscapeHtml(r.value ?? '')}"${disabled}></td>
          </tr>
        `;
      })
      .join('');

    panels.advanced.innerHTML = `
      <div class="mwt-mod-card">
        <h3>修复与开发者测试工具（每次执行前均自动备份）</h3>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="fix-zero-cars">修复战车 0 属性 / 清理长小数</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="prep-liveness">测试：生成 100 活跃度未领奖状态</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="complete-tasks">测试：将进行中任务标为完成</button>
        </div>
        <div class="mwt-mod-muted">提示：后两项用于开发者测试任务与活跃奖励领取后的刷新逻辑；普通游玩一般不需要点击。</div>
      </div>
      <div class="mwt-mod-card">
        <h3>全部字段搜索（显示前 ${filtered.length} / ${allFields.length} 项）</h3>
        <input id="mwt-mod-field-filter" class="mwt-mod-input" style="max-width:360px" placeholder="搜索字段路径或值，如 MCoin、level、green_chip…" value="${modEscapeHtml(fieldQuery)}">
        <div class="mwt-mod-table-wrap">
          <table class="mwt-mod-table">
            <thead><tr><th>字段路径</th><th>类型</th><th>当前值</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
      <div class="mwt-mod-card">
        <h3>原始 JSON 编辑（高阶）</h3>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn is-sm" data-mod-action="format-json">格式化 JSON</button>
          <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="apply-json">应用并保存 JSON（自动备份）</button>
        </div>
        <textarea id="mwt-mod-json" class="mwt-mod-textarea" spellcheck="false">${modEscapeHtml(JSON.stringify(d, null, 2))}</textarea>
      </div>
    `;
  }

  function renderAllTabs() {
    if (!rootData) {
      emptyEl.hidden = false;
      for (const el of Object.values(panels)) el.hidden = true;
      return;
    }
    renderSlotSelector();
    if (selectedRawIndex < 0) {
      emptyEl.hidden = false;
      for (const el of Object.values(panels)) el.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    renderBasicTab();
    renderFeaturesTab();
    renderItemsTab();
    renderCarForgeTab();
    renderChipForgeTab();
    renderAdvancedTab();
    switchTab(activeTab);
  }

  async function reloadData(keepRawIndex = -1) {
    dirty = false;
    featuresDirty = false;
    carForgeDirty = false;
    chipForgeDirty = false;
    jsonDirty = false;
    const res = await loadEditableSave(saveManager);
    if (!res.ok) {
      rootData = null;
      loadedSha = null;
      selectedRawIndex = -1;
      slotSelectEl.innerHTML = '<option>暂无可编辑角色</option>';
      emptyEl.innerHTML = `<h3>当前暂无可编辑存档</h3><div class="mwt-mod-muted">${modEscapeHtml(res.error)}</div>`;
      renderAllTabs();
      return false;
    }
    rootData = res.root;
    loadedSha = res.sha256;
    if (keepRawIndex >= 0) selectedRawIndex = keepRawIndex;
    dirty = false;
    renderAllTabs();
    return true;
  }

  async function persistCurrentRoot(label, okMsg) {
    const res = await commitEditableSave(saveManager, rootData, {
      expectedSha256: loadedSha,
      label,
    });
    if (!res.ok) {
      showToast(`保存失败：${res.error}`, 'error');
      return false;
    }
    loadedSha = res.sha256;
    dirty = false;
    const bkNote = res.backupCreated ? '（已自动存入「修改前自动保护」备份）' : '';
    showToast(`${okMsg}${bkNote} — 关掉本弹窗后，直接点主题界面的「读取存档」即可载入新进度。`, 'ok');
    await reloadData(selectedRawIndex);
    return true;
  }

  async function openModifierDirectly() {
    clearToast();
    backdrop.hidden = false;
    await reloadData(selectedRawIndex);
  }

  async function requestOpen() {
    const inGame = typeof isInGameSession === 'function' ? Boolean(isInGameSession()) : false;
    if (inGame) {
      gateBackdrop.hidden = false;
      return;
    }
    await openModifierDirectly();
  }

  function close() {
    backdrop.hidden = true;
  }

  if (button) {
    button.addEventListener('click', () => {
      requestOpen();
    });
  }

  gateBackdrop.addEventListener('click', async event => {
    const btn = event.target.closest('[data-gate-action]');
    if (!btn) {
      if (event.target === gateBackdrop) gateBackdrop.hidden = true;
      return;
    }
    if (btn.dataset.gateAction === 'cancel') {
      gateBackdrop.hidden = true;
      return;
    }
    if (btn.dataset.gateAction === 'confirm') {
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = '正在重新载入主题界面…';
      try {
        if (typeof resetToTitleScreen === 'function') {
          await resetToTitleScreen();
        }
        gateBackdrop.hidden = true;
        await openModifierDirectly();
      } catch (err) {
        gateBackdrop.hidden = true;
        await openModifierDirectly();
        showToast(`重新载入主题界面时遇到提示：${err?.message || err}`, 'warn');
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    }
  });

  slotSelectEl.addEventListener('change', () => {
    selectedRawIndex = Number(slotSelectEl.value);
    selectedCarIdx = 0;
    selectedChipIdx = 0;
    featuresDirty = false;
    carForgeDirty = false;
    chipForgeDirty = false;
    jsonDirty = false;
    renderAllTabs();
  });

  backdrop.addEventListener('change', event => {
    const t = event.target;
    if (!(t instanceof HTMLElement)) return;
    const d = currentSlotData();
    if (!d) return;

    if (t.matches('[data-flag-key="modUnlockAll"], [data-flag-key="modAllLevelsPassed"]')) {
      syncFeaturesOverrideState();
      featuresDirty = true;
      dirty = true;
      return;
    }

    if (t.matches('[data-flag-key]') || t.matches('input[name="mwtModVip"]')) {
      featuresDirty = true;
      dirty = true;
      return;
    }

    if (t.id === 'mwt-mod-json') {
      jsonDirty = true;
      dirty = true;
      return;
    }

    if (t.matches('[data-basic-path]')) {
      const path = t.dataset.basicPath;
      const type = t.dataset.basicType;
      try {
        if (type === 'rank') {
          applyRankToSlotData(d, Number(t.value), d.achieve);
          dirty = true;
          renderBasicTab();
        } else if (type === 'merit') {
          applyRankToSlotData(d, d.rankLevel, Number(t.value));
          dirty = true;
          renderBasicTab();
        } else if (type === 'level') {
          const lv = Number(t.value);
          if (!Number.isInteger(lv) || lv < 1 || lv > PLAYER_MAX_LEVEL) {
            t.value = String(Math.max(1, Math.min(PLAYER_MAX_LEVEL, (Number(d.level) || 0) + 1)));
            throw new Error(`人物等级必须在 1～${PLAYER_MAX_LEVEL} 级之间（已封顶防坏档）`);
          }
          d.level = lv - 1;
          dirty = true;
        } else if (type === 'number') {
          const trainMatch = /^playerData\.(allAdd|attackAdd|subAdd|lifeAdd|defenceAdd)\.level$/.exec(path);
          if (trainMatch) {
            const meta = PLAYER_TRAINS.find(item => item.key === trainMatch[1]);
            const raw = String(t.value).trim();
            if (raw === '') throw new Error(`请填写「${meta.name}」等级`);
            const parsed = Number(raw);
            if (!Number.isFinite(parsed)) throw new Error('请输入有效数字');
            const lv = Math.max(0, Math.min(meta.max, Math.trunc(parsed)));
            if (lv !== parsed) {
              t.value = String(lv);
              showToast(`${meta.name}等级已限制在 0～${meta.max} 级范围内。`, 'warn');
            }
            if (!d.playerData || typeof d.playerData !== 'object') d.playerData = {};
            if (!d.playerData[trainMatch[1]] || typeof d.playerData[trainMatch[1]] !== 'object') {
              d.playerData[trainMatch[1]] = {};
            }
            d.playerData[trainMatch[1]].level = lv;
            d.playerData[trainMatch[1]]._value = 74 * lv;
            dirty = true;
          } else {
            const n = Number(t.value);
            if (!Number.isFinite(n)) throw new Error('请输入有效数字');
            modSetPath(d, path, n);
            dirty = true;
          }
        } else {
          modSetPath(d, path, String(t.value));
          dirty = true;
        }
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        if (jsonEl) jsonEl.value = JSON.stringify(d, null, 2);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    if (t.matches('[data-item-group]')) {
      const group = t.dataset.itemGroup;
      const idx = Number(t.dataset.itemIdx);
      const n = Number(t.value);
      if (Number.isFinite(n) && d[group]?.arr?.[idx]) {
        d[group].arr[idx].nowNum = Math.max(0, Math.trunc(n));
        dirty = true;
      }
      return;
    }

    if (t.id === 'mwt-car-select') {
      selectedCarIdx = Number(t.value) || 0;
      renderCarForgeTab();
      return;
    }
    if (
      t.id === 'mwt-car-vehicle-lv' ||
      t.id === 'mwt-car-quality' ||
      t.id === 'mwt-car-armor' ||
      t.matches('[data-car-affix-name]') ||
      t.matches('[data-car-affix-val]')
    ) {
      carForgeDirty = true;
      dirty = true;
      const lvInput = panels.carForge.querySelector('#mwt-car-vehicle-lv');
      if (t.id === 'mwt-car-vehicle-lv' && lvInput) {
        const rawLv = Number(lvInput.value);
        const clampedLv = Number.isFinite(rawLv) ? Math.max(1, Math.min(210, Math.trunc(rawLv))) : 1;
        if (String(clampedLv) !== String(lvInput.value)) {
          lvInput.value = String(clampedLv);
          showToast('战车等级已限制在 1～210 级范围内。', 'warn');
        }
      }
      if (t.id === 'mwt-car-vehicle-lv' || t.id === 'mwt-car-quality' || t.matches('[data-car-affix-name]')) {
        syncCarForgeUiState();
      }
      const curLv = Math.max(1, Math.min(210, Math.trunc(Number(lvInput?.value) || 1)));
      const targetRows = t.matches('[data-car-affix-val]')
        ? [t.closest('[data-car-affix-row]')].filter(Boolean)
        : (t.id === 'mwt-car-vehicle-lv' || t.matches('[data-car-affix-name]')
          ? [...panels.carForge.querySelectorAll('[data-car-affix-row]')]
          : []);
      let clampedCount = 0;
      for (const row of targetRows) {
        const name = row.querySelector('[data-car-affix-name]')?.value;
        const valInput = row.querySelector('[data-car-affix-val]');
        const r = name ? carAffixRange(name, curLv) : null;
        if (!valInput || !r) continue;
        const rawVal = Number(valInput.value);
        const clamped = !Number.isFinite(rawVal) || valInput.value === ''
          ? r[0]
          : Math.max(r[0], Math.min(r[1], Math.round(rawVal * 1000) / 1000));
        if (!Number.isFinite(rawVal) || valInput.value === '' || Math.abs(clamped - rawVal) > 1e-9) {
          valInput.value = String(clamped);
          clampedCount++;
        }
      }
      if (clampedCount > 0) {
        showToast(`已有 ${clampedCount} 条战车词条超出当前等级合法范围，已自动修正到允许上下限内。`, 'warn');
      }
      return;
    }

    if (t.id === 'mwt-chip-select') {
      selectedChipIdx = Number(t.value) || 0;
      renderChipForgeTab();
      return;
    }
    if (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]') || t.matches('[data-chip-affix-val]')) {
      chipForgeDirty = true;
      dirty = true;
      const lvInput = panels.chipForge.querySelector('#mwt-chip-lv');
      if (t.id === 'mwt-chip-lv' && lvInput) {
        const rawLv = Number(lvInput.value);
        const clampedLv = Number.isFinite(rawLv) ? Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(rawLv))) : 1;
        if (String(clampedLv) !== String(lvInput.value)) {
          lvInput.value = String(clampedLv);
          showToast(`芯片等级已限制在 1～${CHIP_MAX_LEVEL} 级范围内。`, 'warn');
        }
      }
      if (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]')) {
        syncChipForgeUiState();
      }
      const curLv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(Number(lvInput?.value) || 1)));
      const targetRows = t.matches('[data-chip-affix-val]')
        ? [t.closest('[data-chip-affix-row]')].filter(Boolean)
        : (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]')
          ? [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')]
          : []);
      let clampedCount = 0;
      for (const row of targetRows) {
        const name = row.querySelector('[data-chip-affix-name]')?.value;
        const valInput = row.querySelector('[data-chip-affix-val]');
        const r = name ? chipValueRange(name, curLv) : null;
        if (!valInput || !r) continue;
        const rawVal = Number(valInput.value);
        const clamped = !Number.isFinite(rawVal) || valInput.value === ''
          ? r[0]
          : Math.max(r[0], Math.min(r[1], Math.round(rawVal * 1000) / 1000));
        if (!Number.isFinite(rawVal) || valInput.value === '' || Math.abs(clamped - rawVal) > 1e-9) {
          valInput.value = String(clamped);
          clampedCount++;
        }
      }
      if (clampedCount > 0) {
        showToast(`已有 ${clampedCount} 条芯片词条超出当前等级合法范围，已自动修正到允许上下限内。`, 'warn');
      }
      return;
    }

    if (t.matches('[data-field-path]')) {
      const path = t.dataset.fieldPath;
      const ftype = t.dataset.fieldType;
      try {
        let val = t.value;
        if (ftype === 'number') {
          val = Number(t.value);
          if (!Number.isFinite(val)) throw new Error('请输入有效数字');
        } else if (ftype === 'boolean') {
          val = t.value === 'true';
        }
        modSetPath(d, path, val);
        dirty = true;
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        if (jsonEl) jsonEl.value = JSON.stringify(d, null, 2);
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  backdrop.addEventListener('input', event => {
    const t = event.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.id === 'mwt-mod-item-filter') {
      itemQuery = t.value;
      renderItemsTab();
      const input = panels.items.querySelector('#mwt-mod-item-filter');
      if (input) { input.focus(); input.setSelectionRange(itemQuery.length, itemQuery.length); }
    } else if (t.id === 'mwt-mod-field-filter') {
      fieldQuery = t.value;
      renderAdvancedTab();
      const input = panels.advanced.querySelector('#mwt-mod-field-filter');
      if (input) { input.focus(); input.setSelectionRange(fieldQuery.length, fieldQuery.length); }
    } else if (t.id === 'mwt-mod-json') {
      jsonDirty = true;
      dirty = true;
    } else if (t.matches('[data-basic-path][data-basic-type="level"]')) {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > PLAYER_MAX_LEVEL) t.value = String(PLAYER_MAX_LEVEL);
    } else if (t.id === 'mwt-car-vehicle-lv') {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > 210) {
        t.value = '210';
        syncCarForgeUiState();
      }
    } else if (t.matches('[data-car-affix-val]')) {
      const row = t.closest('[data-car-affix-row]');
      const name = row?.querySelector('[data-car-affix-name]')?.value;
      const lv = Math.max(1, Math.min(210, Math.trunc(Number(panels.carForge.querySelector('#mwt-car-vehicle-lv')?.value) || 1)));
      const r = name ? carAffixRange(name, lv) : null;
      const v = Number(t.value);
      if (r && Number.isFinite(v) && v > r[1]) t.value = String(r[1]);
    } else if (t.id === 'mwt-chip-lv') {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > CHIP_MAX_LEVEL) {
        t.value = String(CHIP_MAX_LEVEL);
        syncChipForgeUiState();
      }
    } else if (t.matches('[data-skill-level]')) {
      const v = Number(t.value);
      const meta = PLAYER_SKILLS.find(item => item.index === Number(t.dataset.skillIndex));
      if (meta && Number.isFinite(v) && v > meta.max) {
        t.value = String(meta.max);
        showToast(`${meta.name}等级上限为 ${meta.max} 级，已自动封顶。`, 'warn');
      }
    } else if (t.matches('[data-train-level]')) {
      const v = Number(t.value);
      const meta = PLAYER_TRAINS.find(item => item.key === t.dataset.trainKey);
      if (meta && Number.isFinite(v) && v > meta.max) {
        t.value = String(meta.max);
        showToast(`${meta.name}等级上限为 ${meta.max} 级，已自动封顶。`, 'warn');
      }
    } else if (t.matches('[data-chip-affix-val]')) {
      const row = t.closest('[data-chip-affix-row]');
      const name = row?.querySelector('[data-chip-affix-name]')?.value;
      const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(Number(panels.chipForge.querySelector('#mwt-chip-lv')?.value) || 1)));
      const r = name ? chipValueRange(name, lv) : null;
      const v = Number(t.value);
      if (r && Number.isFinite(v) && v > r[1]) t.value = String(r[1]);
    }
  });

  backdrop.addEventListener('click', async event => {
    if (event.target === backdrop) {
      close();
      return;
    }
    const tabBtn = event.target.closest('[data-mod-tab]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.modTab);
      return;
    }
    const btn = event.target.closest('[data-mod-action]');
    if (!btn) return;
    const action = btn.dataset.modAction;

    if (action === 'close') {
      close();
      return;
    }
    if (action === 'backup-now') {
      const res = await saveManager.createBackup('manual');
      if (res.ok) showToast('已立刻创建一份手动备份到备份保险箱。', 'ok');
      else showToast(res.error || '备份失败', 'warn');
      return;
    }

    const d = currentSlotData();
    if (!d) {
      showToast('当前没有可编辑的有效角色存档。', 'warn');
      return;
    }

    const syncFeaturesFormToData = (slotData, { excludeStoryOverrides = false } = {}) => {
      const cbs = panels.features.querySelectorAll('[data-flag-key]');
      if (!cbs.length) return;
      const flags = {};
      for (const cb of cbs) {
        const key = cb.dataset.flagKey;
        if (excludeStoryOverrides && (key === 'modUnlockAll' || key === 'modAllLevelsPassed')) continue;
        flags[key] = Boolean(cb.checked);
      }
      const vipChecked = panels.features.querySelector('input[name="mwtModVip"]:checked');
      const vipVal = vipChecked ? Number(vipChecked.value) : 0;
      if (excludeStoryOverrides) {
        // 应用剧情进度会主动清除 modUnlockAll / modAllLevelsPassed，避免旧覆盖标记反向强制解锁序章。
        const prevUnlockAll = slotData.modUnlockAll;
        const prevPassAll = slotData.modAllLevelsPassed;
        slotData.modUnlockAll = false;
        slotData.modAllLevelsPassed = false;
        applySpecialFeatureFlags(slotData, flags, vipVal);
        slotData.modUnlockAll = prevUnlockAll;
        slotData.modAllLevelsPassed = prevPassAll;
      } else {
        applySpecialFeatureFlags(slotData, flags, vipVal);
      }
    };

    const applyCarForgeFormToData = slotData => {
      const cars = listEditableCars(slotData);
      const car = cars[selectedCarIdx];
      if (!car) throw new Error('所选战车不存在');
      const affixes = [...panels.carForge.querySelectorAll('[data-car-affix-row]')].map(r => ({
        name: r.querySelector('[data-car-affix-name]').value,
        value: Number(r.querySelector('[data-car-affix-val]').value),
      }));
      return applyCarForge(car, {
        vehicleLevel: Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value),
        quality: panels.carForge.querySelector('#mwt-car-quality').value,
        armor: panels.carForge.querySelector('#mwt-car-armor').value,
        affixes,
      });
    };

    const applyChipForgeFormToData = slotData => {
      const chips = listEditableChips(slotData);
      const chip = chips[selectedChipIdx];
      if (!chip) throw new Error('所选芯片不存在');
      const affixes = [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')].map(r => ({
        name: r.querySelector('[data-chip-affix-name]').value,
        value: Number(r.querySelector('[data-chip-affix-val]').value),
      }));
      return applyChipForge(chip, {
        level: Number(panels.chipForge.querySelector('#mwt-chip-lv').value),
        affixes,
      });
    };

    const applyRawJsonFormToData = () => {
      const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
      const parsed = JSON.parse(jsonEl.value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('角色数据根节点必须是 JSON 对象');
      }
      rootData.localSlots[selectedRawIndex].data = parsed;
      return parsed;
    };

    try {
      if (action === 'save-all') {
        if (activeTab === 'advanced' && jsonDirty) {
          applyRawJsonFormToData();
          await persistCurrentRoot('raw-json', '已应用并保存原始 JSON 修改');
        } else {
          if (featuresDirty) syncFeaturesFormToData(d);
          if (carForgeDirty) {
            const cars = listEditableCars(d);
            if (cars[selectedCarIdx]) applyCarForgeFormToData(d);
          }
          if (chipForgeDirty) {
            const chips = listEditableChips(d);
            if (chips[selectedChipIdx]) applyChipForgeFormToData(d);
          }
          await persistCurrentRoot('basic', '已保存当前修改（含基础数值、开关与 VIP 及已改动项）');
        }
      } else if (action === 'save-features') {
        syncFeaturesFormToData(d);
        await persistCurrentRoot('features', '已保存功能开关与 VIP 设置');
      } else if (action === 'save-story') {
        if (featuresDirty) syncFeaturesFormToData(d, { excludeStoryOverrides: true });
        const levelIdx = Number(panels.features.querySelector('#mwt-mod-story')?.value);
        const vipChecked = panels.features.querySelector('input[name="mwtModVip"]:checked');
        const followVip = vipChecked ? Number(vipChecked.value) < 0 : isVipFollowStory(d);
        const res = applyStoryProgressToLevel(d, levelIdx, { followVip });
        if (!followVip && vipChecked) applyVipRank(d, Number(vipChecked.value));
        const vipNames = ['无 VIP', '青铜', '白银', '黄金', '钻石'];
        const vipSuffix = res.vipFollow ? `，VIP 已随关卡同步为「${vipNames[res.vipRank] || '无 VIP'}」` : '';
        await persistCurrentRoot('story', `剧情进度已设为「${res.label}」${vipSuffix}`);
      } else if (action === 'skill-train-fill-max') {
        for (const meta of PLAYER_SKILLS) {
          const input = panels.basic.querySelector(`[data-skill-index="${meta.index}"]`);
          if (input) input.value = String(meta.max);
        }
        for (const meta of PLAYER_TRAINS) {
          const input = panels.basic.querySelector(`[data-train-key="${meta.key}"]`);
          if (!input) continue;
          if (meta.key === 'allAdd') {
            const cur = String(input.value ?? '').trim();
            if (cur === '' || !Number.isFinite(Number(cur))) input.value = '150';
          } else {
            input.value = String(meta.max);
          }
        }
        showToast('已填入 5 项技能 20 级 + 4 项常规训练 150 级（全能训练保持原值，为空时填 150），请点击「保存技能与训练（自动备份）」生效。', 'ok');
      } else if (action === 'save-skill-train') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const skills = {};
        for (const meta of PLAYER_SKILLS) {
          const input = panels.basic.querySelector(`[data-skill-index="${meta.index}"]`);
          const raw = String(input?.value ?? '').trim();
          if (raw === '') throw new Error(`请填写「${meta.name}」等级（0～${meta.max}）`);
          skills[meta.key] = Number(raw);
        }
        const trains = {};
        for (const meta of PLAYER_TRAINS) {
          const input = panels.basic.querySelector(`[data-train-key="${meta.key}"]`);
          const raw = String(input?.value ?? '').trim();
          if (raw === '') throw new Error(`请填写「${meta.name}」等级（0～${meta.max}）`);
          trains[meta.key] = Number(raw);
        }
        applyPlayerSkillsAndTrains(d, { skills, trains });
        await persistCurrentRoot('skill-train', '已保存技能等级与人物训练（训练加成 _value = 74 × 等级已同步）');
      } else if (action === 'card-delta') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const cardName = btn.dataset.card;
        const delta = Number(btn.dataset.delta);
        const now = adjustSpecialCard(d, cardName, delta);
        const label = cardName === 'research_upgrade_card' ? '研发升级卡' : '精英副本挑战卡';
        await persistCurrentRoot('special-card', `${delta > 0 ? '已发放' : '已移除'} 1 张${label}（当前 ${now} 张）`);
      } else if (action === 'add-custom-car') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const sel = panels.items.querySelector('#mwt-mod-custom-car');
        const name = addCustomCarToSlot(d, sel.value);
        await persistCurrentRoot('custom-car', `已将定制战车「${name}」加入车身背包`);
      } else if (action === 'add-custom-weapon') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const sel = panels.items.querySelector('#mwt-mod-custom-weapon');
        const info = addCustomWeaponToSlot(d, sel.value);
        await persistCurrentRoot('custom-weapon', `已将定制武器「${info.name}」加入${info.bagLabel}`);
      } else if (action === 'car-del-affix') {
        carForgeDirty = true;
        dirty = true;
        btn.closest('[data-car-affix-row]')?.remove();
        syncCarForgeUiState();
      } else if (action === 'car-add-affix') {
        const list = panels.carForge.querySelector('#mwt-car-affix-list');
        const rows = [...list.querySelectorAll('[data-car-affix-row]')];
        const q = CAR_QUALITIES[panels.carForge.querySelector('#mwt-car-quality').value] || CAR_QUALITIES.white;
        if (rows.length >= q[3]) return;
        const used = new Set(rows.map(r => r.querySelector('[data-car-affix-name]').value));
        const nextName = CAR_AFFIXES.map(x => x[0]).find(n => !used.has(n));
        if (!nextName) return;
        const lv = Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value) || 1;
        const range = carAffixRange(nextName, lv) || [0, 0];
        list.insertAdjacentHTML('beforeend', renderCarForgeRowHtml(nextName, range[0], lv));
        carForgeDirty = true;
        dirty = true;
        syncCarForgeUiState();
      } else if (action === 'car-fill-max') {
        const lv = Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value);
        if (!Number.isInteger(lv) || lv < 1 || lv > 210) throw new Error('战车等级必须是 1～210 的整数');
        let cnt = 0;
        for (const row of panels.carForge.querySelectorAll('[data-car-affix-row]')) {
          const n = row.querySelector('[data-car-affix-name]').value;
          const r = carAffixRange(n, lv);
          if (r) {
            row.querySelector('[data-car-affix-val]').value = String(r[1]);
            cnt++;
          }
        }
        carForgeDirty = true;
        dirty = true;
        showToast(`已按战车 ${lv} 级上限填充 ${cnt} 条词条，请确认后点击「保存战车改造」。`, 'ok');
      } else if (action === 'car-save') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const desc = applyCarForgeFormToData(d);
        await persistCurrentRoot('car-forge', `战车改造已保存：${desc}`);
      } else if (action === 'chip-del-affix') {
        chipForgeDirty = true;
        dirty = true;
        btn.closest('[data-chip-affix-row]')?.remove();
        syncChipForgeUiState();
      } else if (action === 'chip-add-affix') {
        const chips = listEditableChips(d);
        const chip = chips[selectedChipIdx];
        if (!chip || isPurpleChip(chip)) return;
        const list = panels.chipForge.querySelector('#mwt-chip-affix-list');
        const rows = [...list.querySelectorAll('[data-chip-affix-row]')];
        if (rows.length >= chipAffixCap(chip)) return;
        const lv = Number(panels.chipForge.querySelector('#mwt-chip-lv').value) || 1;
        const used = new Set(rows.map(r => r.querySelector('[data-chip-affix-name]').value));
        const nextName = chipAllowedNames(chip, lv).find(n => !used.has(n));
        if (!nextName) throw new Error('没有更多可用且不重复的芯片词条');
        const r = chipValueRange(nextName, lv) || [0, 0];
        list.insertAdjacentHTML('beforeend', renderChipForgeRowHtml(chip, nextName, r[0], lv));
        chipForgeDirty = true;
        dirty = true;
        syncChipForgeUiState();
      } else if (action === 'chip-fill-max') {
        const lv = Number(panels.chipForge.querySelector('#mwt-chip-lv').value);
        if (!Number.isInteger(lv) || lv < 1 || lv > CHIP_MAX_LEVEL) {
          throw new Error(`芯片等级必须是 1～${CHIP_MAX_LEVEL} 的整数`);
        }
        let cnt = 0;
        for (const row of panels.chipForge.querySelectorAll('[data-chip-affix-row]')) {
          const n = row.querySelector('[data-chip-affix-name]').value;
          const r = chipValueRange(n, lv);
          if (r) {
            row.querySelector('[data-chip-affix-val]').value = String(Math.round(r[1] * 1000) / 1000);
            cnt++;
          }
        }
        chipForgeDirty = true;
        dirty = true;
        showToast(`已按 ${lv} 级上限填充 ${cnt} 条芯片词条，请确认后点击「保存芯片洗练」。`, 'ok');
      } else if (action === 'chip-save') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const desc = applyChipForgeFormToData(d);
        await persistCurrentRoot('chip-forge', `芯片洗练已保存：${desc}`);
      } else if (action === 'fix-zero-cars') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const { rerolled, rounded } = fixZeroCarAffixesInRoot(rootData);
        if (rerolled === 0 && rounded === 0) {
          showToast('已检查所有槽位战车：未发现全 0 属性或长小数异常，无需改动。', 'ok');
        } else {
          await persistCurrentRoot('fix-zero-cars', `已修复 ${rerolled} 辆全 0 属性战车、清理 ${rounded} 辆长小数词条`);
        }
      } else if (action === 'prep-liveness') {
        if (featuresDirty) syncFeaturesFormToData(d);
        prepareLivenessForSlot(d);
        await persistCurrentRoot('prep-liveness', '已生成 100 活跃度且五档奖励未领取的测试状态');
      } else if (action === 'complete-tasks') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const n = completeActiveTasksForSlot(d);
        if (n === 0) showToast('当前槽位没有处于进行中的任务。', 'warn');
        else await persistCurrentRoot('complete-tasks', `已将 ${n} 个进行中任务标为完成`);
      } else if (action === 'format-json') {
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        const parsed = JSON.parse(jsonEl.value);
        jsonEl.value = JSON.stringify(parsed, null, 2);
        showToast('JSON 格式校验通过并已格式化。', 'ok');
      } else if (action === 'apply-json') {
        applyRawJsonFormToData();
        await persistCurrentRoot('raw-json', '已应用并保存原始 JSON 修改');
      }
    } catch (err) {
      showToast(String(err?.message || err), 'error');
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!gateBackdrop.hidden) gateBackdrop.hidden = true;
      else if (!backdrop.hidden) close();
    }
  });

  return {
    open: requestOpen,
    openDirectly: openModifierDirectly,
    close,
    modalEl: backdrop,
    gateEl: gateBackdrop,
  };
}
