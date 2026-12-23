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
const singleHtml = path.join(distDir, 'MWT3-swf2es-single.html');
const reportFile = path.join(distDir, 'smoke-report.json');

const toolsDir = process.env.MWT_WEB_TOOLS || 'D:\\superalloy\\web-tools';
const playwrightDir = path.join(toolsDir, 'swf2es-packages', 'node_modules', 'playwright-core');

function findBrowser() {
  const candidates = [
    process.env.MWT_BROWSER_EXE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`未找到 Edge 或 Chrome，已检查：${candidates.join('、')}`);
}

async function loadPlaywright() {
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
  await page.waitForSelector('#mwt-save-import-preview[hidden]', { state: 'attached', timeout: 5000 });
  await page.waitForSelector('#mwt-save-reload-banner:not([hidden])', { timeout: 5000 });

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

async function runPageTest(context, { url, screenshotPath, expectedMode, captureModalShot = false }) {
  const startedAt = Date.now();
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  let failure = null;
  let state = null;
  let saveM2 = null;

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
  }

  await page.close().catch(() => {});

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
    fontUrl: typeof state?.fontUrl === 'string' && state.fontUrl.length > 0,
    saveM2: saveM2?.ok === true,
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
    pageErrors,
    consoleErrors,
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
        `缺失 ${test.state?.missing?.length ?? 0}，耗时 ${test.durationMs} ms`,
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
