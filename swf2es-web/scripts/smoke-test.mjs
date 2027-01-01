#!/usr/bin/env node
// 浏览器冒烟验收：依次验证多文件目录模式与单文件 HTML 模式。
// 仅依赖 Node 24 内置模块，并从工具区动态加载 playwright-core。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { startServer } from './serve.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const distDir = path.join(webRoot, 'dist');
const multiShot = path.join(distDir, 'smoke-multi.png');
const singleShot = path.join(distDir, 'smoke-single.png');
const saveModalShot = path.join(distDir, 'smoke-save-modal.png');
const saveGuardShot = path.join(distDir, 'smoke-save-guard.png');
const modifierModalShot = path.join(distDir, 'smoke-modifier-modal.png');
const tabLockShot = path.join(distDir, 'smoke-tab-lock.png');
const singleHtml = path.join(distDir, 'MWT3-swf2es-single.html');
const reportFile = path.join(distDir, 'smoke-report.json');

const repoRoot = path.resolve(webRoot, '..');

function isDirectory(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function resolveDependencyDir(pkgName) {
  const roots = [];
  const envDir = process.env.MWT_WEB_TOOLS?.trim();
  if (envDir) {
    const resolved = path.resolve(envDir);
    if (isDirectory(resolved)) roots.push(resolved);
  }
  for (const nodeModulesDir of [path.join(webRoot, 'node_modules'), path.join(repoRoot, 'node_modules')]) {
    if (isDirectory(nodeModulesDir)) roots.push(nodeModulesDir);
  }
  for (let depth = 1; depth <= 4; depth++) {
    const baseDir = path.resolve(repoRoot, ...Array(depth).fill('..'));
    const webToolsDir = path.join(baseDir, 'web-tools');
    if (isDirectory(webToolsDir)) roots.push(webToolsDir);
  }

  const checked = [];
  for (const root of roots) {
    for (const candidate of [
      path.join(root, 'swf2es-packages', 'node_modules', pkgName),
      path.join(root, 'node_modules', pkgName),
      path.join(root, pkgName),
    ]) {
      checked.push(candidate);
      if (isDirectory(candidate)) return candidate;
    }
  }

  const inspected = checked.length > 0 ? checked.join('、') : '未发现可用的工具目录或 node_modules';
  throw new Error(
    `未找到 ${pkgName} 依赖（已检查：${inspected}）。` +
    '请设置环境变量 `MWT_WEB_TOOLS` 指向依赖目录，或在 `swf2es-web/` 下安装 `swf2es` 与 `playwright-core`。',
  );
}

function findBrowser() {
  const candidates = [
    process.env.MWT_BROWSER_EXE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`未找到 Edge 或 Chrome，已检查：${candidates.join('、')}`);
}

async function loadPlaywright() {
  const playwrightDir = resolveDependencyDir('playwright-core');
  const mjs = path.join(playwrightDir, 'index.mjs');
  if (fs.existsSync(mjs)) return import(pathToFileURL(mjs).href);

  const cjs = path.join(playwrightDir, 'index.js');
  if (fs.existsSync(cjs)) {
    const require = createRequire(import.meta.url);
    return require(cjs);
  }
  throw new Error(`未找到 playwright-core：${playwrightDir}`);
}

async function runSaveM2Test(page, { captureModalShot = false }) {
  const details = {};

  // 1. 生成两份真实同构的 game_save.bin 测试样本（在页面内通过 MwtSave 生成，测试端到端编解码）
  const prep = await page.evaluate(async () => {
    const saveA = await window.MwtSave.encodeMinimalTestSaveV2([
      { index: 2, playerName: '苍翼测试号', level: 36, datetime: '2026-12-23 18:20:00' },
    ]);
    const saveB = await window.MwtSave.encodeMinimalTestSaveV2([
      { index: 1, playerName: '端游老档一号', level: 88, datetime: '2026-12-23 18:25:00' },
      { index: 4, playerName: '端游副号', level: 45, datetime: '2026-12-23 18:26:00' },
    ]);
    const shaA = window.MwtSave.sha256Hex(saveA);
    const shaB = window.MwtSave.sha256Hex(saveB);

    // 模拟游戏 POST api/game-save 写入 saveA
    const postRes = await fetch('api/game-save', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: saveA,
    });
    const postJson = await postRes.json();

    // 立刻 GET api/game-save 核对逐字节一致
    const getRes = await fetch('api/game-save');
    const gotBytes = new Uint8Array(await getRes.arrayBuffer());
    const gotSha = window.MwtSave.sha256Hex(gotBytes);

    // 测试游戏内备份接口 POST api/game-save/backup
    const bkRes = await fetch('api/game-save/backup', { method: 'POST' });
    const bkJson = await bkRes.json();

    return {
      postOk: postRes.ok && postJson.ok === true,
      getMatchImmediate: getRes.ok && gotSha === shaA && gotBytes.byteLength === saveA.byteLength,
      inGameBackupOk: bkRes.ok && bkJson.ok === true,
      shaA,
      shaB,
      b64A: window.MwtSave.bytesToBase64(saveA),
      b64B: window.MwtSave.bytesToBase64(saveB),
    };
  });
  details.postOk = prep.postOk;
  details.getMatchImmediate = prep.getMatchImmediate;
  details.inGameBackupOk = prep.inGameBackupOk;

  // 2. 刷新页面，验证持久化是否真正生效
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => window.__mwtState && window.__mwtState.started === true && window.__mwtState.frames >= 10,
    null,
    { timeout: 60000 },
  );

  const afterReload = await page.evaluate(async expectedSha => {
    const res = await fetch('api/game-save');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const sha = window.MwtSave.sha256Hex(bytes);
    const status = await window.__mwtSaveManager.getStatus();
    return {
      persisted: res.ok && sha === expectedSha,
      engine: status.storage.engine,
      activeRoles: status.primaryMeta?.summary?.activeRoleCount ?? 0,
      backupCount: status.backupCount,
    };
  }, prep.shaA);
  details.persistedAfterReload = afterReload.persisted;
  details.storageEngine = afterReload.engine;

  // 3. 打开「存档」管理弹窗，检验界面显示与拦截非法导入
  await page.click('button[data-milestone="M2"]');
  await page.waitForSelector('#mwt-save-modal:not([hidden])', { timeout: 10000 });
  const modalTextBefore = await page.textContent('#mwt-save-current');
  details.modalShowsRole = Boolean(
    modalTextBefore && modalTextBefore.includes('槽位 01') && modalTextBefore.includes('苍翼测试号') && modalTextBefore.includes('Lv.37'),
  );

  // 上传一个假冒的损坏文件，确认被拦截且主档不受影响
  await page.setInputFiles('#mwt-save-file-input', {
    name: 'broken.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('this is NOT a valid mwt3 save file'),
  });
  await page.waitForSelector('#mwt-save-toast:not([hidden])', { timeout: 5000 });
  const badToast = await page.textContent('#mwt-save-toast');
  const stillShaA = await page.evaluate(async () => {
    const b = await window.__mwtSaveManager.getPrimaryBytes();
    return b ? window.MwtSave.sha256Hex(b) : null;
  });
  details.rejectsInvalidImport = Boolean(badToast && badToast.includes('拦截')) && stillShaA === prep.shaA;

  // 4. 通过弹窗测试「按槽位勾选合并导入」（当前为 saveA 槽位 1，从 saveB 中只勾选槽位 5，保留原槽位 1，且验证跨槽位写入）
  const bufB = Buffer.from(prep.b64B, 'base64');
  await page.setInputFiles('#mwt-save-file-input', {
    name: 'game_save.bin',
    mimeType: 'application/octet-stream',
    buffer: bufB,
  });
  await page.waitForSelector('#mwt-save-import-preview:not([hidden])', { timeout: 5000 });
  const previewText = await page.textContent('#mwt-save-import-preview');
  details.importPreviewShowsRoles = Boolean(
    previewText &&
      previewText.includes('槽位 03') &&
      previewText.includes('端游老档一号') &&
      previewText.includes('Lv.89') &&
      previewText.includes('槽位 08'),
  );

  // 取消勾选槽位 2（index=1），只保留槽位 5（index=4）并点「合并导入选中的 1 个槽位」
  await page.uncheck('#mwt-save-import-preview input[data-slot-check="1"]');
  if (captureModalShot) {
    fs.mkdirSync(path.dirname(saveModalShot), { recursive: true });
    await page.screenshot({ path: saveModalShot, fullPage: true });
  }
  await page.click('#mwt-save-import-preview [data-action="confirm-import-slots"]');
  // 此时本轮已读过档（sessionTouchedSave=true），必须先弹出「是 / 否」防呆确认弹窗！
  await page.waitForSelector('#mwt-save-guard-modal:not([hidden])', { timeout: 5000 });
  if (captureModalShot) {
    fs.mkdirSync(path.dirname(saveGuardShot), { recursive: true });
    await page.screenshot({ path: saveGuardShot, fullPage: true });
  }
  // 先点「否，取消操作」，确认主存档纹丝不动！
  await page.click('#mwt-save-guard-modal [data-guard-action="no"]');
  await page.waitForSelector('#mwt-save-guard-modal[hidden]', { state: 'attached', timeout: 5000 });
  const stillUnchangedAfterNo = await page.evaluate(async expectedSha => {
    const b = await window.__mwtSaveManager.getPrimaryBytes();
    return Boolean(b && window.MwtSave.sha256Hex(b) === expectedSha);
  }, prep.shaA);
  // 再点一次导入并在防呆弹窗点「是」，确认退回主题界面并完成按槽位合并导入！
  await page.click('#mwt-save-import-preview [data-action="confirm-import-slots"]');
  await page.waitForSelector('#mwt-save-guard-modal:not([hidden])', { timeout: 5000 });
  await page.click('#mwt-save-guard-modal [data-guard-action="yes"]');
  await page.waitForSelector('#mwt-save-import-preview[hidden]', { state: 'attached', timeout: 15000 });
  await page.waitForSelector('#mwt-save-reload-banner:not([hidden])', { timeout: 5000 });
  details.inGameSaveGuardYesNo = stillUnchangedAfterNo && (await page.evaluate(() => window.__mwtSessionInGame() === false));

  const afterSlotMerge = await page.evaluate(async () => {
    const st = await window.__mwtSaveManager.getStatus();
    const slots = st.primaryMeta?.summary?.slots || [];
    const hasSlot3 = slots.some(s => s.index === 2 && s.playerName === '苍翼测试号');
    const hasSlot5 = slots.some(s => s.index === 4 && s.playerName === '端游副号');
    const hasSlot2 = slots.some(s => s.index === 1);
    return {
      ok: slots.length === 2 && hasSlot3 && hasSlot5 && !hasSlot2,
      slots: slots.map(s => `${s.index + 1}:${s.playerName}`),
    };
  });

  // 4b. 再测试跨槽位导入（把 saveB 槽位 2 放到目标槽位 8）
  await page.setInputFiles('#mwt-save-file-input', {
    name: 'game_save_cross.bin',
    mimeType: 'application/octet-stream',
    buffer: bufB,
  });
  await page.waitForSelector('#mwt-save-import-preview:not([hidden])', { timeout: 5000 });
  await page.uncheck('#mwt-save-import-preview input[data-slot-check="4"]');
  await page.selectOption('#mwt-save-import-preview select[data-slot-target="1"]', '7');
  await page.click('#mwt-save-import-preview [data-action="confirm-import-slots"]');
  await page.waitForSelector('#mwt-save-import-preview[hidden]', { state: 'attached', timeout: 5000 });

  const afterCrossSlot = await page.evaluate(async () => {
    const st = await window.__mwtSaveManager.getStatus();
    const slots = st.primaryMeta?.summary?.slots || [];
    const hasSlot3 = slots.some(s => s.index === 2 && s.playerName === '苍翼测试号');
    const hasSlot5 = slots.some(s => s.index === 4 && s.playerName === '端游副号');
    const hasSlot8 = slots.some(s => s.index === 7 && s.playerName === '端游老档一号');
    return { ok: slots.length === 3 && hasSlot3 && hasSlot5 && hasSlot8 };
  });
  details.slotSelectiveImport = afterSlotMerge.ok && afterCrossSlot.ok;

  // 4c. 再测试「整文件原样替换」导入 saveB（100% 原始字节匹配）
  await page.setInputFiles('#mwt-save-file-input', {
    name: 'game_save_full.bin',
    mimeType: 'application/octet-stream',
    buffer: bufB,
  });
  await page.waitForSelector('#mwt-save-import-preview:not([hidden])', { timeout: 5000 });
  await page.click('#mwt-save-import-preview [data-action="confirm-import"]');
  await page.waitForSelector('#mwt-save-import-preview[hidden]', { state: 'attached', timeout: 5000 });

  // 5. 测试导出字节 100% 匹配 saveB，且存在导入前自动保护备份
  const afterImport = await page.evaluate(async ({ shaA, shaB }) => {
    const exp = await window.__mwtSaveManager.exportPrimary();
    const backups = await window.__mwtSaveManager.listBackups();
    const preImport = backups.find(b => b.reason === 'pre-import' && b.sha256 === shaA);
    return {
      exportOk: exp.ok === true && exp.filename === 'game_save.bin' && exp.sha256 === shaB,
      hasPreImportBackup: Boolean(preImport),
      preImportId: preImport?.id || null,
      backupCount: backups.length,
    };
  }, { shaA: prep.shaA, shaB: prep.shaB });
  details.exportExactMatch = afterImport.exportOk;
  details.autoPreImportBackup = afterImport.hasPreImportBackup;

  // 6. 测试重置为初始空档（自动创建 pre-clear 保护点）+ 从历史备份一键回滚回 saveA
  await page.click('#mwt-save-modal [data-action="clear-primary"]');
  await page.waitForSelector('#mwt-save-inline-confirm:not([hidden])', { timeout: 5000 });
  await page.click('#mwt-save-inline-confirm [data-action="confirm-inline"]');
  await page.waitForTimeout(300);

  const afterClear = await page.evaluate(async () => {
    const st = await window.__mwtSaveManager.getStatus();
    const bks = await window.__mwtSaveManager.listBackups();
    return {
      cleared: st.hasPrimary === false,
      hasPreClearBackup: bks.some(b => b.reason === 'pre-clear'),
    };
  });
  details.clearWithProtection = afterClear.cleared && afterClear.hasPreClearBackup;

  // 一键回滚到导入前自动保护点（saveA）
  if (afterImport.preImportId) {
    await page.click(`#mwt-save-backups [data-action="restore"][data-backup-id="${afterImport.preImportId}"]`);
    await page.waitForSelector('#mwt-save-inline-confirm:not([hidden])', { timeout: 5000 });
    await page.click('#mwt-save-inline-confirm [data-action="confirm-inline"]');
    await page.waitForTimeout(300);
  }

  const afterRestore = await page.evaluate(async expectedSha => {
    const res = await fetch('api/game-save');
    const bytes = new Uint8Array(await res.arrayBuffer());
    return {
      restoredExact: res.ok && window.MwtSave.sha256Hex(bytes) === expectedSha,
    };
  }, prep.shaA);
  details.rollbackExactMatch = afterRestore.restoredExact;

  // 7. 测试防角色意外减少护栏（先导入 2 角色的 saveB，再尝试用 1 角色的 saveA 走 POST api/game-save，必须被拦截）
  const guardOk = await page.evaluate(async ({ b64A, b64B }) => {
    const bytesA = window.MwtSave.base64ToBytes(b64A);
    const bytesB = window.MwtSave.base64ToBytes(b64B);
    await window.__mwtSaveManager.importBytes(bytesB, 'two-roles.bin');
    const res = await fetch('api/game-save', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: bytesA,
    });
    const current = await window.__mwtSaveManager.getPrimaryBytes();
    return res.status === 400 && window.MwtSave.sha256Hex(current) === window.MwtSave.sha256Hex(bytesB);
  }, { b64A: prep.b64A, b64B: prep.b64B });
  details.destructiveRoleDropGuard = guardOk;

  // 关闭弹窗
  await page.click('#mwt-save-modal [data-action="close"]');

  const allKeys = [
    'postOk',
    'getMatchImmediate',
    'inGameBackupOk',
    'persistedAfterReload',
    'modalShowsRole',
    'rejectsInvalidImport',
    'importPreviewShowsRoles',
    'inGameSaveGuardYesNo',
    'slotSelectiveImport',
    'exportExactMatch',
    'autoPreImportBackup',
    'clearWithProtection',
    'rollbackExactMatch',
    'destructiveRoleDropGuard',
  ];
  return {
    ok: allKeys.every(k => details[k] === true),
    details,
  };
}

