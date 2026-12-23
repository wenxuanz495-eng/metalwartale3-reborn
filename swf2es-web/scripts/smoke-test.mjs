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

async function runPageTest(context, { url, screenshotPath, expectedMode }) {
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
  };

  const ok = !failure && Object.values(checks).every(Boolean);
  const result = {
    ok,
    url,
    screenshot: screenshotPath,
    durationMs: Date.now() - startedAt,
    checks,
    state,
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
