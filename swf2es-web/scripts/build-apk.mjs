#!/usr/bin/env node
// Android WebView 离线 APK 构建脚本：同步 dist/web 资源，调用便携 JDK17 / Gradle / SDK 打包。
// 仅依赖 Node 24 内置模块。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const androidRoot = path.join(repoRoot, 'swf2es-android');
const distWebDir = path.join(webRoot, 'dist', 'web');
const assetsWebDir = path.join(androidRoot, 'app', 'src', 'main', 'assets', 'web');
const defaultApkOut = path.join(webRoot, 'dist', 'MWT3-swf2es-android.apk');
const buildScript = path.join(__dirname, 'build.mjs');

const toolsRoot = process.env.MWT_ANDROID_TOOLS || 'D:\\superalloy\\web-tools\\android-tools';
const jdkDir = path.join(toolsRoot, 'jdk17');
const gradleDir = path.join(toolsRoot, 'gradle');
const sdkDir = path.join(toolsRoot, 'sdk');
const keystoreFile = path.join(toolsRoot, 'mwt3-release.jks');
const KEYSTORE_PASSWORD = 'mwt3release';
const KEY_ALIAS = 'mwt3';
const KEY_PASSWORD = 'mwt3release';

function printHelp() {
  console.log(`用法：node swf2es-web/scripts/build-apk.mjs [选项]

选项：
  --out=<path>   指定 APK 输出路径（默认 swf2es-web/dist/MWT3-swf2es-android.apk）
  --help, -h     显示本帮助

环境变量：
  MWT_ANDROID_TOOLS  便携 Android 工具链目录（默认 D:\\superalloy\\web-tools\\android-tools）`);
}

function parseArgs(argv) {
  const opts = { out: defaultApkOut, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length);
      if (!value) throw new Error('--out 需要指定输出路径');
      opts.out = path.resolve(process.cwd(), value);
    } else if (arg === '--out') {
      const value = argv[++i];
      if (!value) throw new Error('--out 需要指定输出路径');
      opts.out = path.resolve(process.cwd(), value);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return opts;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function countFiles(dir) {
  let files = 0;
  let bytes = 0;
  if (!fs.existsSync(dir)) return { files, bytes };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFiles(full);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || repoRoot,
    env: options.env || process.env,
    stdio: 'inherit',
    windowsHide: false,
    windowsVerbatimArguments: options.windowsVerbatimArguments === true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`命令失败（退出码 ${result.status}）：${command} ${args.join(' ')}`);
  }
}

function runWindowsBatch(batchFile, args, options = {}) {
  const comspec = process.env.ComSpec || 'cmd.exe';
  const quoted = [batchFile, ...args]
    .map(arg => `"${String(arg).replace(/"/g, '""')}"`)
    .join(' ');
  run(comspec, ['/d', '/s', '/c', `"${quoted}"`], {
    ...options,
    windowsVerbatimArguments: true,
  });
}

function hasKeytool(dir) {
  const keytool = path.join(dir, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
  return fs.existsSync(keytool);
}

function resolveJdkDir() {
  if (hasKeytool(jdkDir)) return jdkDir;
  for (const root of [jdkDir, toolsRoot]) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(root, entry.name);
      if (hasKeytool(candidate)) return candidate;
    }
  }
  return null;
}

