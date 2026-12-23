// M2 官方存档管理与历史备份保险箱 UI 弹窗
// 全部使用页面内确认条（不调用 window.confirm / window.alert），全中文通俗文案。

import { rawIndexToDisplaySlot, displaySlotToRawIndex } from './save-codec.mjs';

const SAVE_UI_STYLE_ID = 'mwt-save-ui-styles';

function formatSlotNo(displayNo) {
  return String(displayNo).padStart(2, '0');
}

function getSlotDisplayNo(slot) {
  return slot?.displaySlot ?? rawIndexToDisplaySlot(slot?.index);
}

function getSlotDisplayLevel(slot) {
  return slot?.displayLevel ?? ((Number(slot?.level) || 0) + 1);
}

function formatBytesHuman(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatTimeShort(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function describeStorageEngine(engine) {
  if (engine === 'indexeddb+mirror') return '本地浏览器保险箱（双保险镜像）';
  if (engine === 'indexeddb') return '本地浏览器保险箱（IndexedDB）';
  if (engine === 'localstorage') return '本地浏览器兼容存储（localStorage）';
  return '临时内存模式（刷新后丢失，请及时导出）';
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectSaveUiStyles() {
  if (document.getElementById(SAVE_UI_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SAVE_UI_STYLE_ID;
  style.textContent = `
    .mwt-save-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(6, 10, 16, 0.78);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-save-backdrop[hidden] { display: none; }
    .mwt-save-dialog {
      width: min(760px, 100%);
      max-height: min(88dvh, 820px);
      display: flex;
      flex-direction: column;
      background: #101924;
      color: #d6e2ec;
      border: 1px solid #30455c;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-save-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-save-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-save-header h2 b { color: #ff9d50; }
    .mwt-save-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-save-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-save-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-save-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: rgba(255, 157, 80, 0.14);
      border: 1px solid #ff9d50;
      color: #ffd7b5;
    }
    .mwt-save-banner[hidden] { display: none; }
    .mwt-save-toast {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      border: 1px solid #35526f;
      background: #162434;
      color: #cde3f7;
    }
    .mwt-save-toast[hidden] { display: none; }
    .mwt-save-toast[data-tone="ok"] {
      background: rgba(34, 153, 84, 0.16);
      border-color: #2ecc71;
      color: #b7f5cf;
    }
    .mwt-save-toast[data-tone="warn"] {
      background: rgba(243, 156, 18, 0.16);
      border-color: #f39c12;
      color: #ffe2ad;
    }
    .mwt-save-toast[data-tone="error"] {
      background: rgba(231, 76, 60, 0.18);
      border-color: #e74c3c;
      color: #ffc5bf;
    }
    .mwt-save-card {
      background: #141f2d;
      border: 1px solid #26384c;
      border-radius: 8px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mwt-save-card-title {
      font-weight: 700;
      color: #fff;
      font-size: 14px;
    }
    .mwt-save-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      background: #203144;
      color: #9dc0dd;
      border: 1px solid #334c66;
    }
    .mwt-save-pill.is-active {
      background: rgba(46, 204, 113, 0.16);
      color: #9bf3bd;
      border-color: #2ecc71;
    }
    .mwt-save-pill.is-protect {
      background: rgba(255, 157, 80, 0.15);
      color: #ffbe88;
      border-color: #c9793a;
    }
    .mwt-save-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      font-size: 12.5px;
      color: #8fa3b4;
    }
    .mwt-save-slots {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-slot {
      padding: 6px 10px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #283a4e;
      font-size: 12.5px;
      color: #d7e4ef;
    }
    .mwt-save-slot strong { color: #ff9d50; }
    .mwt-save-tip {
      font-size: 12px;
      color: #8ea5b9;
      background: #0d1520;
      border-left: 3px solid #446484;
      padding: 8px 10px;
      border-radius: 4px;
    }
    .mwt-save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-btn {
      background: #243242;
      color: #fff;
      border: 1px solid #425a74;
      padding: 7px 13px;
      border-radius: 6px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-save-btn:hover:not(:disabled) { border-color: #ff9d50; background: #2c3d50; }
    .mwt-save-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-save-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      color: #fff;
      font-weight: 600;
    }
    .mwt-save-btn.is-primary:hover:not(:disabled) { background: #e88337; }
    .mwt-save-btn.is-danger {
      background: #3b2024;
      border-color: #8c3d44;
      color: #ffb8bd;
    }
    .mwt-save-btn.is-danger:hover:not(:disabled) { border-color: #e74c3c; background: #52282d; }
    .mwt-save-btn.is-sm { padding: 4px 9px; font-size: 12px; }
    .mwt-save-confirm-box {
      padding: 12px;
      border-radius: 7px;
      background: #1a2433;
      border: 1px solid #c9793a;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-confirm-box[hidden] { display: none; }
    .mwt-save-backup-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mwt-save-backup-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #243547;
    }
    .mwt-save-backup-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1 1 280px;
    }
    .mwt-save-backup-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .mwt-save-backup-sub {
      font-size: 12px;
      color: #8fa3b4;
      word-break: break-word;
    }
    .mwt-save-empty {
      padding: 18px 12px;
      text-align: center;
      color: #7f95a9;
      font-size: 13px;
      background: #0e1620;
      border: 1px dashed #2b3e52;
      border-radius: 7px;
    }
    .mwt-slot-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-slot-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 600px) {
      .mwt-slot-grid { grid-template-columns: 1fr; }
    }
    .mwt-slot-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 9px 10px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #2b3f54;
      transition: border-color .15s, background .15s;
    }
    .mwt-slot-card.is-selected {
      border-color: #ff9d50;
      background: #172331;
    }
    .mwt-slot-card.is-empty {
      opacity: 0.58;
      border-style: dashed;
      border-color: #243445;
    }
    .mwt-slot-card.is-conflict {
      border-color: #e74c3c;
      background: rgba(231, 76, 60, 0.12);
    }
    .mwt-slot-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-slot-check-label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 13px;
      color: #e3edf5;
      min-width: 0;
    }
    .mwt-slot-check-label input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: #ff9d50;
      cursor: pointer;
      margin: 0;
      flex: 0 0 auto;
    }
    .mwt-slot-check-label strong { color: #ff9d50; }
    .mwt-slot-target {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #9cb3c7;
    }
    .mwt-slot-target select {
      background: #192635;
      color: #e6f0f8;
      border: 1px solid #3c546e;
      border-radius: 4px;
      padding: 2px 6px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .mwt-slot-target select:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-slot-sub {
      font-size: 11.5px;
      color: #8fa3b4;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 10px;
    }
    .mwt-slot-hint { font-size: 11.5px; }
    .mwt-slot-hint.is-ok { color: #8be5ae; }
    .mwt-slot-hint.is-warn { color: #ffbe88; }
    .mwt-slot-hint.is-err { color: #ff9c94; font-weight: 600; }
    .mwt-save-guard-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10120;
      background: rgba(4, 8, 14, 0.84);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 18px;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #e4eef7;
    }
    .mwt-save-guard-backdrop[hidden] { display: none; }
    .mwt-save-guard-box {
      width: min(480px, 100%);
      background: #141e2b;
      border: 2px solid #e74c3c;
      border-radius: 10px;
      padding: 20px 22px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .mwt-save-guard-box h3 {
      margin: 0;
      font-size: 17px;
      color: #ff9c94;
    }
    .mwt-save-guard-box p {
      margin: 0;
      font-size: 13.5px;
      color: #d6e3ef;
    }
    .mwt-save-guard-warn {
      padding: 10px 12px;
      border-radius: 6px;
      background: rgba(231, 76, 60, 0.16);
      border-left: 3px solid #e74c3c;
      color: #ffc5bf;
      font-size: 13px;
    }
  `;
  document.head.append(style);
}

export function mountSaveUI({ button, saveManager, statusEl, onRequestReload, isInGameSession, resetToTitleScreen } = {}) {
  injectSaveUiStyles();
  const reloadFn = typeof onRequestReload === 'function' ? onRequestReload : () => location.reload();
  const inGameFn = typeof isInGameSession === 'function' ? isInGameSession : () => false;

  async function ensureSafeTitleScreenBeforeMutation() {
    if (inGameFn() && typeof resetToTitleScreen === 'function') {
      await resetToTitleScreen();
      return true;
    }
    return false;
  }

  if (button) {
    button.disabled = false;
    button.title = '打开官方存档管理与备份保险箱';
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'mwt-save-modal';
  backdrop.className = 'mwt-save-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="mwt-save-dialog" role="dialog" aria-modal="true" aria-label="存档管理与备份保险箱">
      <div class="mwt-save-header">
        <h2>官方存档管理 <b>· 备份保险箱</b></h2>
        <button type="button" class="mwt-save-close" data-action="close">关闭 (Esc)</button>
      </div>
      <div class="mwt-save-body">
        <div id="mwt-save-reload-banner" class="mwt-save-banner" hidden>
          <span id="mwt-save-reload-text">存档已更新！关掉本窗口后，直接点主题界面的「读取存档」即可载入最新存档。</span>
          <button type="button" class="mwt-save-btn is-primary" data-action="reload-now">整页刷新</button>
        </div>
        <div id="mwt-save-toast" class="mwt-save-toast" hidden></div>

        <section id="mwt-save-current" class="mwt-save-card"></section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title">快捷操作（与端游 game_save.bin 100% 互通）</span>
          </div>
          <div class="mwt-save-actions">
            <button type="button" class="mwt-save-btn is-primary" data-action="export">导出 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="import">导入 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="backup-now">立即手动备份</button>
            <button type="button" class="mwt-save-btn" data-action="export-vault">打包下载全部备份</button>
            <button type="button" class="mwt-save-btn is-danger" data-action="clear-primary">重置为初始空档</button>
          </div>
          <input type="file" id="mwt-save-file-input" accept=".bin,application/octet-stream,*/*" hidden>

          <div id="mwt-save-import-preview" class="mwt-save-confirm-box" hidden></div>
          <div id="mwt-save-inline-confirm" class="mwt-save-confirm-box" hidden></div>
        </section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title" id="mwt-save-backups-title">历史备份保险箱</span>
            <span class="mwt-save-pill">每次导入 / 回滚 / 清空前自动保护</span>
          </div>
          <div id="mwt-save-backups" class="mwt-save-backup-list"></div>
        </section>
      </div>
    </div>
  `;
  document.body.append(backdrop);

  const reloadBanner = backdrop.querySelector('#mwt-save-reload-banner');
  const reloadTextEl = backdrop.querySelector('#mwt-save-reload-text');
  const toastEl = backdrop.querySelector('#mwt-save-toast');
  const currentEl = backdrop.querySelector('#mwt-save-current');
  const fileInput = backdrop.querySelector('#mwt-save-file-input');
  const importPreviewEl = backdrop.querySelector('#mwt-save-import-preview');
  const inlineConfirmEl = backdrop.querySelector('#mwt-save-inline-confirm');
  const backupsTitleEl = backdrop.querySelector('#mwt-save-backups-title');
  const backupsEl = backdrop.querySelector('#mwt-save-backups');

  // 独立防呆二次确认弹窗（z-index 高于存档弹窗）：游玩中替换/覆盖/回滚/重置主存档前必弹「是 / 否」
  const guardBackdrop = document.createElement('div');
  guardBackdrop.id = 'mwt-save-guard-modal';
  guardBackdrop.className = 'mwt-save-guard-backdrop';
  guardBackdrop.hidden = true;
  guardBackdrop.innerHTML = `
    <div class="mwt-save-guard-box" role="alertdialog" aria-modal="true" aria-label="主存档替换防呆确认">
      <h3 id="mwt-save-guard-title">⚠️ 您正在游玩的主存档即将被替换</h3>
      <p id="mwt-save-guard-desc"></p>
      <div class="mwt-save-guard-warn" id="mwt-save-guard-warn">
        检测到本轮已经进入过存档。点击「是」将会强制退出当前进度、重新载入主题界面（约 1 秒），并替换当前主存档；如有未保存的关卡进度，请先点「否」回游戏保存。
      </div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn is-danger" data-guard-action="yes">是，确认替换并退回主题界面</button>
        <button type="button" class="mwt-save-btn" data-guard-action="no">否，取消操作</button>
      </div>
    </div>
  `;
  document.body.append(guardBackdrop);

  const guardTitleEl = guardBackdrop.querySelector('#mwt-save-guard-title');
  const guardDescEl = guardBackdrop.querySelector('#mwt-save-guard-desc');
  const guardYesBtn = guardBackdrop.querySelector('[data-guard-action="yes"]');
  let guardResolve = null;

  function askInGameReplaceConfirm({ title, desc, yesText }) {
    if (!inGameFn()) return Promise.resolve(true);
    guardTitleEl.textContent = title || '⚠️ 您正在游玩的主存档即将被替换';
    guardDescEl.textContent = desc || '继续操作将会替换您当前正在游玩的主存档，并自动退回重新载入主题界面。';
    guardYesBtn.textContent = yesText || '是，确认替换并退回主题界面';
    guardBackdrop.hidden = false;
    return new Promise(resolve => {
      guardResolve = resolve;
    });
  }

  function finishGuard(accepted) {
    guardBackdrop.hidden = true;
    if (guardResolve) {
      const fn = guardResolve;
      guardResolve = null;
      fn(Boolean(accepted));
    }
  }

  guardBackdrop.addEventListener('click', event => {
    const btn = event.target.closest('[data-guard-action]');
    if (!btn) {
      if (event.target === guardBackdrop) finishGuard(false);
      return;
    }
    finishGuard(btn.dataset.guardAction === 'yes');
  });

  let pendingImport = null; // { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap }
  let pendingConfirm = null; // { type: 'clear' | 'restore' | 'delete', backupId?, label }

  function showToast(message, tone = 'ok') {
    toastEl.dataset.tone = tone;
    toastEl.textContent = message;
    toastEl.hidden = false;
  }

  function clearToast() {
    toastEl.hidden = true;
    toastEl.textContent = '';
  }

  function hideConfirmPanels() {
    pendingImport = null;
    pendingConfirm = null;
    importPreviewEl.hidden = true;
    importPreviewEl.innerHTML = '';
    inlineConfirmEl.hidden = true;
    inlineConfirmEl.innerHTML = '';
  }

  function renderSlotsHtml(summary) {
    const slots = [...(summary?.slots || [])].sort((a, b) => getSlotDisplayNo(a) - getSlotDisplayNo(b));
    if (!slots.length) {
      return '<div class="mwt-save-slot">当前暂无已创建的角色（完成新手教程并存档后会自动显示）</div>';
    }
    return slots
      .map(
        s =>
          `<div class="mwt-save-slot">槽位 ${formatSlotNo(getSlotDisplayNo(s))} · <strong>${escapeHtml(s.playerName)}</strong> · Lv.${getSlotDisplayLevel(s)}` +
          (s.datetime ? ` · ${escapeHtml(s.datetime)}` : '') +
          '</div>',
      )
      .join('');
  }

  async function render() {
    const [status, backups] = await Promise.all([
      saveManager.getStatus(),
      saveManager.listBackups(),
    ]);

    const hasPrimary = status.hasPrimary;
    const meta = status.primaryMeta;
    const summary = meta?.summary;

    currentEl.innerHTML = `
      <div class="mwt-save-card-head">
        <span class="mwt-save-card-title">当前游戏存档状态</span>
        <span class="mwt-save-pill ${hasPrimary ? 'is-active' : ''}">${hasPrimary ? '已保存进度' : '初始空档'}</span>
      </div>
      <div class="mwt-save-meta">
        <span>存储位置：${escapeHtml(describeStorageEngine(status.storage.engine))}</span>
        <span>文件大小：${hasPrimary ? formatBytesHuman(meta.size) : '尚未生成'}</span>
        <span>最近保存：${hasPrimary ? formatDateTime(meta.updatedAt) : '暂无'}</span>
        ${hasPrimary && meta.sha256 ? `<span>校验前缀：<code>${meta.sha256.slice(0, 12)}</code></span>` : ''}
      </div>
      <div class="mwt-save-slots">${renderSlotsHtml(summary)}</div>
      <div class="mwt-save-tip">
        提示：游戏内保存进度时会自动存入当前浏览器的本地保险箱；如果你要更换电脑、换浏览器、移动 HTML 文件位置或清理浏览器数据，请先点「导出 game_save.bin」备份到电脑文件夹。
      </div>
    `;

    const exportBtn = backdrop.querySelector('[data-action="export"]');
    const backupBtn = backdrop.querySelector('[data-action="backup-now"]');
    const clearBtn = backdrop.querySelector('[data-action="clear-primary"]');
    const vaultBtn = backdrop.querySelector('[data-action="export-vault"]');
    if (exportBtn) exportBtn.disabled = !hasPrimary;
    if (backupBtn) backupBtn.disabled = !hasPrimary;
    if (clearBtn) clearBtn.disabled = !hasPrimary;
    if (vaultBtn) vaultBtn.disabled = !hasPrimary && backups.length === 0;

    backupsTitleEl.textContent = `历史备份保险箱（${backups.length} / ${status.maxBackups} 份）`;

    if (!backups.length) {
      backupsEl.innerHTML = '<div class="mwt-save-empty">还没有历史备份。你每次自动存盘、手动备份，或在导入/回滚存档前，系统都会在这里自动留一份恢复点。</div>';
    } else {
      backupsEl.innerHTML = backups
        .map(b => {
          const isProtect = b.reason !== 'auto-save';
          const summaryText = b.summary?.summaryText || '有效存档';
          return `
            <div class="mwt-save-backup-item" data-backup-row="${escapeHtml(b.id)}">
              <div class="mwt-save-backup-info">
                <div class="mwt-save-backup-top">
                  <span class="mwt-save-pill ${isProtect ? 'is-protect' : ''}">${escapeHtml(b.reasonLabel)}</span>
                  <strong>${formatDateTime(b.createdAt)}</strong>
                  <span>${formatBytesHuman(b.size)}</span>
                </div>
                <div class="mwt-save-backup-sub">${escapeHtml(summaryText)} · 校验 ${escapeHtml((b.sha256 || '').slice(0, 10))}</div>
              </div>
              <div class="mwt-save-actions">
                <button type="button" class="mwt-save-btn is-sm" data-action="restore" data-backup-id="${escapeHtml(b.id)}">回滚到此备份</button>
                <button type="button" class="mwt-save-btn is-sm" data-action="download-backup" data-backup-id="${escapeHtml(b.id)}">下载 .bin</button>
                <button type="button" class="mwt-save-btn is-sm is-danger" data-action="delete-backup" data-backup-id="${escapeHtml(b.id)}">删除</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderImportPreviewPanel() {
    if (!pendingImport) return;
    const { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap } = pendingImport;

    // 统计目标槽位冲突（两个已勾选的来源槽位指向了同一个目标槽位）
    const targetCounts = new Map();
    for (const srcIdx of checkedSet) {
      const tgt = targetMap.get(srcIdx) ?? srcIdx;
      targetCounts.set(tgt, (targetCounts.get(tgt) || 0) + 1);
    }
    const conflictTargets = new Set(
      [...targetCounts.entries()].filter(([, cnt]) => cnt > 1).map(([tgt]) => tgt),
    );

    const populatedCount = slotMap.size;
    const selectedCount = checkedSet.size;
    const hasConflict = conflictTargets.size > 0;

    const cardsHtml = [];
    for (let displayNo = 1; displayNo <= 8; displayNo++) {
      const i = displaySlotToRawIndex(displayNo);
      const slotLabel = formatSlotNo(displayNo);
      const srcSlot = slotMap.get(i) || null;
      const curSame = currentSlotMap.get(i) || null;
      if (!srcSlot) {
        const keepText = curSame
          ? `合并导入时保留当前：${curSame.playerName} Lv.${getSlotDisplayLevel(curSame)}`
          : '空槽位';
        cardsHtml.push(`
          <div class="mwt-slot-card is-empty" data-slot-index="${i}" data-display-slot="${displayNo}">
            <div class="mwt-slot-card-top">
              <span class="mwt-slot-check-label">
                <input type="checkbox" disabled>
                <span>槽位 ${slotLabel} · 导入文件中为空</span>
              </span>
            </div>
            <div class="mwt-slot-sub">${escapeHtml(keepText)}</div>
          </div>
        `);
        continue;
      }

      const checked = checkedSet.has(i);
      const tgtIdx = targetMap.get(i) ?? i;
      const tgtDisplayNo = rawIndexToDisplaySlot(tgtIdx);
      const tgtLabel = formatSlotNo(tgtDisplayNo);
      const isConflict = checked && conflictTargets.has(tgtIdx);
      const curAtTarget = currentSlotMap.get(tgtIdx) || null;

      let hintHtml = '';
      if (!checked) {
        hintHtml = '<div class="mwt-slot-hint" style="color:#7e93a6;">未勾选，本次不导入</div>';
      } else if (isConflict) {
        hintHtml = `<div class="mwt-slot-hint is-err">目标槽位 ${tgtLabel} 与其他已选项冲突，请更换写入位置</div>`;
      } else if (curAtTarget) {
        hintHtml = `<div class="mwt-slot-hint is-warn">将覆盖当前槽位 ${tgtLabel}：${escapeHtml(curAtTarget.playerName)} Lv.${getSlotDisplayLevel(curAtTarget)}</div>`;
      } else {
        hintHtml = `<div class="mwt-slot-hint is-ok">当前槽位 ${tgtLabel} 为空，将直接填入</div>`;
      }

      const optionsHtml = Array.from({ length: 8 }, (_, k) => {
        const optDisplayNo = k + 1;
        const optRawIdx = displaySlotToRawIndex(optDisplayNo);
        return `<option value="${optRawIdx}"${optRawIdx === tgtIdx ? ' selected' : ''}>槽位 ${formatSlotNo(optDisplayNo)}</option>`;
      }).join('');

      cardsHtml.push(`
        <div class="mwt-slot-card ${checked ? 'is-selected' : ''} ${isConflict ? 'is-conflict' : ''}" data-slot-index="${i}" data-display-slot="${displayNo}">
          <div class="mwt-slot-card-top">
            <label class="mwt-slot-check-label">
              <input type="checkbox" data-slot-check="${i}" data-display-slot="${displayNo}"${checked ? ' checked' : ''}>
              <span>槽位 ${slotLabel} · <strong>${escapeHtml(srcSlot.playerName)}</strong> · Lv.${getSlotDisplayLevel(srcSlot)}</span>
            </label>
            <label class="mwt-slot-target" title="默认写入原槽位，也可以改放到 01~08 任意槽位">
              <span>→</span>
              <select data-slot-target="${i}" data-display-slot="${displayNo}"${checked ? '' : ' disabled'}>${optionsHtml}</select>
            </label>
          </div>
          ${srcSlot.datetime ? `<div class="mwt-slot-sub">时间：${escapeHtml(srcSlot.datetime)}</div>` : ''}
          ${hintHtml}
        </div>
      `);
    }

    const canMerge = selectedCount > 0 && !hasConflict;
    const mergeLabel =
      selectedCount === 0
        ? '请至少勾选 1 个槽位'
        : hasConflict
          ? '请先解决目标槽位冲突'
          : `合并导入选中的 ${selectedCount} 个槽位`;

    importPreviewEl.innerHTML = `
      <div class="mwt-slot-toolbar">
        <div>
          <strong>准备导入存档：${escapeHtml(filename)}</strong>（${formatBytesHuman(bytes.byteLength)} · 含 ${populatedCount} 个有效槽位）
        </div>
        <div class="mwt-save-actions">
          <button type="button" class="mwt-save-btn is-sm" data-action="select-all-slots"${populatedCount === 0 ? ' disabled' : ''}>全选有效槽位</button>
          <button type="button" class="mwt-save-btn is-sm" data-action="select-none-slots"${selectedCount === 0 ? ' disabled' : ''}>取消全选</button>
          <button type="button" class="mwt-save-btn is-sm" data-action="reset-slot-targets"${populatedCount === 0 ? ' disabled' : ''}>恢复原槽位</button>
        </div>
      </div>
      <div class="mwt-slot-grid">${cardsHtml.join('')}</div>
      <div style="font-size:12.5px;color:#ffd7b5;">
        说明：「合并导入」只更新你勾选的槽位，其余原有角色全部保留；「整文件原样替换」会把 1~8 号槽位整体替换为导入文件。两者确认前都会先自动存一份「导入前自动保护」恢复点。${
          inGameFn()
            ? '<br><strong style="color:#ffbe85;">安全保护：检测到本轮已进入过存档，点击确认后将自动退出当前进度并重新载入主题界面（约 1 秒），防止旧内存覆盖新存档。</strong>'
            : ''
        }
      </div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn is-primary" data-action="confirm-import-slots"${canMerge ? '' : ' disabled'}>${escapeHtml(mergeLabel)}</button>
        <button type="button" class="mwt-save-btn" data-action="confirm-import">整文件原样替换（全部 8 槽）</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    importPreviewEl.hidden = false;
  }

  async function showImportPreview(filename, bytes, summary) {
    hideConfirmPanels();
    const status = await saveManager.getStatus();
    const currentSlotMap = new Map();
    for (const s of status.primaryMeta?.summary?.slots || []) {
      currentSlotMap.set(s.index, s);
    }
    const slotMap = new Map();
    const checkedSet = new Set();
    const targetMap = new Map();
    for (const s of summary?.slots || []) {
      slotMap.set(s.index, s);
      checkedSet.add(s.index);
      targetMap.set(s.index, s.index);
    }
    pendingImport = { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap };
    renderImportPreviewPanel();
  }

  function showInlineConfirm(config) {
    hideConfirmPanels();
    pendingConfirm = config;
    inlineConfirmEl.innerHTML = `
      <div><strong>${escapeHtml(config.title)}</strong></div>
      <div style="font-size:12.5px;color:#ffd7b5;">${escapeHtml(config.detail)}</div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn ${config.danger ? 'is-danger' : 'is-primary'}" data-action="confirm-inline">${escapeHtml(config.confirmText)}</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    inlineConfirmEl.hidden = false;
  }

  async function open() {
    clearToast();
    hideConfirmPanels();
    backdrop.hidden = false;
    await render();
  }

  function close() {
    hideConfirmPanels();
    backdrop.hidden = true;
  }

  if (button) {
    button.addEventListener('click', () => {
      open();
    });
  }

  backdrop.addEventListener('click', async event => {
    if (event.target === backdrop) {
      close();
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'close') {
      close();
      return;
    }
    if (action === 'reload-now') {
      reloadFn();
      return;
    }
    if (action === 'cancel-confirm') {
      hideConfirmPanels();
      return;
    }
    if (action === 'export') {
      const res = await saveManager.exportPrimary();
      if (res.ok) showToast(`已导出 ${res.filename}（${formatBytesHuman(res.size)}），可直接放到端游存档目录使用。`, 'ok');
      else showToast(res.error || '导出失败', 'warn');
      return;
    }
    if (action === 'import') {
      clearToast();
      fileInput.value = '';
      fileInput.click();
      return;
    }
    if (action === 'select-all-slots' && pendingImport) {
      pendingImport.checkedSet.clear();
      for (const idx of pendingImport.slotMap.keys()) pendingImport.checkedSet.add(idx);
      renderImportPreviewPanel();
      return;
    }
    if (action === 'select-none-slots' && pendingImport) {
      pendingImport.checkedSet.clear();
      renderImportPreviewPanel();
      return;
    }
    if (action === 'reset-slot-targets' && pendingImport) {
      for (const idx of pendingImport.slotMap.keys()) pendingImport.targetMap.set(idx, idx);
      renderImportPreviewPanel();
      return;
    }
    if (action === 'confirm-import-slots' && pendingImport) {
      const { filename, bytes, checkedSet, targetMap } = pendingImport;
      const selections = [...checkedSet]
        .sort((a, b) => a - b)
        .map(sourceIndex => ({
          sourceIndex,
          targetIndex: targetMap.get(sourceIndex) ?? sourceIndex,
        }));
      const ok = await askInGameReplaceConfirm({
        title: '⚠️ 您正在游玩的主存档即将被替换',
        desc: `即将按槽位合并导入「${filename}」中的 ${selections.length} 个槽位（导入前会自动为旧档存恢复点）。确认继续吗？`,
        yesText: '是，确认导入并退回主题界面',
      });
      if (!ok) return;
      const didReset = await ensureSafeTitleScreenBeforeMutation();
      const res = await saveManager.importSelectedSlots(bytes, selections, filename);
      if (res.ok) {
        hideConfirmPanels();
        if (reloadTextEl) {
          reloadTextEl.textContent = didReset
            ? '存档已更新并已自动退回主题界面！关掉本窗口直接点「读取存档」即可载入新进度。'
            : '存档已更新！关掉本窗口直接点主题界面的「读取存档」即可载入最新存档。';
        }
        reloadBanner.hidden = false;
        const importedDesc = res.importedSlots
          .map(s => {
            const srcNo = formatSlotNo(s.sourceDisplaySlot ?? rawIndexToDisplaySlot(s.sourceIndex));
            const tgtNo = formatSlotNo(s.targetDisplaySlot ?? rawIndexToDisplaySlot(s.targetIndex));
            return s.sourceIndex === s.targetIndex
              ? `槽位 ${tgtNo}（${s.playerName}）`
              : `槽位 ${srcNo}→${tgtNo}（${s.playerName}）`;
          })
          .join('、');
        showToast(
          `已按槽位合并导入 ${res.importedSlots.length} 个角色：${importedDesc}` +
            (res.backupCreated ? '；已自动为旧进度创建恢复点。' : '。'),
          'ok',
        );
        await render();
      } else {
        showToast(`按槽位导入失败：${res.error}`, 'error');
      }
      return;
    }
    if (action === 'confirm-import' && pendingImport) {
      const { filename, bytes } = pendingImport;
      const ok = await askInGameReplaceConfirm({
        title: '⚠️ 您正在游玩的主存档即将被整文件替换',
        desc: `即将用「${filename}」整文件替换当前的全部 8 个槽位（替换前会自动为旧档存恢复点）。确认继续吗？`,
        yesText: '是，确认替换并退回主题界面',
      });
      if (!ok) return;
      const didReset = await ensureSafeTitleScreenBeforeMutation();
      const res = await saveManager.importBytes(bytes, filename);
      hideConfirmPanels();
      if (res.ok) {
        if (reloadTextEl) {
          reloadTextEl.textContent = didReset
            ? '存档已整文件导入并已自动退回主题界面！关掉本窗口直接点「读取存档」即可载入。'
            : '存档已更新！关掉本窗口直接点主题界面的「读取存档」即可载入最新存档。';
        }
        reloadBanner.hidden = false;
        showToast(
          `已整文件导入 ${filename}（${res.summary.summaryText}）` +
            (res.backupCreated ? '，并已为旧进度创建恢复点。' : '。'),
          'ok',
        );
        await render();
      } else {
        showToast(`导入失败：${res.error}`, 'error');
      }
      return;
    }
    if (action === 'backup-now') {
      const res = await saveManager.createBackup('manual');
      if (res.ok) {
        showToast(`已创建手动备份（${formatDateTime(res.backup.createdAt)}）。`, 'ok');
        await render();
      } else {
        showToast(res.error || '创建备份失败', 'warn');
      }
      return;
    }
    if (action === 'export-vault') {
      const res = await saveManager.exportAllBackupsBundle();
      if (res.ok) {
        showToast(`已打包下载 ${res.filename}（含 ${res.count} 份历史备份${res.primaryIncluded ? '与当前主存档' : ''}）。`, 'ok');
      } else {
        showToast(res.error || '打包导出失败', 'warn');
      }
      return;
    }
    if (action === 'clear-primary') {
      showInlineConfirm({
        type: 'clear',
        title: '确认重置为初始空档？',
        detail:
          '重置后当前进度会恢复为新号，但历史备份保险箱不会被删除，且系统会先为当前进度拍一份「清空前自动保护」恢复点。' +
          (inGameFn() ? '（检测到本轮已进入过存档，确认后将自动退回并重新载入主题界面，防止旧内存覆盖。）' : ''),
        confirmText: inGameFn() ? '确认重置并退回主题界面' : '确认重置',
        danger: true,
      });
      return;
    }
    if (action === 'restore') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'restore',
        backupId: id,
        title: '确认回滚到这份历史备份？',
        detail:
          '回滚前系统会先把当前进度存成一份「回滚前自动保护」恢复点。' +
          (inGameFn() ? '（检测到本轮已进入过存档，确认后将自动退回并重新载入主题界面，防止旧内存覆盖。）' : ''),
        confirmText: inGameFn() ? '确认回滚并退回主题界面' : '确认回滚',
        danger: false,
      });
      return;
    }
    if (action === 'download-backup') {
      const id = target.dataset.backupId;
      const res = await saveManager.downloadBackup(id);
      if (res.ok) showToast(`已下载备份 ${res.filename}（改名为 game_save.bin 即可直接给端游使用）。`, 'ok');
      else showToast(res.error || '下载失败', 'error');
      return;
    }
    if (action === 'delete-backup') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'delete',
        backupId: id,
        title: '确认删除这条历史备份？',
        detail: '删除后仅移除这一条历史记录，不影响当前正在游玩的主存档。',
        confirmText: '确认删除',
        danger: true,
      });
      return;
    }
    if (action === 'confirm-inline' && pendingConfirm) {
      const job = pendingConfirm;
      if (job.type === 'clear') {
        const ok = await askInGameReplaceConfirm({
          title: '⚠️ 您正在游玩的主存档即将被清空重置',
          desc: '确认将当前主存档重置为初始空档？（旧进度会先自动存进历史备份保险箱，随时可回滚。）',
          yesText: '是，确认重置并退回主题界面',
        });
        if (!ok) return;
        hideConfirmPanels();
        const didReset = await ensureSafeTitleScreenBeforeMutation();
        const res = await saveManager.clearPrimary();
        if (res.ok) {
          if (reloadTextEl) {
            reloadTextEl.textContent = didReset
              ? '已重置为初始空档并自动退回主题界面，旧进度已安全存入历史备份保险箱。'
              : '已重置为初始空档，旧进度已自动存入历史备份保险箱。';
          }
          reloadBanner.hidden = false;
          showToast('已重置为初始空档，旧进度已自动存入历史备份保险箱。', 'ok');
          await render();
        }
      } else if (job.type === 'restore') {
        const ok = await askInGameReplaceConfirm({
          title: '⚠️ 您正在游玩的主存档即将被历史备份替换',
          desc: '确认回滚到所选历史备份？（当前进度会先自动存一份恢复点，随时可再回退。）',
          yesText: '是，确认回滚并退回主题界面',
        });
        if (!ok) return;
        hideConfirmPanels();
        const didReset = await ensureSafeTitleScreenBeforeMutation();
        const res = await saveManager.restoreBackup(job.backupId);
        if (res.ok) {
          if (reloadTextEl) {
            reloadTextEl.textContent = didReset
              ? '已回滚到历史备份并自动退回主题界面！关掉本窗口直接点「读取存档」即可载入。'
              : '已回滚到历史备份！关掉本窗口直接点主题界面的「读取存档」即可载入。';
          }
          reloadBanner.hidden = false;
          showToast(`已回滚到历史备份（${res.summary.summaryText}）。`, 'ok');
          await render();
        } else {
          showToast(res.error || '回滚失败', 'error');
        }
      } else if (job.type === 'delete') {
        hideConfirmPanels();
        const res = await saveManager.deleteBackup(job.backupId);
        if (res.ok) {
          showToast('已删除该条历史备份。', 'ok');
          await render();
        }
      }
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const checked = await saveManager.inspectFileBytes(bytes);
      if (!checked.ok) {
        hideConfirmPanels();
        showToast(`文件校验未通过，已拦截（未修改现有存档）：${checked.error}`, 'error');
        return;
      }
      clearToast();
      await showImportPreview(file.name, bytes, checked);
    } catch (err) {
      showToast(`读取文件失败：${err?.message || err}`, 'error');
    }
  });

  importPreviewEl.addEventListener('change', event => {
    if (!pendingImport) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('input[data-slot-check]')) {
      const idx = Number(target.dataset.slotCheck);
      if (target.checked) pendingImport.checkedSet.add(idx);
      else pendingImport.checkedSet.delete(idx);
      renderImportPreviewPanel();
    } else if (target.matches('select[data-slot-target]')) {
      const idx = Number(target.dataset.slotTarget);
      const tgt = Number(target.value);
      if (Number.isInteger(tgt) && tgt >= 0 && tgt <= 7) {
        pendingImport.targetMap.set(idx, tgt);
        renderImportPreviewPanel();
      }
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!guardBackdrop.hidden) finishGuard(false);
      else if (!backdrop.hidden) close();
    }
  });

  function handleSaveEvent(evt) {
    if (!evt) return;
    if (evt.type === 'saved' && statusEl && !String(statusEl.textContent || '').startsWith('错误：')) {
      const roles = evt.summary?.activeRoleCount ?? 0;
      statusEl.textContent = `已自动存档（${formatTimeShort()} · ${roles} 个角色）`;
    } else if (evt.type === 'rejected' && statusEl) {
      statusEl.textContent = `存档保护拦截：${evt.error || '数据异常'}`;
    } else if (evt.type === 'storage-warning' && statusEl) {
      statusEl.textContent = evt.message;
    }
    if (!backdrop.hidden) {
      render().catch(() => {});
    }
  }

  return {
    open,
    close,
    refresh: render,
    handleSaveEvent,
    modalEl: backdrop,
  };
}