async function runModifierM3Test(context, page, { url, captureModalShot = false }) {
  const details = {};

  // 1. 先准备一份带完整背包结构的存档，并确保 sessionTouchedSave === true（模拟游玩中）
  await page.evaluate(async () => {
    const richSave = await window.MwtSave.encodeMinimalTestSaveV2([
      {
        index: 2,
        playerName: '修改测试号',
        level: 49,
        extraData: {
          GCoin: 100,
          GCoin2: 100,
          MCoin: 50,
          MCoin2: 50,
          propsItems: { arr: [], bagMaxNum: 100, lastID: 1 },
          materialsItems: {
            arr: [
              { id: '1', name: 'green_chip', cnName: '绿色芯片', type: 'chip', affixLevel: 59, nowNum: 1, addArr: ['dps:1800'] },
            ],
            bagMaxNum: 100,
            lastID: 2,
          },
          armsItems: { arr: [], equArr: [], bagMaxNum: 50, lastID: 1 },
          subItems: { arr: [], equArr: [], bagMaxNum: 50, lastID: 1 },
          carItems: { arr: [], equArr: [], bagMaxNum: 50, lastID: 1 },
        },
      },
    ]);
    await window.__mwtSaveManager.importBytes(richSave, 'm3-base.bin');
    await fetch('api/game-save'); // 触发 sessionTouchedSave = true
  });

  // 2. 游玩中点「修改器」必须先弹出强制安全警告框，点确认后干净退回标题界面并打开修改器
  await page.click('button[data-milestone="M3"]');
  await page.waitForSelector('#mwt-modifier-gate:not([hidden])', { timeout: 5000 });
  details.inGameGateTriggered = true;

  await page.click('#mwt-modifier-gate [data-gate-action="confirm"]');
  await page.waitForSelector('#mwt-modifier-modal:not([hidden])', { timeout: 20000 });
  const afterReset = await page.evaluate(() => ({
    inGame: window.__mwtSessionInGame(),
    started: window.__mwtState?.started === true,
  }));
  details.resetToTitleClean = afterReset.inGame === false && afterReset.started === true;

  // 3. 在「常用基础」改 G 币 / M 币并保存，验证镜像字段 GCoin2/MCoin2 与修改前自动备份
  await page.fill('#mwt-mod-tab-basic input[data-basic-path="GCoin"]', '554433');
  await page.dispatchEvent('#mwt-mod-tab-basic input[data-basic-path="GCoin"]', 'change');
  await page.fill('#mwt-mod-tab-basic input[data-basic-path="MCoin"]', '998877');
  await page.dispatchEvent('#mwt-mod-tab-basic input[data-basic-path="MCoin"]', 'change');
  await page.click('#mwt-modifier-modal [data-mod-action="save-all"]');
  await page.waitForSelector('#mwt-mod-toast[data-tone="ok"]:not([hidden])', { timeout: 5000 });

  if (captureModalShot) {
    fs.mkdirSync(path.dirname(modifierModalShot), { recursive: true });
    await page.screenshot({ path: modifierModalShot, fullPage: true });
  }

  // 4. 在「开关与剧情」先确认新/旧存档默认勾选「跟随关卡」，再开无敌 + 固定钻石 VIP 并保存
  await page.click('#mwt-modifier-modal [data-mod-tab="features"]');
  const defaultFollowChecked = await page.evaluate(() => {
    const r = document.querySelector('#mwt-mod-tab-features input[name="mwtModVip"][value="-1"]');
    return Boolean(r && r.checked);
  });
  await page.check('#mwt-mod-tab-features input[data-flag-key="modGod"]');
  await page.check('#mwt-mod-tab-features input[name="mwtModVip"][value="4"]');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-features"]');
  await page.waitForTimeout(250);

  // 5. 在「道具与定制」发 1 张研发升级卡、发擎天柱战车、发龙之怒主武器
  await page.click('#mwt-modifier-modal [data-mod-tab="items"]');
  await page.click('#mwt-mod-tab-items [data-mod-action="card-delta"][data-card="research_upgrade_card"][data-delta="1"]');
  await page.waitForTimeout(200);
  await page.selectOption('#mwt-mod-custom-car', 'optimusPrime');
  await page.click('#mwt-mod-tab-items [data-mod-action="add-custom-car"]');
  await page.waitForTimeout(200);
  await page.selectOption('#mwt-mod-custom-weapon', '0');
  await page.click('#mwt-mod-tab-items [data-mod-action="add-custom-weapon"]');
  await page.waitForTimeout(200);

  // 6. 校验全部修改落盘 + 镜像同步 + pre-modifier 自动备份存在
  const verified = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    const bks = await window.__mwtSaveManager.listBackups();
    return {
      currencySync: d?.GCoin === 554433 && d?.GCoin2 === 554433 && d?.MCoin === 998877 && d?.MCoin2 === 998877,
      featuresOk: d?.modGod === true && d?.vipData?.nowVip === 'vipCard_14',
      gearAndCardOk:
        Boolean(d?.carItems?.arr?.some(c => c && c.baseLabel === 'optimusPrime')) &&
        Boolean(d?.armsItems?.arr?.some(w => w && w.baseLabel === 'dragonHead_lv1')) &&
        Boolean(d?.propsItems?.arr?.some(p => p && p.name === 'research_upgrade_card' && p.nowNum >= 1)),
      hasPreModifierBackup: bks.some(b => b.reason === 'pre-modifier'),
    };
  });
  details.currencySync = verified.currencySync;
  details.featuresOk = defaultFollowChecked && verified.featuresOk;
  details.gearAndCardOk = verified.gearAndCardOk;
  details.hasPreModifierBackup = verified.hasPreModifierBackup;

  // 关闭修改器弹窗，再测一次“标题界面未进档直接点开”（不应弹出警告门）
  await page.click('#mwt-modifier-modal [data-mod-action="close"]');
  await page.click('button[data-milestone="M3"]');
  await page.waitForSelector('#mwt-modifier-modal:not([hidden])', { timeout: 5000 });
  const gateHiddenOnTitle = await page.evaluate(() => Boolean(document.getElementById('mwt-modifier-gate')?.hidden));
  details.titleDirectOpen = gateHiddenOnTitle;
  await page.click('#mwt-modifier-modal [data-mod-action="close"]');

  // 6b. 综合校验：双战役精准跳关 + VIP 跟随关卡 + 独立解锁序章（含右上角总保存）+ 全局覆盖联动
  await page.click('button[data-milestone="M3"]');
  await page.waitForSelector('#mwt-modifier-modal:not([hidden])', { timeout: 5000 });
  await page.click('#mwt-modifier-modal [data-mod-tab="features"]');
  await page.waitForSelector('#mwt-mod-tab-features #mwt-mod-story', { timeout: 5000 });
  const waitOkToast = text =>
    page.waitForFunction(
      expected => {
        const el = document.getElementById('mwt-mod-toast');
        return Boolean(el && !el.hidden && el.dataset.tone === 'ok' && el.textContent.includes(expected));
      },
      text,
      { timeout: 10000 },
    );

  // 先把进度推到月球危机最后一关 170（攻占大厅下），验证双战役解锁与 +100 偏移
  await page.selectOption('#mwt-mod-tab-features #mwt-mod-story', '170');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-story"]');
  await waitOkToast('剧情进度已设为「月球危机 · 第十四章 42-攻占大厅下」');
  await page.waitForTimeout(350);

  const storyFull = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    const so = d?.newLevelData?.scoreObj || {};
    return {
      p1Lock: d?.newLevelData?.p1?.lockNum,
      p2Lock: d?.newLevelData?.p2?.lockNum,
      p2_0_200: so.p2_0_200,
      unlockAll: d?.modUnlockAll,
      allPassed: d?.modAllLevelsPassed,
    };
  });

  // 再切 VIP 为「跟随关卡」并把剧情回调到第 27 关（第四章 6-铁鸦的末日），验证后续关卡干净锁定且 VIP 自动变为青铜（vipCard_11）
  await page.check('#mwt-mod-tab-features input[name="mwtModVip"][value="-1"]');
  await page.selectOption('#mwt-mod-tab-features #mwt-mod-story', '27');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-story"]');
  await waitOkToast('剧情进度已设为「自由之心 · 第四章 6-铁鸦的末日」');
  await page.waitForTimeout(350);

  const storyRollback = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    const so = d?.newLevelData?.scoreObj || {};
    return {
      p1Lock: d?.newLevelData?.p1?.lockNum,
      p2Lock: d?.newLevelData?.p2?.lockNum,
      p1_0_27: so.p1_0_27,
      hasP1_0_28: Object.prototype.hasOwnProperty.call(so, 'p1_0_28'),
      hasP2_0_200: Object.prototype.hasOwnProperty.call(so, 'p2_0_200'),
      vipNow: d?.vipData?.nowVip,
      vipFollow: d?.modVipFollowStory,
      vipExp: d?.vipData?.experienceTime,
      vipBuff: d?.vipData?.buffTime,
    };
  });

  const storyProgressOk =
    storyFull.p1Lock === 70 &&
    storyFull.p2Lock === 101 &&
    Number(storyFull.p2_0_200) >= 0 &&
    storyFull.unlockAll === false &&
    storyFull.allPassed === false &&
    storyRollback.p1Lock === 29 &&
    storyRollback.p2Lock === 0 &&
    Number(storyRollback.p1_0_27) >= 0 &&
    storyRollback.hasP1_0_28 === false &&
    storyRollback.hasP2_0_200 === false &&
    storyRollback.vipNow === 'vipCard_11' &&
    storyRollback.vipFollow === true &&
    storyRollback.vipExp === -100 &&
    storyRollback.vipBuff === -100;

  // 显式点击「跟随关卡」+「保存开关与 VIP」，校验 modVipFollowStory 持久化且 VIP 不会被 FTimer 清空
  await page.check('#mwt-mod-tab-features input[name="mwtModVip"][value="-1"]');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-features"]');
  await waitOkToast('已保存功能开关与 VIP 设置');
  await page.waitForTimeout(350);
  const followSaveOk = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    return {
      follow: d?.modVipFollowStory,
      vipNow: d?.vipData?.nowVip,
      vipExp: d?.vipData?.experienceTime,
      vipBuff: d?.vipData?.buffTime,
    };
  });

  // 勾选「解锁序章」后直接点「应用剧情进度」，校验跨按钮保存不会丢失 modUnlockPrologue
  await page.check('#mwt-mod-tab-features input[data-flag-key="modUnlockPrologue"]');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-story"]');
  await waitOkToast('剧情进度已设为「自由之心 · 第四章 6-铁鸦的末日」');
  await page.waitForTimeout(350);
  const prologueAfterStoryOk = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    return {
      prologue: d?.modUnlockPrologue,
      follow: d?.modVipFollowStory,
      vipNow: d?.vipData?.nowVip,
      vipExp: d?.vipData?.experienceTime,
    };
  });

  // 独立勾选「解锁序章」并测试右上角总保存按钮「保存修改（自动备份）」也能生效
  await page.check('#mwt-mod-tab-features input[data-flag-key="modUnlockPrologue"]');
  await page.click('#mwt-modifier-modal [data-mod-action="save-all"]');
  await waitOkToast('已保存当前修改');
  await page.waitForTimeout(350);
  const prologueOk = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    return { prologue: d?.modUnlockPrologue, unlockAll: d?.modUnlockAll };
  });

  // 勾选「关卡全解锁」，验证前端立即进入覆盖状态并保存强制解锁序章
  await page.check('#mwt-mod-tab-features input[data-flag-key="modUnlockAll"]');
  const overrideUiOk = await page.evaluate(() => {
    const storySel = document.querySelector('#mwt-mod-tab-features #mwt-mod-story');
    const saveBtn = document.querySelector('#mwt-mod-tab-features [data-mod-action="save-story"]');
    const banner = document.querySelector('#mwt-mod-tab-features #mwt-mod-story-override');
    const prologueCb = document.querySelector('#mwt-mod-tab-features input[data-flag-key="modUnlockPrologue"]');
    return {
      storyDisabled: storySel?.disabled === true,
      saveDisabled: saveBtn?.disabled === true,
      bannerVisible: Boolean(banner && !banner.hidden),
      prologueChecked: prologueCb?.checked === true,
      prologueDisabled: prologueCb?.disabled === true,
    };
  });
  await page.click('#mwt-mod-tab-features [data-mod-action="save-features"]');
  await waitOkToast('已保存功能开关与 VIP 设置');
  await page.waitForTimeout(350);
  const overrideSaved = await page.evaluate(async () => {
    const bytes = await window.__mwtSaveManager.getPrimaryBytes();
    const decoded = await window.MwtSave.decodeSaveContainer(bytes);
    const d = decoded?.root?.localSlots?.[2]?.data;
    return { unlockAll: d?.modUnlockAll, prologue: d?.modUnlockPrologue };
  });

  // 收尾：取消「关卡全解锁」并恢复保存，避免影响后续测试
  await page.uncheck('#mwt-mod-tab-features input[data-flag-key="modUnlockAll"]');
  await page.click('#mwt-mod-tab-features [data-mod-action="save-features"]');
  await waitOkToast('已保存功能开关与 VIP 设置');
  await page.waitForTimeout(350);
  await page.click('#mwt-modifier-modal [data-mod-action="close"]');

  details.storyProgressOk =
    storyProgressOk &&
    followSaveOk.follow === true &&
    followSaveOk.vipNow === 'vipCard_11' &&
    followSaveOk.vipExp === -100 &&
    followSaveOk.vipBuff === -100 &&
    prologueAfterStoryOk.prologue === true &&
    prologueAfterStoryOk.follow === true &&
    prologueAfterStoryOk.vipNow === 'vipCard_11' &&
    prologueAfterStoryOk.vipExp === -100 &&
    prologueOk.prologue === true &&
    prologueOk.unlockAll === false &&
    overrideUiOk.storyDisabled &&
    overrideUiOk.saveDisabled &&
    overrideUiOk.bannerVisible &&
    overrideUiOk.prologueChecked &&
    overrideUiOk.prologueDisabled &&
    overrideSaved.unlockAll === true &&
    overrideSaved.prologue === true;

  // 7. 同浏览器双开活体锁测试：开第二个标签页 -> 被拦截锁定 -> 关第一个 -> 点重试立刻放行
  const page2 = await context.newPage();
  let dualBlocked = false;
  let unlockedAfterClose = false;
  try {
    await page2.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page2.waitForSelector('#mwt-tab-lock-overlay:not([hidden])', { timeout: 10000 });
    dualBlocked = await page2.evaluate(() => window.__mwtState?.started === false);
    if (captureModalShot) {
      fs.mkdirSync(path.dirname(tabLockShot), { recursive: true });
      await page2.screenshot({ path: tabLockShot, fullPage: true });
    }
    // 关闭第一个页面（触发 pagehide 0ms 释放锁），再在第二个页面点「重新检查」
    await page.close();
    await page2.waitForTimeout(250);
    await page2.click('#mwt-tab-lock-overlay [data-lock-action="retry"]');
    await page2.waitForSelector('#mwt-tab-lock-overlay[hidden]', { state: 'attached', timeout: 10000 });
    await page2.waitForFunction(
      () => window.__mwtState && window.__mwtState.started === true && window.__mwtState.frames >= 10,
      null,
      { timeout: 60000 },
    );
    unlockedAfterClose = true;
  } finally {
    await page2.close().catch(() => {});
  }
  details.dualTabBlocked = dualBlocked;
  details.unlockedAfterOldClosed = unlockedAfterClose;

  const allKeys = [
    'inGameGateTriggered',
    'resetToTitleClean',
    'currencySync',
    'featuresOk',
    'gearAndCardOk',
    'hasPreModifierBackup',
    'titleDirectOpen',
    'dualTabBlocked',
    'unlockedAfterOldClosed',
    'storyProgressOk',
  ];
  return {
    ok: allKeys.every(k => details[k] === true),
    details,
  };
}

