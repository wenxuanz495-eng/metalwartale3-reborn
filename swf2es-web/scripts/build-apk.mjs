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

function isDirectory(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function resolveAndroidToolsRoot() {
  const envDir = process.env.MWT_ANDROID_TOOLS?.trim();
  if (envDir) {
    const resolved = path.resolve(envDir);
    if (isDirectory(resolved)) return resolved;
  }
  for (let depth = 1; depth <= 4; depth++) {
    const baseDir = path.resolve(repoRoot, ...Array(depth).fill('..'));
    const candidate = path.join(baseDir, 'web-tools', 'android-tools');
    if (isDirectory(candidate)) return candidate;
  }
  return null;
}

const toolsRoot = resolveAndroidToolsRoot();

function printHelp() {
  console.log(`用法：node swf2es-web/scripts/build-apk.mjs [选项]

选项：
  --out=<path>   指定 APK 输出路径（默认 swf2es-web/dist/MWT3-swf2es-android.apk）
  --help, -h     显示本帮助

环境变量：
  MWT_ANDROID_TOOLS      便携 Android 工具链目录（未设置时自动探测上级 web-tools/android-tools 与系统 JDK/SDK/Gradle）
  MWT_KEYSTORE_FILE      发布签名密钥库路径
  MWT_KEYSTORE_PASSWORD  发布签名密钥库密码
  MWT_KEY_ALIAS          发布签名密钥别名
  MWT_KEY_PASSWORD       发布签名密钥密码

签名配置优先级：MWT_KEYSTORE_* 环境变量 > 便携工具目录内 mwt3-signing.json；
均未配置时自动回退为调试签名构建。`);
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

function hasJava(dir) {
  const java = path.join(dir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  return fs.existsSync(java);
}

function hasKeytool(dir) {
  const keytool = path.join(dir, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
  return fs.existsSync(keytool);
}

function findExecutableInPath(name) {
  const pathValue = process.env.PATH || process.env.Path || '';
  const names = process.platform === 'win32'
    ? [name, `${name}.exe`, `${name}.bat`, `${name}.cmd`]
    : [name];
  for (const dir of pathValue.split(path.delimiter)) {
    if (!dir) continue;
    for (const fileName of names) {
      const candidate = path.join(dir, fileName);
      if (fs.existsSync(candidate) && !isDirectory(candidate)) return candidate;
    }
  }
  return null;
}

function resolveJdkDir() {
  if (toolsRoot) {
    const jdkDir = path.join(toolsRoot, 'jdk17');
    if (hasKeytool(jdkDir) || hasJava(jdkDir)) return jdkDir;
    for (const root of [jdkDir, toolsRoot]) {
      if (!isDirectory(root)) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(root, entry.name);
        if (hasKeytool(candidate) || hasJava(candidate)) return candidate;
      }
    }
  }
  if (process.env.JAVA_HOME) {
    const javaHome = path.resolve(process.env.JAVA_HOME);
    if (isDirectory(javaHome) && (hasKeytool(javaHome) || hasJava(javaHome))) return javaHome;
  }
  return null;
}

function findJavaExecutable(jdk) {
  const name = process.platform === 'win32' ? 'java.exe' : 'java';
  if (jdk) {
    const candidate = path.join(jdk, 'bin', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return findExecutableInPath('java');
}

function findKeytoolExecutable(jdk) {
  const name = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
  if (jdk) {
    const candidate = path.join(jdk, 'bin', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return findExecutableInPath('keytool');
}

function findGradleExecutable() {
  const names = process.platform === 'win32'
    ? ['gradle.bat', 'gradle.cmd', 'gradle']
    : ['gradle'];
  const candidates = [];
  const add = base => {
    for (const name of names) {
      candidates.push(path.join(base, 'bin', name));
    }
  };
  const addSearchRoot = root => {
    if (!root) return;
    add(root);
    if (!isDirectory(root)) return;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) add(path.join(root, entry.name));
    }
  };

  if (toolsRoot) {
    addSearchRoot(path.join(toolsRoot, 'gradle'));
    addSearchRoot(toolsRoot);
  }
  if (process.env.GRADLE_HOME) addSearchRoot(path.resolve(process.env.GRADLE_HOME));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && !isDirectory(candidate)) return candidate;
  }
  return findExecutableInPath('gradle');
}

function resolveSdkDir() {
  const candidates = [];
  if (toolsRoot) candidates.push({ dir: path.join(toolsRoot, 'sdk'), label: 'MWT_ANDROID_TOOLS/sdk' });
  if (process.env.ANDROID_HOME) candidates.push({ dir: path.resolve(process.env.ANDROID_HOME), label: 'ANDROID_HOME' });
  if (process.env.ANDROID_SDK_ROOT) candidates.push({ dir: path.resolve(process.env.ANDROID_SDK_ROOT), label: 'ANDROID_SDK_ROOT' });
  let existing = null;
  for (const candidate of candidates) {
    if (!isDirectory(candidate.dir)) continue;
    if (!existing) existing = candidate;
    if (isDirectory(path.join(candidate.dir, 'platforms', 'android-34'))) return candidate.dir;
  }
  if (existing) {
    throw new Error(`Android SDK 缺少 platforms/android-34：${existing.dir}（来源：${existing.label}）`);
  }
  throw new Error('未找到 Android SDK：请设置 MWT_ANDROID_TOOLS 指向便携工具链目录，或设置 ANDROID_HOME / ANDROID_SDK_ROOT。');
}

function requireToolchain() {
  if (
    !fs.existsSync(path.join(androidRoot, 'settings.gradle')) ||
    !fs.existsSync(path.join(androidRoot, 'app', 'build.gradle'))
  ) {
    throw new Error(`缺少 Android 工程文件：${androidRoot}`);
  }

  const jdk = resolveJdkDir();
  const java = findJavaExecutable(jdk);
  if (!java) {
    throw new Error('未找到 Java：请设置 MWT_ANDROID_TOOLS 指向便携工具链目录、设置 JAVA_HOME，或将 java 加入系统 PATH。');
  }
  const keytool = findKeytoolExecutable(jdk);
  if (!keytool) {
    throw new Error('未找到 keytool：请设置 MWT_ANDROID_TOOLS 指向便携工具链目录、设置 JAVA_HOME，或将 keytool 加入系统 PATH。');
  }

  const gradle = findGradleExecutable();
  if (!gradle) {
    throw new Error('未找到 Gradle：请设置 MWT_ANDROID_TOOLS 指向便携工具链目录、设置 GRADLE_HOME，或将 gradle 加入系统 PATH。');
  }

  const sdk = resolveSdkDir();
  return { jdk, java, keytool, gradle, sdk, toolsRoot };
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

function resolveEnvSigningConfig() {
  const fields = {
    keystoreFile: process.env.MWT_KEYSTORE_FILE,
    keystorePassword: process.env.MWT_KEYSTORE_PASSWORD,
    keyAlias: process.env.MWT_KEY_ALIAS,
    keyPassword: process.env.MWT_KEY_PASSWORD,
  };
  const envNames = {
    keystoreFile: 'MWT_KEYSTORE_FILE',
    keystorePassword: 'MWT_KEYSTORE_PASSWORD',
    keyAlias: 'MWT_KEY_ALIAS',
    keyPassword: 'MWT_KEY_PASSWORD',
  };
  const provided = Object.entries(fields)
    .filter(([, value]) => typeof value === 'string' && value.trim() !== '')
    .map(([key]) => key);
  if (provided.length === 0) return null;
  const missing = Object.keys(fields).filter(key => !provided.includes(key));
  if (missing.length > 0) {
    throw new Error(
      `发布签名环境变量不完整，缺少：${missing.map(key => envNames[key]).join('、')}；` +
      '请同时配置 MWT_KEYSTORE_FILE、MWT_KEYSTORE_PASSWORD、MWT_KEY_ALIAS、MWT_KEY_PASSWORD。',
    );
  }
  return {
    keystoreFile: path.resolve(fields.keystoreFile.trim()),
    keystorePassword: fields.keystorePassword,
    keyAlias: fields.keyAlias.trim(),
    keyPassword: fields.keyPassword,
  };
}

function resolveFileSigningConfig(root) {
  if (!root) return null;
  const configFile = path.join(root, 'mwt3-signing.json');
  if (!fs.existsSync(configFile)) return null;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  } catch (error) {
    throw new Error(`无法解析签名配置文件 ${configFile}：${error.message}`);
  }
  const required = ['keystoreFile', 'keystorePassword', 'keyAlias', 'keyPassword'];
  const missing = required.filter(key => typeof data?.[key] !== 'string' || data[key].trim() === '');
  if (missing.length > 0) {
    throw new Error(`签名配置文件 ${configFile} 缺少字段：${missing.join('、')}`);
  }
  const rawKeystore = data.keystoreFile.trim();
  return {
    keystoreFile: path.isAbsolute(rawKeystore) ? path.normalize(rawKeystore) : path.resolve(root, rawKeystore),
    keystorePassword: data.keystorePassword,
    keyAlias: data.keyAlias.trim(),
    keyPassword: data.keyPassword,
  };
}

function prepareSigningConfig(root) {
  const envSigning = resolveEnvSigningConfig();
  const fileSigning = envSigning ? null : resolveFileSigningConfig(root);
  const signing = envSigning || fileSigning;
  if (!signing) {
    console.log('[3/5] 未检测到发布签名配置，将使用调试签名构建；如需正式签名请配置 MWT_KEYSTORE_* 环境变量');
    return null;
  }
  if (!fs.existsSync(signing.keystoreFile)) {
    throw new Error(`签名密钥库不存在：${signing.keystoreFile}`);
  }
  const source = envSigning
    ? '环境变量 MWT_KEYSTORE_*'
    : `本地配置文件 ${path.join(root || '', 'mwt3-signing.json')}`;
  console.log(`[3/5] 使用发布签名配置（来源：${source}）：${signing.keystoreFile}`);
  return signing;
}

function runGradleBuild(toolchain, signing) {
  console.log('[4/5] 执行 gradle assembleRelease ...');
  const env = { ...process.env };
  if (toolchain.jdk) {
    env.JAVA_HOME = toolchain.jdk;
    env.PATH = `${path.join(toolchain.jdk, 'bin')}${path.delimiter}${env.PATH || ''}`;
  }
  env.ANDROID_HOME = toolchain.sdk;
  env.ANDROID_SDK_ROOT = toolchain.sdk;

  const args = [
    'assembleRelease',
    '--console=plain',
  ];
  if (signing) {
    args.push(
      `-PMWT_KEYSTORE_FILE=${signing.keystoreFile}`,
      `-PMWT_KEYSTORE_PASSWORD=${signing.keystorePassword}`,
      `-PMWT_KEY_ALIAS=${signing.keyAlias}`,
      `-PMWT_KEY_PASSWORD=${signing.keyPassword}`,
    );
  }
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
  const signing = prepareSigningConfig(toolchain.toolsRoot);
  runGradleBuild(toolchain, signing);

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
