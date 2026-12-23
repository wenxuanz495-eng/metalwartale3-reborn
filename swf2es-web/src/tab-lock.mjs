// M3 同存档防双开活体锁（兼容 file:// 单文件与 http:// 多文件模式，极低开销）
// 机制：
// 1. 正常关闭标签页时通过 pagehide/beforeunload 0ms 释放，重开绝不误报；
// 2. 活着的标签页每 2 秒续一次心跳时间戳；异常崩溃超过 6 秒自动作废，彻底防死锁；
// 3. 新页检测到未过期占用时，主动发一条 storage 敲门消息等待 300ms 活体确认；
// 4. 提供二次确认应急接管按钮，接管后旧页立即失活锁死并禁止继续写档。

const LOCK_STYLE_ID = 'mwt-tab-lock-styles';
const HEARTBEAT_MS = 2000;
const STALE_MS = 6500;
const PROBE_WAIT_MS = 320;

function makeTabId() {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function readJsonLS(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJsonLS(key, val) {
  try {
    if (val === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

function isLocalStorageAvailable() {
  try {
    const k = '__mwt_lock_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function createTabLock({ scopeKey = 'mwt3-swf2es-save-lock-v1', onLostLock } = {}) {
  const lockKey = scopeKey;
  const pingKey = `${scopeKey}:ping`;
  const pongKey = `${scopeKey}:pong`;
  const tabId = makeTabId();
  const hasLS = isLocalStorageAvailable();

  let owned = false;
  let generation = 0;
  let timer = null;
  let lostNotified = false;
  const pongWaiters = new Map();

  function handleLost(reason) {
    if (!owned || lostNotified) return;
    owned = false;
    lostNotified = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (typeof onLostLock === 'function') {
      try {
        onLostLock(reason);
      } catch {}
    }
  }

  function writeHeartbeat() {
    if (!owned || !hasLS) return;
    const current = readJsonLS(lockKey);
    if (current && current.tabId && current.tabId !== tabId && Number(current.generation || 0) >= generation) {
      handleLost('另一个标签页已强制接管了游戏存档控制权，为防止冲突，当前页面已停止写档。');
      return;
    }
    writeJsonLS(lockKey, {
      tabId,
      generation,
      updatedAt: Date.now(),
    });
  }

  function startHeartbeat() {
    if (timer) clearInterval(timer);
    writeHeartbeat();
    timer = setInterval(writeHeartbeat, HEARTBEAT_MS);
  }

  function onStorage(event) {
    if (!hasLS || !event.key) return;
    if (event.key === pingKey && owned && event.newValue) {
      try {
        const msg = JSON.parse(event.newValue);
        if (msg && msg.from && msg.from !== tabId && msg.nonce) {
          writeJsonLS(pongKey, {
            nonce: msg.nonce,
            holder: tabId,
            generation,
            at: Date.now(),
          });
        }
      } catch {}
      return;
    }
    if (event.key === pongKey && event.newValue) {
      try {
        const msg = JSON.parse(event.newValue);
        if (msg && msg.nonce && pongWaiters.has(msg.nonce)) {
          const resolve = pongWaiters.get(msg.nonce);
          pongWaiters.delete(msg.nonce);
          resolve(msg);
        }
      } catch {}
      return;
    }
    if (event.key === lockKey && owned) {
      try {
        const cur = event.newValue ? JSON.parse(event.newValue) : null;
        if (cur && cur.tabId && cur.tabId !== tabId) {
          handleLost('检测到另一个标签页接管了存档主权，当前页面已锁定并禁止继续存盘。');
        }
      } catch {}
    }
  }

  function release() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!owned || !hasLS) {
      owned = false;
      return;
    }
    const cur = readJsonLS(lockKey);
    if (cur && cur.tabId === tabId) {
      writeJsonLS(lockKey, null);
    }
    owned = false;
  }

  if (hasLS) {
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', release);
    window.addEventListener('beforeunload', release);
  }

  function probeLiveHolder() {
    return new Promise(resolve => {
      const nonce = `${tabId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const t = setTimeout(() => {
        pongWaiters.delete(nonce);
        resolve(null);
      }, PROBE_WAIT_MS);
      pongWaiters.set(nonce, msg => {
        clearTimeout(t);
        resolve(msg);
      });
      writeJsonLS(pingKey, { from: tabId, nonce, at: Date.now() });
    });
  }

  async function acquire() {
    if (!hasLS) {
      owned = true;
      return { acquired: true, degraded: true };
    }

    const now = Date.now();
    const cur = readJsonLS(lockKey);
    const hasOtherRecord = cur && cur.tabId && cur.tabId !== tabId;

    if (!hasOtherRecord) {
      generation = Number(cur?.generation || 0) + 1;
      owned = true;
      lostNotified = false;
      startHeartbeat();
      return { acquired: true };
    }

    const age = now - Number(cur.updatedAt || 0);
    // 先发一次 320ms 活体敲门探测（即便时间戳未过期，也能区分活页和刚崩掉的旧页）
    const pong = await probeLiveHolder();
    if (pong && pong.holder && pong.holder !== tabId) {
      return {
        acquired: false,
        liveConfirmed: true,
        holderId: pong.holder,
        holderUpdatedAt: cur.updatedAt,
      };
    }

    // 没收到回话：如果心跳已经超过 6.5 秒，判定旧页已异常退出，自动清理死锁放行
    const curAfter = readJsonLS(lockKey);
    const freshAge = curAfter ? Date.now() - Number(curAfter.updatedAt || 0) : STALE_MS + 1;
    if (!curAfter || curAfter.tabId === tabId || freshAge > STALE_MS) {
      generation = Number(curAfter?.generation || 0) + 1;
      owned = true;
      lostNotified = false;
      startHeartbeat();
      return { acquired: true, recoveredStale: true };
    }

    // 心跳还在 6.5 秒内且刚续过（例如旧页正在短暂卡顿或文件页 storage 事件受限）
    return {
      acquired: false,
      liveConfirmed: false,
      holderId: curAfter.tabId,
      holderUpdatedAt: curAfter.updatedAt,
    };
  }

  function forceTakeover() {
    if (!hasLS) {
      owned = true;
      return { acquired: true };
    }
    const cur = readJsonLS(lockKey);
    generation = Number(cur?.generation || 0) + 1;
    owned = true;
    lostNotified = false;
    startHeartbeat();
    return { acquired: true, forced: true };
  }

  return {
    tabId,
    isOwned: () => owned,
    acquire,
    forceTakeover,
    release,
  };
}

function injectLockStyles() {
  if (document.getElementById(LOCK_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = LOCK_STYLE_ID;
  style.textContent = `
    .mwt-lock-overlay {
      position: fixed;
      inset: 0;
      z-index: 20000;
      background: rgba(6, 10, 16, 0.92);
      backdrop-filter: blur(4px);
      display: grid;
      place-items: center;
      padding: 20px;
      font: 14px/1.6 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #d6e2ec;
    }
    .mwt-lock-overlay[hidden] { display: none; }
    .mwt-lock-card {
      width: min(520px, 100%);
      background: #121c29;
      border: 1px solid #d9752b;
      border-radius: 12px;
      padding: 22px 24px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-lock-card h2 {
      margin: 0;
      font-size: 18px;
      color: #ffb878;
    }
    .mwt-lock-card p {
      margin: 0;
      color: #bfd0de;
      font-size: 13.5px;
    }
    .mwt-lock-note {
      padding: 10px 12px;
      border-radius: 7px;
      background: #0b121b;
      border-left: 3px solid #ff9d50;
      font-size: 12.5px;
      color: #9cb3c7;
    }
    .mwt-lock-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 4px;
    }
    .mwt-lock-btn {
      padding: 8px 15px;
      border-radius: 6px;
      border: 1px solid #445c76;
      background: #223040;
      color: #fff;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-lock-btn:hover { border-color: #ff9d50; }
    .mwt-lock-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      font-weight: 600;
    }
    .mwt-lock-btn.is-danger {
      background: #3f2025;
      border-color: #a64650;
      color: #ffc2c7;
    }
    .mwt-lock-confirm {
      padding: 12px;
      border-radius: 7px;
      background: #23161b;
      border: 1px solid #b94a55;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 13px;
      color: #ffd3d7;
    }
    .mwt-lock-confirm[hidden] { display: none; }
  `;
  document.head.append(style);
}

export function createTabLockOverlay({ tabLock, onAcquired } = {}) {
  injectLockStyles();
  const overlay = document.createElement('div');
  overlay.id = 'mwt-tab-lock-overlay';
  overlay.className = 'mwt-lock-overlay';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="mwt-lock-card" role="alertdialog" aria-modal="true" aria-label="同存档防双开保护">
      <h2 id="mwt-lock-title">检测到另一个标签页正在运行本游戏</h2>
      <p id="mwt-lock-desc">为防止同时打开两个游戏页面读写同一份浏览器存档导致进度互相覆盖，当前页面已暂时锁定，禁止进入游戏。</p>
      <div class="mwt-lock-note" id="mwt-lock-note">
        请切回之前打开的游戏标签页继续游玩；如果你已经关闭了旧页面，点击下方「重新检查」即可立即进入（异常崩溃留下的占用标记也会在 6 秒后自动失效）。
      </div>
      <div class="mwt-lock-actions">
        <button type="button" class="mwt-lock-btn is-primary" data-lock-action="retry">重新检查（旧页已关闭）</button>
        <button type="button" class="mwt-lock-btn is-danger" data-lock-action="ask-takeover">强制由当前页面接管</button>
      </div>
      <div class="mwt-lock-confirm" id="mwt-lock-confirm" hidden>
        <div>确认强制接管？接管后本页将立即获得存档控制权，如果旧标签页其实还开着，它会被自动锁定并停止存盘。</div>
        <div class="mwt-lock-actions">
          <button type="button" class="mwt-lock-btn is-danger" data-lock-action="confirm-takeover">确认接管并进入</button>
          <button type="button" class="mwt-lock-btn" data-lock-action="cancel-takeover">取消</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(overlay);

  const titleEl = overlay.querySelector('#mwt-lock-title');
  const descEl = overlay.querySelector('#mwt-lock-desc');
  const noteEl = overlay.querySelector('#mwt-lock-note');
  const confirmEl = overlay.querySelector('#mwt-lock-confirm');

  let mode = 'blocked'; // 'blocked' | 'lost'

  function showBlocked(info) {
    mode = 'blocked';
    titleEl.textContent = '检测到另一个标签页正在运行本游戏';
    descEl.textContent =
      '为防止同时打开两个游戏页面读写同一份浏览器存档导致进度互相覆盖，当前页面已暂时锁定，禁止进入游戏。';
    noteEl.textContent = info?.liveConfirmed
      ? '已收到旧标签页的实时在线响应。请切回旧标签页继续游玩，或先关闭旧标签页后再点下方「重新检查」。'
      : '检测到几秒前仍有同浏览器标签页活跃。如果你刚刚关闭了旧页面，稍等片刻点「重新检查」即可进入。';
    confirmEl.hidden = true;
    overlay.hidden = false;
  }

  function showLost(reason) {
    mode = 'lost';
    titleEl.textContent = '当前页面已失去存档控制权';
    descEl.textContent =
      reason || '另一个标签页已接管游戏存档，为防止两边同时写档冲掉进度，当前页面已自动锁定并停止存盘。';
    noteEl.textContent = '你可以直接关闭本标签页，切到新接管的标签页继续游玩；如需切回本页，请先刷新或点击接管。';
    confirmEl.hidden = true;
    overlay.hidden = false;
  }

  function hide() {
    confirmEl.hidden = true;
    overlay.hidden = true;
  }

  overlay.addEventListener('click', async event => {
    const btn = event.target.closest('[data-lock-action]');
    if (!btn) return;
    const action = btn.dataset.lockAction;
    if (action === 'retry') {
      const res = await tabLock.acquire();
      if (res.acquired) {
        hide();
        if (typeof onAcquired === 'function') await onAcquired({ mode, forced: false });
      } else {
        showBlocked(res);
      }
      return;
    }
    if (action === 'ask-takeover') {
      confirmEl.hidden = false;
      return;
    }
    if (action === 'cancel-takeover') {
      confirmEl.hidden = true;
      return;
    }
    if (action === 'confirm-takeover') {
      tabLock.forceTakeover();
      hide();
      if (typeof onAcquired === 'function') await onAcquired({ mode, forced: true });
    }
  });

  return {
    overlayEl: overlay,
    showBlocked,
    showLost,
    hide,
  };
}