async function runStabilityM4Test(page, consoleErrors = []) {
  const details = {};

  // 1. 稳定性护栏与宿主唤醒钩子必须已挂载。
  const initial = await page.evaluate(() => ({
    hasStability: Boolean(window.__mwtStability && typeof window.__mwtStability.getStats === 'function'),
    hasWakeHost: typeof window.__mwtWakeHost === 'function',
    frames: Number(window.__mwtState?.frames) || 0,
  }));
  details.hasStability = initial.hasStability;
  details.hasWakeHost = initial.hasWakeHost;

  // 2. 模拟按键卡住后失焦：必须自动补发 keyup 并清空按下表。
  const keyResult = await page.evaluate(() => {
    const before = window.__mwtStability.getStats();
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'a',
      code: 'KeyA',
      keyCode: 65,
      which: 65,
      bubbles: true,
      cancelable: true,
    }));
    const during = window.__mwtStability.getStats();
    window.dispatchEvent(new Event('blur'));
    const after = window.__mwtStability.getStats();
    return {
      pressedDuring: during.pressedCount,
      pressedAfter: after.pressedCount,
      releasedDelta: after.releasedKeysOnBlur - before.releasedKeysOnBlur,
      releasedTotal: after.releasedKeysOnBlur,
    };
  });
  details.stuckKeyReleased =
    keyResult.pressedDuring >= 1 &&
    keyResult.pressedAfter === 0 &&
    keyResult.releasedDelta >= 1 &&
    keyResult.releasedTotal >= 1;

  // 3. 模拟后台返回：focus + 手动唤醒后帧数应继续推进，且唤醒计数增加。
  const beforeWake = await page.evaluate(() => ({
    frames: Number(window.__mwtState?.frames) || 0,
    wakeCount: window.__mwtStability.getStats().wakeCount,
  }));
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.__mwtStability.triggerWake();
  });
  await page.waitForTimeout(300);
  const afterWake = await page.evaluate(() => ({
    frames: Number(window.__mwtState?.frames) || 0,
    wakeCount: window.__mwtStability.getStats().wakeCount,
  }));
  details.wakeOk = afterWake.wakeCount >= 1 && afterWake.frames > beforeWake.frames;

  // 4. 模拟 WebGL 上下文丢失/恢复钩子：计数增加、帧数继续推进且无控制台错误。
  const beforeWebgl = await page.evaluate(() => ({
    frames: Number(window.__mwtState?.frames) || 0,
    lost: window.__mwtStability.getStats().webglLostCount,
    restored: window.__mwtStability.getStats().webglRestoredCount,
  }));
  await page.evaluate(() => {
    window.__mwtOnWebglLost?.();
    window.__mwtOnWebglRestored?.();
  });
  await page.waitForTimeout(300);
  const afterWebgl = await page.evaluate(() => ({
    frames: Number(window.__mwtState?.frames) || 0,
    lost: window.__mwtStability.getStats().webglLostCount,
    restored: window.__mwtStability.getStats().webglRestoredCount,
  }));
  details.webglHooksOk =
    afterWebgl.lost >= 1 &&
    afterWebgl.restored >= 1 &&
    afterWebgl.frames > beforeWebgl.frames;
  details.consoleErrorsClean = consoleErrors.length === 0;

  const allKeys = [
    'hasStability',
    'hasWakeHost',
    'stuckKeyReleased',
    'wakeOk',
    'webglHooksOk',
    'consoleErrorsClean',
  ];
  return {
    ok: allKeys.every(k => details[k] === true),
    details,
    keyResult,
    beforeWake,
    afterWake,
    beforeWebgl,
    afterWebgl,
  };
}

