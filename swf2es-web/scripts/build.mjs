#!/usr/bin/env node
// M1 构建脚本：生成多文件目录版与单文件 HTML 版，并输出构建清单。
// 仅依赖 Node 24 内置模块。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  patchSwf2esRuntimeFixes,
  patchSwf2esSource,
  patchSwf2esRenderChunk,
  patchSwf2esWorkerCompat,
  stripWasmDebugSections,
} from './patch-swf2es.mjs';
import {
  normalizeUiTextFilterMode,
  shouldProcessUiTextFilterAsset,
  stripUiTextFiltersFromSwf,
} from './strip-ui-text-filters.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');

const distDir = path.join(webRoot, 'dist');
const multiOutDir = path.join(distDir, 'web');
const singleOutFile = path.join(distDir, 'MWT3-swf2es-single.html');
const singleShaFile = `${singleOutFile}.sha256.txt`;
const manifestFile = path.join(distDir, 'build-manifest.json');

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

function resolveSwf2esDirs() {
  const swf2esPkgDir = resolveDependencyDir('swf2es');
  return { swf2esPkgDir, swf2esDistDir: path.join(swf2esPkgDir, 'dist') };
}

function printHelp() {
  console.log(`用法：node swf2es-web/scripts/build.mjs [选项]

选项：
  --rebuild-swf                强制先执行 scripts/build_swf.bat 与 scripts/prepare_build_runtime.ps1
  --only=multi                 只生成多文件目录版 dist/web/
  --only=single                只生成单文件 HTML 版 dist/MWT3-swf2es-single.html
  --ui-text-filter=<mode>      旧 UI 纯文字滤镜构建期处理模式（默认读 MWT_UI_TEXT_FILTER，缺省 no-bevel）：
                                 no-bevel         方案 A（默认）：仅移除 Bevel 浮雕，保留 Glow 发光描边
                                 strip-bevel-glow 方案 B：同时移除 Bevel 与 Glow
                                 strip-all        移除全部旧 UI 文字滤镜
                                 keep             原样保留（用于回滚对照）
  （默认同时生成两种模式；build/game.swf 或 build/swf/ 缺失时会自动重建）`);
}