function findGradleExecutable(dir) {
  const names = process.platform === 'win32'
    ? ['gradle.bat', 'gradle.cmd', 'gradle']
    : ['gradle'];
  const candidates = [];
  const add = base => {
    for (const name of names) {
      candidates.push(path.join(base, 'bin', name));
    }
  };

  add(dir);
  if (fs.existsSync(dir)) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        add(path.join(dir, entry.name));
      }
    }
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function requireToolchain() {
  if (
    !fs.existsSync(path.join(androidRoot, 'settings.gradle')) ||
    !fs.existsSync(path.join(androidRoot, 'app', 'build.gradle'))
  ) {
    throw new Error(`缺少 Android 工程文件：${androidRoot}`);
  }

  const jdk = resolveJdkDir();
  if (!jdk) {
    throw new Error(`未找到便携 JDK 17：${jdkDir}`);
  }
  const keytool = path.join(jdk, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
  if (!fs.existsSync(keytool)) {
    throw new Error(`未找到 keytool：${keytool}`);
  }

  const gradle = findGradleExecutable(gradleDir);
  if (!gradle) {
    throw new Error(`未找到便携 Gradle：${gradleDir}`);
  }

  if (!fs.existsSync(sdkDir)) {
    throw new Error(`未找到便携 Android SDK：${sdkDir}`);
  }
  const platformDir = path.join(sdkDir, 'platforms', 'android-34');
  if (!fs.existsSync(platformDir)) {
    throw new Error(`Android SDK 缺少 platforms/android-34：${platformDir}`);
  }

  return { jdk, keytool, gradle, sdk: sdkDir };
}

function ensureWebDist() {
  const indexFile = path.join(distWebDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    console.log('[1/5] 未找到 dist/web/index.html，先执行 build.mjs --only=multi ...');
    run(process.execPath, [buildScript, '--only=multi'], { cwd: webRoot });
  } else {
    console.log('[1/5] 已找到 dist/web/index.html');
  }
  if (!fs.existsSync(indexFile)) {
    throw new Error(`构建后仍未找到：${indexFile}`);
  }
}

function syncWebAssets() {
  console.log(`[2/5] 同步 Web 资源到 ${assetsWebDir}`);
  fs.rmSync(assetsWebDir, { recursive: true, force: true });
  ensureDir(path.dirname(assetsWebDir));
  fs.cpSync(distWebDir, assetsWebDir, { recursive: true });
  const stats = countFiles(assetsWebDir);
  console.log(`      已同步 ${stats.files} 个文件，共 ${formatBytes(stats.bytes)}`);
}

function ensureKeystore(toolchain) {
  if (fs.existsSync(keystoreFile)) {
    console.log(`[3/5] 复用签名密钥库：${keystoreFile}`);
    return;
  }
  console.log(`[3/5] 生成签名密钥库：${keystoreFile}`);
  ensureDir(path.dirname(keystoreFile));
  run(toolchain.keytool, [
    '-genkeypair',
    '-v',
    '-keystore', keystoreFile,
    '-alias', KEY_ALIAS,
    '-keyalg', 'RSA',
    '-keysize', '2048',
    '-validity', '10000',
    '-storepass', KEYSTORE_PASSWORD,
    '-keypass', KEY_PASSWORD,
    '-dname', 'CN=MWT3, OU=swf2es, O=MWT3, L=Local, ST=Local, C=CN',
  ], { cwd: toolsRoot });
}

function runGradleBuild(toolchain) {
  console.log('[4/5] 执行 gradle assembleRelease ...');
  const env = {
    ...process.env,
    JAVA_HOME: toolchain.jdk,
    ANDROID_HOME: toolchain.sdk,
    ANDROID_SDK_ROOT: toolchain.sdk,
    PATH: `${path.join(toolchain.jdk, 'bin')}${path.delimiter}${process.env.PATH || ''}`,
  };
  const args = [
    'assembleRelease',
    '--console=plain',
    `-PMWT_KEYSTORE_FILE=${keystoreFile}`,
    `-PMWT_KEYSTORE_PASSWORD=${KEYSTORE_PASSWORD}`,
    `-PMWT_KEY_ALIAS=${KEY_ALIAS}`,
    `-PMWT_KEY_PASSWORD=${KEY_PASSWORD}`,
  ];
  if (process.platform === 'win32') {
    runWindowsBatch(toolchain.gradle, args, { cwd: androidRoot, env });
  } else {
    run(toolchain.gradle, args, { cwd: androidRoot, env });
  }
}

function findBuiltApk() {
  const releaseDir = path.join(androidRoot, 'app', 'build', 'outputs', 'apk', 'release');
  const preferred = path.join(releaseDir, 'app-release.apk');
  if (fs.existsSync(preferred)) return preferred;

  if (fs.existsSync(releaseDir)) {
    const apks = fs.readdirSync(releaseDir)
      .filter(name => name.toLowerCase().endsWith('.apk'))
      .map(name => path.join(releaseDir, name))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    if (apks.length > 0) return apks[0];
  }
  throw new Error(`未找到构建产物 APK：${releaseDir}`);
}

async function copyApk(builtApk, outPath) {
  console.log(`[5/5] 输出 APK：${outPath}`);
  ensureDir(path.dirname(outPath));
  fs.copyFileSync(builtApk, outPath);
  const size = fs.statSync(outPath).size;
  const sha256 = await sha256File(outPath);
  console.log(`      来源：${builtApk}`);
  console.log(`      大小：${formatBytes(size)}`);
  console.log(`      SHA-256：${sha256}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  ensureWebDist();
  const toolchain = requireToolchain();
  syncWebAssets();
  ensureKeystore(toolchain);
  runGradleBuild(toolchain);

  const builtApk = findBuiltApk();
  if (/unsigned/i.test(path.basename(builtApk))) {
    console.warn('警告：检测到 unsigned APK，请检查签名配置。');
  }
  await copyApk(builtApk, opts.out);
  console.log('APK 构建完成。');
}

main().catch(error => {
  console.error(`APK 构建失败：${error.message}`);
  process.exitCode = 1;
});