async function runFpsM5Checks(page, { consoleErrors = [], pageErrors = [] } = {}) {
  const details = {};
  const modeResults = {};

  // 1. 校验 M5 控制器、全局配置与按钮可点击状态
  const initial = await page.evaluate(() => {
    const btn = document.querySelector('button[data-milestone="M5"]');
    let stored = null;
    try { stored = localStorage.getItem('mwt3:fps-mode'); } catch {}
    return {
      hasApi: Boolean(
        window.__mwtFps &&
        typeof window.__mwtFps.getMode === 'function' &&
        typeof window.__mwtFps.setMode === 'function' &&
        typeof window.__mwtFps.onFrameSnapshot === 'function',
      ),
      hasConfig: Boolean(window.__mwtFpsConfig && typeof window.__mwtFpsConfig === 'object'),
      buttonExists: Boolean(btn),
      buttonDisabled: btn?.disabled === true,
      buttonText: (btn?.textContent || '').trim(),
      mode: window.__mwtFps?.getMode?.() || null,
      config: window.__mwtFpsConfig ? { ...window.__mwtFpsConfig } : null,
      stored,
    };
  });
  details.apiMounted =
    initial.hasApi && initial.hasConfig && initial.buttonExists && !initial.buttonDisabled;

  // 2. 初始默认档位必须为 60 且补帧开启
  details.defaultMode60 =
    initial.mode === '60' &&
    initial.stored === '60' &&
    initial.config?.mode === '60' &&
    initial.config?.enabled === true &&
    Number(initial.config?.targetFps) === 60 &&
    initial.buttonText === '补帧 60Hz';

  // 3. 点击 M5 按钮打开弹窗
  await page.click('button[data-milestone="M5"]');
  await page.waitForSelector('#mwt-fps-modal:not([hidden])', { timeout: 10000 });
  details.modalOpened = true;

  // 4. 依次切换 144 / 240 / auto / off / 120，核对控制器、全局配置、localStorage 与按钮文案
  const transitions = [
    { mode: '144', enabled: true, targetFps: 144, buttonText: '补帧 144Hz' },
    { mode: '240', enabled: true, targetFps: 240, buttonText: '补帧 240Hz' },
    { mode: 'auto', enabled: true, targetFps: 240, buttonText: '补帧 自动' },
    { mode: 'off', enabled: false, targetFps: 30, buttonText: '补帧 关' },
    { mode: '120', enabled: true, targetFps: 120, buttonText: '补帧 120Hz' },
  ];
  let modeSwitchingOk = true;
  for (const item of transitions) {
    await page.click(`#mwt-fps-modal [data-fps-mode="${item.mode}"]`);
    await page.waitForTimeout(120);
    const snap = await page.evaluate(() => {
      const btn = document.querySelector('button[data-milestone="M5"]');
      let stored = null;
      try { stored = localStorage.getItem('mwt3:fps-mode'); } catch {}
      return {
        mode: window.__mwtFps?.getMode?.() || null,
        config: window.__mwtFpsConfig ? { ...window.__mwtFpsConfig } : null,
        stored,
        buttonText: (btn?.textContent || '').trim(),
        activeCard: document.querySelector('#mwt-fps-modal [data-fps-mode].is-active')?.dataset?.fpsMode || null,
        stateMode: window.__mwtState?.fpsMode ?? null,
      };
    });
    const ok =
      snap.mode === item.mode &&
      snap.config?.mode === item.mode &&
      snap.config?.enabled === item.enabled &&
      Number(snap.config?.targetFps) === item.targetFps &&
      snap.stored === item.mode &&
      snap.buttonText === item.buttonText &&
      snap.activeCard === item.mode &&
      snap.stateMode === item.mode;
    modeResults[item.mode] = { ok, snap };
    if (!ok) modeSwitchingOk = false;
  }
  details.modeSwitching = modeSwitchingOk;

  // 5. 关闭弹窗，确认帧时间日志已记录，并恢复默认 60 档
  await page.click('#mwt-fps-modal .mwt-fps-close');
  await page.waitForSelector('#mwt-fps-modal[hidden]', { state: 'attached', timeout: 5000 });
  const logInfo = await page.evaluate(() => ({
    count: window.__mwtFps?.getFrameLog?.().length || 0,
    summary: window.__mwtFps?.getStats?.() || null,
  }));
  details.frameLogRecorded = logInfo.count > 0;

  const restore = await page.evaluate(() => {
    window.__mwtFps.setMode('60');
    const btn = document.querySelector('button[data-milestone="M5"]');
    let stored = null;
    try { stored = localStorage.getItem('mwt3:fps-mode'); } catch {}
    return {
      mode: window.__mwtFps.getMode(),
      config: { ...window.__mwtFpsConfig },
      stored,
      buttonText: (btn?.textContent || '').trim(),
      framesBefore: Number(window.__mwtState?.frames) || 0,
    };
  });
  await page.waitForTimeout(500);
  const afterRestore = await page.evaluate(() => ({
    framesAfter: Number(window.__mwtState?.frames) || 0,
    stateMode: window.__mwtState?.fpsMode ?? null,
    stateInterp: window.__mwtState?.interpEnabled,
    renderFps: Number(window.__mwtState?.renderFps) || 0,
    logicFps: Number(window.__mwtState?.logicFps) || 0,
  }));
  details.restoredDefault60 =
    restore.mode === '60' &&
    restore.config?.mode === '60' &&
    restore.config?.enabled === true &&
    Number(restore.config?.targetFps) === 60 &&
    restore.stored === '60' &&
    restore.buttonText === '补帧 60Hz' &&
    afterRestore.stateMode === '60' &&
    afterRestore.stateInterp === true &&
    afterRestore.framesAfter > restore.framesBefore;

  details.consoleErrorsClean = consoleErrors.length === 0;
  details.pageErrorsClean = pageErrors.length === 0;

  const allKeys = [
    'apiMounted',
    'defaultMode60',
    'modalOpened',
    'modeSwitching',
    'frameLogRecorded',
    'restoredDefault60',
    'consoleErrorsClean',
    'pageErrorsClean',
  ];
  return {
    ok: allKeys.every(k => details[k] === true),
    details,
    modeResults,
    initial,
    logInfo: { count: logInfo.count, summary: logInfo.summary },
    afterRestore,
  };
}