function parseArgs(argv) {
  const opts = {
    rebuildSwf: false,
    only: 'both',
    uiTextFilter: normalizeUiTextFilterMode(process.env.MWT_UI_TEXT_FILTER || 'no-bevel'),
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--rebuild-swf') {
      opts.rebuildSwf = true;
    } else if (arg.startsWith('--only=')) {
      opts.only = arg.slice('--only='.length);
    } else if (arg === '--only') {
      opts.only = argv[++i];
    } else if (arg === '--multi-only') {
      opts.only = 'multi';
    } else if (arg === '--single-only') {
      opts.only = 'single';
    } else if (arg.startsWith('--ui-text-filter=')) {
      opts.uiTextFilter = normalizeUiTextFilterMode(arg.slice('--ui-text-filter='.length));
    } else if (arg === '--ui-text-filter') {
      opts.uiTextFilter = normalizeUiTextFilterMode(argv[++i]);
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!['both', 'multi', 'single'].includes(opts.only)) {
    throw new Error('--only 只支持 multi 或 single');
  }
  return opts;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function sha256File(file) {
  return sha256(fs.readFileSync(file));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function collectFiles(root, prefix = '') {
  const out = [];
  if (!fs.existsSync(root)) return out;
  const stat = fs.statSync(root);
  if (stat.isFile()) {
    out.push({ rel: prefix, src: root });
    return out;
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...collectFiles(full, rel));
    else if (entry.isFile()) out.push({ rel, src: full });
  }
  return out;
}

function copyFile(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function runCommand(label, command, args, cwd) {
  console.log(`[build] ${label}...`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw new Error(`${label} 启动失败：${result.error.message}`);
  if (result.status !== 0) throw new Error(`${label} 失败，退出码 ${result.status}`);
}

function runBat(batPath) {
  const comspec = process.env.ComSpec || 'cmd.exe';
  // 不手工包引号，交给 Node 按需转义；/s 会剥掉 cmd 最外层引号。
  runCommand(`执行 ${path.basename(batPath)}`, comspec, ['/d', '/s', '/c', batPath], repoRoot);
}

function runPs1(ps1Path) {
  runCommand(
    `执行 ${path.basename(ps1Path)}`,
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', ps1Path,
      '-RepoRoot', repoRoot,
      '-TargetDir', path.join(repoRoot, 'build', 'swf'),
      '-GoldenManifest', path.join(repoRoot, 'docs', 'baselines', '1.26.2.1-BAT.sha256'),
      '-CurrentManifest', path.join(repoRoot, 'config', 'build', 'current-resource-manifest.sha256'),
    ],
    repoRoot,
  );
}

function ensureSwfBuild(rebuild) {
  const gameSwf = path.join(repoRoot, 'build', 'game.swf');
  const buildSwfDir = path.join(repoRoot, 'build', 'swf');
  const hasGame = fs.existsSync(gameSwf) && fs.statSync(gameSwf).isFile();
  const hasSwfDir =
    fs.existsSync(buildSwfDir) &&
    fs.statSync(buildSwfDir).isDirectory() &&
    fs.readdirSync(buildSwfDir).length > 0;

  if (!rebuild && hasGame && hasSwfDir) {
    console.log('[build] 复用已有 build/game.swf 与 build/swf/');
    return { rebuilt: false, ms: 0 };
  }

  const startedAt = Date.now();
  console.log(`[build] ${rebuild ? '按 --rebuild-swf 重新构建' : '检测到构建产物缺失，自动构建'} SWF 与运行资源...`);
  runBat(path.join(repoRoot, 'scripts', 'build_swf.bat'));
  runPs1(path.join(repoRoot, 'scripts', 'prepare_build_runtime.ps1'));

  if (!fs.existsSync(gameSwf)) throw new Error('构建后仍缺少 build/game.swf');
  if (!fs.existsSync(buildSwfDir)) throw new Error('构建后仍缺少 build/swf/');
  return { rebuilt: true, ms: Date.now() - startedAt };
}

function readSwf2esInfo() {
  const { swf2esPkgDir, swf2esDistDir } = resolveSwf2esDirs();
  const pkgFile = path.join(swf2esPkgDir, 'package.json');
  if (!fs.existsSync(pkgFile)) throw new Error(`缺少 swf2es package.json：${pkgFile}`);
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));

  for (const name of ['swf2es.js', 'worker.js', 'codegen.wasm', 'capture-worklet.js']) {
    const file = path.join(swf2esDistDir, name);
    if (!fs.existsSync(file)) throw new Error(`缺少 swf2es 运行时文件：${file}`);
  }

  const chunksDir = path.join(swf2esDistDir, 'chunks');
  if (!fs.existsSync(chunksDir)) throw new Error(`缺少 swf2es chunks 目录：${chunksDir}`);
  const chunkFiles = fs
    .readdirSync(chunksDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
    .map(entry => entry.name)
    .sort();
  if (chunkFiles.length === 0) throw new Error('swf2es chunks 目录为空');

  return { version: pkg.version || 'unknown', chunkFiles };
}

function collectEngineFiles(chunkFiles) {
  const { swf2esDistDir } = resolveSwf2esDirs();
  const files = new Map();
  for (const name of ['swf2es.js', 'worker.js', 'codegen.wasm', 'capture-worklet.js']) {
    files.set(`es/${name}`, path.join(swf2esDistDir, name));
  }
  for (const name of chunkFiles) {
    files.set(`es/chunks/${name}`, path.join(swf2esDistDir, 'chunks', name));
  }
  return files;
}

function collectResources() {
  const resources = new Map();
  const add = (rel, src) => {
    if (!fs.existsSync(src)) throw new Error(`缺少资源：${src}`);
    resources.set(rel, src);
  };

  add('game.swf', path.join(repoRoot, 'build', 'game.swf'));
  for (const file of collectFiles(path.join(repoRoot, 'build', 'swf'), 'swf')) {
    add(file.rel, file.src);
  }

  // 覆盖件：与 scripts/prepare_build_runtime.bat 保持一致。
  add('swf/car1130.swf', path.join(repoRoot, 'config', 'build', 'resource-overrides', 'car1130.swf'));
  add('swf/sub25.swf', path.join(repoRoot, 'swf', 'sub25.swf'));
  for (const file of collectFiles(path.join(repoRoot, 'config', 'build', 'resource-overrides'), 'swf')) {
    if (file.rel.toLowerCase().endsWith('.mp3')) add(file.rel, file.src);
  }

  for (const file of collectFiles(path.join(repoRoot, 'assets', 'ui'), 'ui')) {
    add(file.rel, file.src);
  }

  for (const file of collectFiles(path.join(repoRoot, 'config', 'build', 'bgm-default'), 'bgm/default')) {
    if (file.rel.toLowerCase().endsWith('.mp3')) add(file.rel, file.src);
  }

  add('游戏更新公告.txt', path.join(repoRoot, 'runtime', '游戏更新公告.txt'));
  add('感谢公告.txt', path.join(repoRoot, 'runtime', '感谢公告.txt'));
  add('mwt.otf', path.join(webRoot, 'assets', 'mwt.otf'));

  return resources;
}

function addToPayload(payload, key, bytes) {
  const gz = zlib.gzipSync(bytes, { level: 9 });
  const useGzip = gz.length + 32 < bytes.length;
  payload[key] = [useGzip, (useGzip ? gz : bytes).toString('base64')];
}

function buildSaveRuntimeBundle() {
  const srcDir = path.join(webRoot, 'src');
  const files = [
    'save-codec.mjs',
    'save-manager.mjs',
    'save-ui.mjs',
    'tab-lock.mjs',
    'modifier-engine.mjs',
    'modifier-ui.mjs',
    'stability-guard.mjs',
    'bgm-manager.mjs',
    'fps-control.mjs',
    'touch-controls.mjs',
    'crosshair-control.mjs',
    'hud-layout-control.mjs',
    'env-tips.mjs',
  ];
  const parts = [];
  for (const name of files) {
    const filePath = path.join(srcDir, name);
    if (!fs.existsSync(filePath)) throw new Error(`缺少运行时模块源文件：${filePath}`);
    const code = fs
      .readFileSync(filePath, 'utf8')
      .replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
      .replace(/^export\s+\{[\s\S]*?\};?\s*$/gm, '')
      .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
    parts.push(`// ---- ${name} ----\n${code.trim()}`);
  }
  return [
    '// 自动打包生成：M2/M3 官方存档、修改器、M4 稳定性护栏与 M5 高刷补帧控制运行时',
    '(() => {',
    "'use strict';",
    ...parts,
    'window.MwtSave = {',
    '  MAX_SAVE_BYTES,',
    '  sha256Hex,',
    '  bytesToBase64,',
    '  base64ToBytes,',
    '  decodeSaveContainer,',
    '  normalizeToV2Container,',
    '  inspectSaveBytes,',
    '  rawIndexToDisplaySlot,',
    '  displaySlotToRawIndex,',
    '  encodeSavePayload,',
    '  mergeSaveSlots,',
    '  encodeMinimalTestSaveV2,',
    '  createSaveManager,',
    '  mountSaveUI,',
    '  createTabLock,',
    '  createTabLockOverlay,',
    '  mountModifierUI,',
    '  installAudioContextTracker,',
    '  mountStabilityGuard,',
    '  resumeAllAudioContexts,',
    '  setMasterAudioMuted,',
    '  suspendAllAudioContexts,',
    '  createBgmManager,',
    '  mountFpsControl,',
    '  mountTouchControls,',
    '  createCrosshairControl,',
    '  mountCrosshairControl,',
    '  createHudLayoutControl,',
    '  detectGpuInfo,',
    '  detectBrowserKernel,',
    '  mountEnvTips,',
    '};',
    'window.MwtModifier = {',
    '  loadEditableSave,',
    '  commitEditableSave,',
    '  getSortedEditableSlots,',
    '  mountModifierUI,',
    '};',
    'window.MwtCrosshair = {',
    '  createCrosshairControl,',
    '  mountCrosshairControl,',
    '  controller: null,',
    '};',
    'window.MwtHudLayout = {',
    '  createHudLayoutControl,',
    '  controller: null,',
    '};',
    '})();',
    '',
  ].join('\n');
}

function prepareMultiOutput(saveBundleCode) {
  fs.rmSync(multiOutDir, { recursive: true, force: true });
  ensureDir(multiOutDir);
  ensureDir(path.join(multiOutDir, 'bgm', 'default'));
  copyFile(path.join(webRoot, 'src', 'index.html'), path.join(multiOutDir, 'index.html'));
  fs.writeFileSync(path.join(multiOutDir, 'mwt-save.js'), saveBundleCode, 'utf8');
}

function build(opts) {
  const startedAt = Date.now();
  const swfBuild = ensureSwfBuild(opts.rebuildSwf);
  const swf2es = readSwf2esInfo();
  const engineFiles = collectEngineFiles(swf2es.chunkFiles);
  const resources = collectResources();

  const modes = opts.only === 'both' ? ['multi', 'single'] : [opts.only];
  const buildMultiMode = modes.includes('multi');
  const buildSingleMode = modes.includes('single');
  const saveBundleCode = buildSaveRuntimeBundle();

  if (buildMultiMode) prepareMultiOutput(saveBundleCode);

  const singleTemplate = buildSingleMode
    ? fs.readFileSync(path.join(webRoot, 'src', 'single-template.html'), 'utf8')
    : null;
  if (buildSingleMode && !singleTemplate.includes('@@PAYLOAD@@')) {
    throw new Error('single-template.html 缺少 @@PAYLOAD@@ 占位符');
  }
  if (buildSingleMode && !singleTemplate.includes('@@SAVE_SCRIPT@@')) {
    throw new Error('single-template.html 缺少 @@SAVE_SCRIPT@@ 占位符');
  }

  const singlePayload = {};
  const multiEngine = {};
  const singleEngine = {};
  let patchStats = null;
  let renderChunkPatchedCount = 0;
  let renderChunkPatch = null;

  // 引擎文件：多文件版应用通用运行时修复（F）；单文件版应用 F + 离线补丁 A~E 并裁剪 WASM 调试段。
  // 两种模式都会对 es/chunks/*.js 应用 M5 连续插值渲染 chunk 补丁（锚点 R1/R2）。
  for (const [rel, src] of engineFiles) {
    const raw = fs.readFileSync(src);
    let sharedBytes = raw;

    if (rel === 'es/worker.js') {
      sharedBytes = Buffer.from(patchSwf2esWorkerCompat(raw.toString('utf8')), 'utf8');
    } else if (rel.startsWith('es/chunks/') && rel.endsWith('.js')) {
      const patchedChunk = patchSwf2esRenderChunk(raw.toString('utf8'));
      if (patchedChunk.matched) {
        sharedBytes = Buffer.from(patchedChunk.code, 'utf8');
        renderChunkPatchedCount++;
        renderChunkPatch = { rel, stats: patchedChunk.stats };
      }
    }

    if (buildMultiMode) {
      let bytes = sharedBytes;
      if (rel === 'es/swf2es.js') {
        const patched = patchSwf2esRuntimeFixes(raw.toString('utf8'));
        if (patched.stats?.anchorN !== true) {
          throw new Error('多文件版 swf2es.js 未应用内嵌 WASM 异步预热补丁（anchorN）');
        }
        if (patched.stats?.anchorO !== true) {
          throw new Error('多文件版 swf2es.js 未应用设备字体字形纯白化补丁（anchorO）');
        }
        if (patched.stats?.anchorP !== true) {
          throw new Error('多文件版 swf2es.js 未应用手机端渲染倍率封顶补丁（anchorP）');
        }
        if (patched.stats?.anchorQ !== true) {
          throw new Error('多文件版 swf2es.js 未应用老内核 WebView 兼容补丁（anchorQ）');
        }
        bytes = Buffer.from(patched.code, 'utf8');
      }
      const dest = path.join(multiOutDir, rel);
      ensureDir(path.dirname(dest));
      fs.writeFileSync(dest, bytes);
      multiEngine[rel] = { size: bytes.length, sha256: sha256(bytes) };
    }

    if (buildSingleMode) {
      let bytes = sharedBytes;
      if (rel === 'es/swf2es.js') {
        const patched = patchSwf2esSource(raw.toString('utf8'));
        patchStats = patched.stats;
        if (patchStats?.anchorN !== true) {
          throw new Error('单文件版 swf2es.js 未应用内嵌 WASM 异步预热补丁（anchorN）');
        }
        if (patchStats?.anchorO !== true) {
          throw new Error('单文件版 swf2es.js 未应用设备字体字形纯白化补丁（anchorO）');
        }
        if (patchStats?.anchorP !== true) {
          throw new Error('单文件版 swf2es.js 未应用手机端渲染倍率封顶补丁（anchorP）');
        }
        if (patchStats?.anchorQ !== true) {
          throw new Error('单文件版 swf2es.js 未应用老内核 WebView 兼容补丁（anchorQ）');
        }
        bytes = Buffer.from(patched.code, 'utf8');
      } else if (rel === 'es/codegen.wasm') {
        bytes = stripWasmDebugSections(raw);
      }
      singleEngine[rel] = { size: bytes.length, sha256: sha256(bytes) };
      addToPayload(singlePayload, rel, bytes);
    }
  }

  if (renderChunkPatchedCount !== 1) {
    throw new Error(`M5 渲染 chunk 补丁失败：预期命中 1 个，实际命中 ${renderChunkPatchedCount} 个`);
  }
  if (patchStats) patchStats.renderChunkPatched = true;

  // 游戏资源：多文件版直接落盘，单文件版 gzip + base64 内嵌。
  const resourceManifest = {};
  const uiTextFilterSummary = {
    mode: opts.uiTextFilter,
    filesPatched: 0,
    po3Touched: 0,
    btnTouched: 0,
    removedFilters: 0,
    details: {},
  };
  for (const [rel, src] of resources) {
    let raw = fs.readFileSync(src);
    if (opts.uiTextFilter !== 'keep' && shouldProcessUiTextFilterAsset(rel)) {
      const stripped = stripUiTextFiltersFromSwf(raw, opts.uiTextFilter);
      raw = stripped.buffer;
      if (stripped.stats.modified) {
        uiTextFilterSummary.filesPatched++;
        uiTextFilterSummary.po3Touched += stripped.stats.po3Touched;
        uiTextFilterSummary.btnTouched += stripped.stats.btnTouched;
        uiTextFilterSummary.removedFilters += stripped.stats.removedFilters;
        uiTextFilterSummary.details[rel] = stripped.stats;
      }
    }
    resourceManifest[rel] = { size: raw.length, sha256: sha256(raw) };

    if (buildMultiMode) {
      const dest = path.join(multiOutDir, rel);
      ensureDir(path.dirname(dest));
      fs.writeFileSync(dest, raw);
    }
    if (buildSingleMode) addToPayload(singlePayload, rel, raw);
  }

  const outputs = {};

  if (buildMultiMode) {
    const files = walkFiles(multiOutDir);
    const bytes = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
    outputs.multi = {
      dir: 'dist/web',
      fileCount: files.length,
      bytes,
      indexSha256: sha256File(path.join(multiOutDir, 'index.html')),
      engine: multiEngine,
    };
  }

  if (buildSingleMode) {
    const sortedPayload = {};
    for (const key of Object.keys(singlePayload).sort()) sortedPayload[key] = singlePayload[key];

    const payloadJson = JSON.stringify(sortedPayload).replace(/</g, '\\u003c');
    const safeSaveScript = saveBundleCode.replace(/<\/script/gi, '<\\/script');
    const html = singleTemplate
      .replace('@@PAYLOAD@@', () => payloadJson)
      .replace('@@SAVE_SCRIPT@@', () => safeSaveScript);
    ensureDir(distDir);
    fs.writeFileSync(singleOutFile, html, 'utf8');

    const htmlBytes = fs.statSync(singleOutFile).size;
    const htmlSha = crypto.createHash('sha256').update(html, 'utf8').digest('hex');
    fs.writeFileSync(singleShaFile, `${htmlSha}  ${path.basename(singleOutFile)}\n`, 'utf8');

    outputs.single = {
      file: 'dist/MWT3-swf2es-single.html',
      bytes: htmlBytes,
      sha256: htmlSha,
      sha256File: 'dist/MWT3-swf2es-single.html.sha256.txt',
      engine: singleEngine,
      patchStats,
    };
  }

  const manifest = {
    manifestVersion: 1,
    builtAt: new Date().toISOString(),
    swf2esVersion: swf2es.version,
    modes,
    resourceCount: resources.size,
    resources: resourceManifest,
    renderChunkPatch: {
      patched: renderChunkPatchedCount === 1,
      count: renderChunkPatchedCount,
      rel: renderChunkPatch?.rel || null,
      stats: renderChunkPatch?.stats || null,
    },
    uiTextFilter: uiTextFilterSummary,
    outputs,
    timings: {
      swfBuildMs: swfBuild.ms,
      totalMs: Date.now() - startedAt,
    },
  };

  ensureDir(distDir);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return {
    manifest,
    swfBuild,
    swf2es,
    modes,
    outputs,
    resourceCount: resources.size,
    engineCount: engineFiles.size,
  };
}

function printSummary(result) {
  const { manifest, swfBuild, swf2es, modes, outputs, resourceCount, engineCount } = result;
  console.log('');
  console.log('================ swf2es-web 构建摘要 ================');
  console.log(`swf2es 版本 : ${swf2es.version}`);
  console.log(`构建模式    : ${modes.join(' + ')}`);
  console.log(`资源文件    : ${resourceCount} 个（引擎文件 ${engineCount} 个）`);
  console.log(`SWF 构建    : ${swfBuild.rebuilt ? `已重新构建（${swfBuild.ms} ms）` : '复用已有 build/ 产物'}`);
  if (manifest.uiTextFilter?.mode && manifest.uiTextFilter.mode !== 'keep') {
    const uf = manifest.uiTextFilter;
    console.log(
      `UI 文字滤镜 : ${uf.mode}（处理 ${uf.filesPatched} 个 UI，PlaceObject3 ${uf.po3Touched} 处 / Button2 ${uf.btnTouched} 处，移除 ${uf.removedFilters} 个滤镜）`,
    );
  } else {
    console.log('UI 文字滤镜 : keep（原样保留）');
  }

  if (outputs.multi) {
    console.log(`多文件目录  : ${path.relative(repoRoot, multiOutDir)}（${outputs.multi.fileCount} 个文件，${formatBytes(outputs.multi.bytes)}）`);
    console.log(`  index.html SHA256: ${outputs.multi.indexSha256}`);
  }
  if (outputs.single) {
    console.log(`单文件 HTML : ${path.relative(repoRoot, singleOutFile)}（${formatBytes(outputs.single.bytes)}）`);
    console.log(`  SHA256: ${outputs.single.sha256}`);
    console.log(`  校验文件: ${path.relative(repoRoot, singleShaFile)}`);
  }

  console.log(`构建清单    : ${path.relative(repoRoot, manifestFile)}`);
  console.log(`总耗时      : ${manifest.timings.totalMs} ms`);
  console.log('====================================================');
}

try {
  const opts = parseArgs(process.argv.slice(2));
  const result = build(opts);
  printSummary(result);
} catch (err) {
  console.error('[build] 构建失败：', err?.message || err);
  process.exitCode = 1;
}