async function runTouchM7Checks(page, { consoleErrors = [], pageErrors = [] } = {}) {
  const details = {};

  // 1. 确认 M7 触控控制器与按钮挂载正常
  const initSnap = await page.evaluate(() => {
    const btn = document.querySelector('button[data-milestone="M7"]');
    const root = document.querySelector('[data-mwt-touch-root]');
    return {
      hasApi: Boolean(window.__mwtTouch && typeof window.__mwtTouch.getDebugState === 'function'),
      hasButton: Boolean(btn && !btn.disabled),
      hasRoot: Boolean(root),
      debug: window.__mwtTouch?.getDebugState?.() || null,
    };
  });
  details.apiMounted = initSnap.hasApi && initSnap.hasButton && initSnap.hasRoot;

  // 2. 点击「触控」按钮打开弹窗，开启触控并依次测试 4 种操控模式
  await page.click('button[data-milestone="M7"]');
  await page.waitForSelector('#mwt-touch-modal:not([hidden])', { timeout: 8000 });
  details.modalOpened = true;

  await page.evaluate(() => window.__mwtTouch.setEnabled(true));
  const modes = ['dual-fixed', 'left-float', 'right-float', 'full-aim'];
  let modesOk = true;
  for (const m of modes) {
    await page.click(`#mwt-touch-modal [data-touch-mode="${m}"]`);
    await page.waitForTimeout(60);
    const snap = await page.evaluate(() => {
      const dbg = window.__mwtTouch.getDebugState();
      const leftZoneVis = document.querySelector('[data-mwt-touch-zone="left"]')?.style.display !== 'none';
      const rightZoneVis = document.querySelector('[data-mwt-touch-zone="right"]')?.style.display !== 'none';
      const rightStickVis = document.querySelector('[data-mwt-touch-id="rightStick"]')?.style.display !== 'none';
      return { mode: dbg.mode, leftZoneVis, rightZoneVis, rightStickVis };
    });
    if (snap.mode !== m) modesOk = false;
    if (m === 'dual-fixed' && (!snap.rightStickVis || snap.leftZoneVis || snap.rightZoneVis)) modesOk = false;
    if (m === 'left-float' && (!snap.leftZoneVis || !snap.rightStickVis)) modesOk = false;
    if (m === 'right-float' && (!snap.rightZoneVis || snap.rightStickVis)) modesOk = false;
    if (m === 'full-aim' && (snap.rightStickVis || snap.leftZoneVis || snap.rightZoneVis)) modesOk = false;
  }
  details.modesSwitched = modesOk;

  // 关闭弹窗回到 dual-fixed，验证按键合成（W/Q）、左摇杆下拉 S 脉冲、右摇杆瞄准 PointerEvent（button:-1）与失焦自动松键
  await page.click('#mwt-touch-modal [data-touch-action="close"]');
  await page.waitForSelector('#mwt-touch-modal[hidden]', { state: 'attached', timeout: 5000 });

  const inputCheck = await page.evaluate(async () => {
    window.__mwtTouch.setConfig({ enabled: true, collapsed: false, mode: 'dual-fixed', downTriggerS: true });
    const player = document.querySelector('swf2es-player');
    const canvas = player?.shadowRoot?.querySelector('canvas');
    if (!player || !canvas) return { ok: false, reason: 'missing player or canvas' };

    const keyEvents = [];
    const ptrEvents = [];
    const onKey = ev => keyEvents.push({ type: ev.type, keyCode: ev.keyCode, code: ev.code });
    const onPtr = ev => ptrEvents.push({ type: ev.type, pointerType: ev.pointerType, button: ev.button, buttons: ev.buttons });
    player.addEventListener('keydown', onKey);
    player.addEventListener('keyup', onKey);
    canvas.addEventListener('pointermove', onPtr);
    canvas.addEventListener('pointerdown', onPtr);
    canvas.addEventListener('pointerup', onPtr);

    try {
      // A. 按住「跳/反重力 W」虚拟按钮，验证 keyCode=87 且失焦自动释放
      const jumpEl = document.querySelector('[data-mwt-touch-id="jump"]');
      const jr = jumpEl.getBoundingClientRect();
      jumpEl.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 11, pointerType: 'touch', clientX: jr.left + jr.width / 2, clientY: jr.top + jr.height / 2, bubbles: true, cancelable: true,
      }));
      const activeDuringHold = window.__mwtTouch.getDebugState().activeKeys.includes('jump');
      window.dispatchEvent(new Event('blur'));
      const activeAfterBlur = window.__mwtTouch.getDebugState().activeKeys.length;

      // B. 左摇杆下拉触发 S（keyCode=83）传送门脉冲修复
      const lsEl = document.querySelector('[data-mwt-touch-id="leftStick"]');
      const lr = lsEl.getBoundingClientRect();
      const lcx = lr.left + lr.width / 2;
      const lcy = lr.top + lr.height / 2;
      lsEl.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 12, pointerType: 'touch', clientX: lcx, clientY: lcy, bubbles: true, cancelable: true,
      }));
      lsEl.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 12, pointerType: 'touch', clientX: lcx - lr.width * 0.45, clientY: lcy + lr.height * 0.45, bubbles: true, cancelable: true,
      }));
      await new Promise(r => setTimeout(r, 460));
      lsEl.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 12, pointerType: 'touch', clientX: lcx, clientY: lcy, bubbles: true, cancelable: true,
      }));
      await new Promise(r => setTimeout(r, 80));

      // C. 右摇杆推向右侧瞄准射击，验证 canvas 收到 pointerType:'mouse' 且 pointermove 的 button === -1
      const rsEl = document.querySelector('[data-mwt-touch-id="rightStick"]');
      const rr = rsEl.getBoundingClientRect();
      const rcx = rr.left + rr.width / 2;
      const rcy = rr.top + rr.height / 2;
      rsEl.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 13, pointerType: 'touch', clientX: rcx, clientY: rcy, bubbles: true, cancelable: true,
      }));
      rsEl.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 13, pointerType: 'touch', clientX: rcx + rr.width * 0.45, clientY: rcy, bubbles: true, cancelable: true,
      }));
      const aimingActive = window.__mwtTouch.getDebugState().aiming;
      rsEl.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 13, pointerType: 'touch', clientX: rcx, clientY: rcy, bubbles: true, cancelable: true,
      }));

      // D. 全屏直触瞄准（含 mouseSimulateTouch:true 防递归保护）
      window.__mwtTouch.setConfig({ mode: 'full-aim', mouseSimulateTouch: true });
      const stage = document.getElementById('stage');
      const sr = stage.getBoundingClientRect();
      const tx = sr.left + sr.width * 0.52;
      const ty = sr.top + sr.height * 0.45;
      stage.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 14, pointerType: 'mouse', clientX: tx, clientY: ty, bubbles: true, cancelable: true,
      }));
      stage.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 14, pointerType: 'mouse', clientX: tx + 30, clientY: ty, bubbles: true, cancelable: true,
      }));
      stage.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 14, pointerType: 'mouse', clientX: tx + 30, clientY: ty, bubbles: true, cancelable: true,
      }));

      // E. 自定义拖拽布局编辑与重置
      window.__mwtTouch.enterEditMode();
      const editActive = window.__mwtTouch.getDebugState().editMode === true;
      const rocketEl = document.querySelector('[data-mwt-touch-id="rocket"]');
      const rkr = rocketEl.getBoundingClientRect();
      rocketEl.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 15, pointerType: 'mouse', clientX: rkr.left + 10, clientY: rkr.top + 10, bubbles: true, cancelable: true,
      }));
      rocketEl.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 15, pointerType: 'mouse', clientX: rkr.left - 40, clientY: rkr.top - 20, bubbles: true, cancelable: true,
      }));
      rocketEl.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 15, pointerType: 'mouse', clientX: rkr.left - 40, clientY: rkr.top - 20, bubbles: true, cancelable: true,
      }));
      const movedX = window.__mwtTouch.getDebugState().positions.rocket.x !== 73;
      window.__mwtTouch.exitEditMode();
      window.__mwtTouch.resetAll();

      const sDownCount = keyEvents.filter(k => k.type === 'keydown' && k.keyCode === 83).length;
      const aDownCount = keyEvents.filter(k => k.type === 'keydown' && k.keyCode === 65).length;
      const wDownCount = keyEvents.filter(k => k.type === 'keydown' && k.keyCode === 87).length;
      const moveEvents = ptrEvents.filter(p => p.type === 'pointermove' && p.pointerType === 'mouse');
      const downEvents = ptrEvents.filter(p => p.type === 'pointerdown' && p.pointerType === 'mouse');
      const upEvents = ptrEvents.filter(p => p.type === 'pointerup' && p.pointerType === 'mouse');

      return {
        ok:
          activeDuringHold &&
          activeAfterBlur === 0 &&
          wDownCount >= 1 &&
          aDownCount >= 1 &&
          sDownCount >= 2 &&
          aimingActive &&
          moveEvents.length >= 2 &&
          moveEvents.every(p => p.button === -1) &&
          downEvents.length >= 2 &&
          upEvents.length >= 2 &&
          editActive &&
          movedX,
        counts: { wDownCount, aDownCount, sDownCount, moveCount: moveEvents.length, downCount: downEvents.length, upCount: upEvents.length },
        movedX,
      };
    } finally {
      player.removeEventListener('keydown', onKey);
      player.removeEventListener('keyup', onKey);
      canvas.removeEventListener('pointermove', onPtr);
      canvas.removeEventListener('pointerdown', onPtr);
      canvas.removeEventListener('pointerup', onPtr);
    }
  });

  details.syntheticInputsAndLayoutOk = inputCheck?.ok === true;
  details.consoleErrorsClean = consoleErrors.length === 0;
  details.pageErrorsClean = pageErrors.length === 0;

  const allKeys = [
    'apiMounted',
    'modalOpened',
    'modesSwitched',
    'syntheticInputsAndLayoutOk',
    'consoleErrorsClean',
    'pageErrorsClean',
  ];
  return {
    ok: allKeys.every(k => details[k] === true),
    details,
    inputCheck,
  };
}

const CAUGHT_ERROR_RE = /\[MWT_CAUGHT_ERROR\]|\[(XTimer|FunGroup|DieDelayGroup)\]\s*(回调异常|bodyDie\s*异常)/;

async function runPageTest(context, { url, screenshotPath, expectedMode, captureModalShot = false }) {
  const startedAt = Date.now();
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const text = msg.text();
    if (msg.type() === 'error') consoleErrors.push(text);
    if (CAUGHT_ERROR_RE.test(text)) {
      caughtErrors.push({ type: msg.type(), text });
    }
  });

  let failure = null;
  let state = null;
  let saveM2 = null;
  let stabilityM4 = null;
  let modifierM3 = null;
  let fpsM5 = null;
  let touchM7 = null;

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(
      () => window.__mwtState && window.__mwtState.started === true && window.__mwtState.frames >= 15,
      null,
      { timeout: 60000 },
    );
    await page.waitForTimeout(1000);
  } catch (err) {
    failure = err;
  }

  try {
    state = await page.evaluate(() => {
      const s = window.__mwtState || {};
      return {
        mode: s.mode,
        started: s.started,
        ready: s.ready,
        frames: s.frames,
        fps: s.fps,
        playMs: s.playMs,
        drawMs: s.drawMs,
        missing: Array.isArray(s.missing) ? [...s.missing] : [],
        errors: Array.isArray(s.errors) ? [...s.errors] : [],
        mwtMissing: Array.isArray(window.__mwtMissing) ? [...window.__mwtMissing] : null,
        fontUrl: window.__fontUrl || null,
      };
    });
  } catch (err) {
    if (!failure) failure = err;
  }

  try {
    fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
    await page.screenshot({ path: screenshotPath, fullPage: true });
  } catch (err) {
    if (!failure) failure = err;
  }

  if (!failure) {
    try {
      saveM2 = await runSaveM2Test(page, { captureModalShot });
    } catch (err) {
      saveM2 = { ok: false, error: String(err?.message || err) };
    }
    try {
      stabilityM4 = await runStabilityM4Test(page, consoleErrors);
    } catch (err) {
      stabilityM4 = { ok: false, error: String(err?.message || err) };
    }
    try {
      fpsM5 = await runFpsM5Checks(page, { consoleErrors, pageErrors });
    } catch (err) {
      fpsM5 = { ok: false, error: String(err?.message || err) };
    }
    try {
      touchM7 = await runTouchM7Checks(page, { consoleErrors, pageErrors });
    } catch (err) {
      touchM7 = { ok: false, error: String(err?.message || err) };
    }
    try {
      modifierM3 = await runModifierM3Test(context, page, { url, captureModalShot });
    } catch (err) {
      modifierM3 = { ok: false, error: String(err?.message || err) };
    }
  }

  if (!page.isClosed()) await page.close().catch(() => {});

  const checks = {
    mode: state?.mode === expectedMode,
    started: state?.started === true,
    ready: state?.ready === true,
    frames: Number(state?.frames) >= 15,
    missing:
      Array.isArray(state?.missing) &&
      state.missing.length === 0 &&
      Array.isArray(state.mwtMissing) &&
      state.mwtMissing.length === 0,
    errors: Array.isArray(state?.errors) && state.errors.length === 0,
    pageErrors: pageErrors.length === 0,
    consoleErrors: consoleErrors.length === 0,
    caughtErrors: caughtErrors.length === 0,
    fontUrl: typeof state?.fontUrl === 'string' && state.fontUrl.length > 0,
    saveM2: saveM2?.ok === true,
    stabilityM4: stabilityM4?.ok === true,
    modifierM3: modifierM3?.ok === true,
    fpsM5: fpsM5?.ok === true,
    touchM7: touchM7?.ok === true,
  };

  const ok = !failure && Object.values(checks).every(Boolean);
  const result = {
    ok,
    url,
    screenshot: screenshotPath,
    durationMs: Date.now() - startedAt,
    checks,
    state,
    saveM2,
    stabilityM4,
    modifierM3,
    fpsM5,
    touchM7,
    pageErrors,
    consoleErrors,
    caughtErrors,
    caughtErrorCount: caughtErrors.length,
  };
  if (failure) result.error = String(failure?.message || failure);
  return result;
}

async function main() {
  const report = {
    ok: true,
    startedAt: new Date().toISOString(),
    browser: null,
    tests: {},
  };

  let browser = null;
  let context = null;

  try {
    const executablePath = findBrowser();
    report.browser = executablePath;

    const playwright = await loadPlaywright();
    const chromium = playwright.chromium || playwright.default?.chromium;
    if (!chromium) throw new Error('playwright-core 未导出 chromium');

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--allow-file-access-from-files',
        '--autoplay-policy=no-user-gesture-required',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });
    context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    // 1. 多文件目录模式
    if (!fs.existsSync(path.join(distDir, 'web', 'index.html'))) {
      report.tests.multi = { ok: false, error: '缺少 dist/web/index.html，请先运行 build.mjs' };
      report.ok = false;
    } else {
      const { server, port, url } = await startServer(0);
      try {
        report.tests.multi = await runPageTest(context, {
          url,
          screenshotPath: multiShot,
          expectedMode: 'multi',
        });
        report.tests.multi.port = port;
      } finally {
        await new Promise(resolve => {
          server.close(resolve);
          server.closeAllConnections?.();
        });
      }
      if (!report.tests.multi.ok) report.ok = false;
    }

    // 2. 单文件 HTML 模式
    if (!fs.existsSync(singleHtml)) {
      report.tests.single = { ok: false, error: '缺少 dist/MWT3-swf2es-single.html，请先运行 build.mjs' };
      report.ok = false;
    } else {
      report.tests.single = await runPageTest(context, {
        url: pathToFileURL(singleHtml).href,
        screenshotPath: singleShot,
        expectedMode: 'single',
        captureModalShot: true,
      });
      if (!report.tests.single.ok) report.ok = false;
    }
  } catch (err) {
    report.ok = false;
    report.error = String(err?.message || err);
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }

  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify(report, null, 2));
  console.log('');
  console.log('================ swf2es-web 冒烟验收 ================');
  console.log(`浏览器：${report.browser || '未启动'}`);

  for (const name of ['multi', 'single']) {
    const test = report.tests[name];
    if (!test) continue;
    const label = name === 'multi' ? '多文件目录模式' : '单文件 HTML 模式';
    if (test.ok) {
      console.log(
        `[通过] ${label}：${test.state?.frames} 帧，${test.state?.fps} Hz，` +
        `缺失 ${test.state?.missing?.length ?? 0}，捕获异常 ${test.caughtErrorCount ?? 0}，耗时 ${test.durationMs} ms`,
      );
    } else {
      console.log(`[失败] ${label}：${test.error || '检查项未通过'}`);
      if (test.checks) {
        for (const [key, value] of Object.entries(test.checks)) {
          if (!value) console.log(`  - 检查失败：${key}`);
        }
      }
    }
  }

  if (report.error) console.log(`[错误] ${report.error}`);
  console.log(`结论：${report.ok ? '全部通过' : '存在失败项'}`);
  console.log('====================================================');

  if (!report.ok) process.exitCode = 1;
}

main().catch(err => {
  console.error('[smoke-test] 未捕获异常：', err?.stack || err);
  process.exitCode = 1;
});
