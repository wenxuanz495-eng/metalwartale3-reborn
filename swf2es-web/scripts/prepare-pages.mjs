#!/usr/bin/env node
// GitHub Pages 无污染部署分支打包脚本：
// 从 swf2es-web/dist/web 生成单提交孤儿分支 gh-pages（自带 .nojekyll、门面首页 index.html 与在线游戏页 play.html），
// 绝不改动当前工作区与 main 主分支，亦不自动执行 git push。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const distWebDir = path.join(webRoot, 'dist', 'web');
const landingTemplatePath = path.join(webRoot, 'src', 'pages-landing.html');
const buildScript = path.join(__dirname, 'build.mjs');

function printHelp() {
  console.log(`用法：node swf2es-web/scripts/prepare-pages.mjs [选项]

选项：
  --branch=<name>     目标本地分支名（默认 gh-pages）
  --repo-url=<url>    GitHub 仓库 HTTPS 地址（默认自动从 git remote origin 推导，或读 MWT_PAGES_REPO_URL）
  --version=<ver>     首页显示的版本号徽章（默认自动读取最新 Git Tag）
  --rebuild           生成分支前强制重新运行 build.mjs --only=multi
  --stage-only=<dir>  仅导出静态站点文件到指定目录（不写 Git 分支，可用于本地预览或 Cloudflare Pages）
  --help, -h          显示本帮助`);
}

function parseArgs(argv) {
  const opts = {
    branch: 'gh-pages',
    repoUrl: process.env.MWT_PAGES_REPO_URL?.trim() || '',
    version: '',
    rebuild: false,
    stageOnly: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--rebuild') {
      opts.rebuild = true;
    } else if (arg.startsWith('--branch=')) {
      opts.branch = arg.slice('--branch='.length).trim();
    } else if (arg.startsWith('--repo-url=')) {
      opts.repoUrl = arg.slice('--repo-url='.length).trim();
    } else if (arg.startsWith('--version=')) {
      opts.version = arg.slice('--version='.length).trim();
    } else if (arg.startsWith('--stage-only=')) {
      opts.stageOnly = path.resolve(process.cwd(), arg.slice('--stage-only='.length));
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!opts.branch) throw new Error('--branch 不能为空');
  return opts;
}

function runGit(args, options = {}) {
  const res = spawnSync('git', args, {
    cwd: options.cwd || repoRoot,
    env: options.env || process.env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  if (res.status !== 0 && !options.allowFail) {
    throw new Error(`git ${args.join(' ')} 失败：${(res.stderr || res.stdout || '').trim()}`);
  }
  return res;
}

function normalizeGitHubUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  const sshMatch = cleaned.match(/^git@([^:]+):(.+)$/);
  if (sshMatch) return `https://${sshMatch[1]}/${sshMatch[2]}`;
  return cleaned;
}

function detectRepoUrl(overrideUrl) {
  if (overrideUrl) return normalizeGitHubUrl(overrideUrl);
  const res = runGit(['remote', 'get-url', 'origin'], { allowFail: true });
  if (res.status === 0 && res.stdout.trim()) {
    return normalizeGitHubUrl(res.stdout.trim());
  }
  throw new Error('无法从 git remote origin 推导仓库地址，请通过 --repo-url=<https://github.com/owner/repo> 指定');
}

function detectVersion(overrideVer) {
  if (overrideVer) return overrideVer;
  const res = runGit(['describe', '--tags', '--abbrev=0'], { allowFail: true });
  if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  return 'latest';
}

function derivePagesUrl(repoUrl) {
  const m = repoUrl.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)$/i);
  if (!m) return '';
  return `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
}

function ensureMultiDist(forceRebuild) {
  const indexHtml = path.join(distWebDir, 'index.html');
  if (!forceRebuild && fs.existsSync(indexHtml)) {
    return;
  }
  console.log('[pages] 正在构建多文件版 dist/web ...');
  const res = spawnSync(process.execPath, [buildScript, '--only=multi'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`build.mjs 失败，退出码 ${res.status}`);
}

function copyDirContents(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirContents(src, dest);
    } else if (entry.isFile()) {
      if (srcDir === distWebDir && entry.name === 'index.html') {
        // 原多文件游戏入口改名为 play.html，由门面页 index.html 引导进入
        fs.copyFileSync(src, path.join(destDir, 'play.html'));
      } else {
        fs.copyFileSync(src, dest);
      }
    }
  }
}

function walkStats(dir) {
  let count = 0;
  let bytes = 0;
  let maxFile = { rel: '', size: 0 };
  const walk = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const sz = fs.statSync(full).size;
        count++;
        bytes += sz;
        if (sz > maxFile.size) {
          maxFile = { rel: path.relative(dir, full).replace(/\\/g, '/'), size: sz };
        }
      }
    }
  };
  walk(dir);
  return { count, bytes, maxFile };
}

function buildLandingHtml({ repoUrl, releasesUrl, version }) {
  if (!fs.existsSync(landingTemplatePath)) {
    throw new Error(`缺少门面首页模板：${landingTemplatePath}`);
  }
  const tpl = fs.readFileSync(landingTemplatePath, 'utf8');
  return tpl
    .replaceAll('@@REPO_URL@@', repoUrl)
    .replaceAll('@@RELEASES_URL@@', releasesUrl)
    .replaceAll('@@VERSION@@', version);
}

function writeOrphanBranch(stageDir, branchName, commitMsg) {
  const tempIndex = path.join(os.tmpdir(), `mwt3-pages-index-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: tempIndex };
  try {
    // 将临时静态目录整体写入独立临时索引，丝毫不影响当前工作区与 main 分支
    runGit(['--work-tree', stageDir, 'add', '--all', '--force'], { env });
    const treeHash = runGit(['write-tree'], { env }).stdout.trim();
    if (!treeHash) throw new Error('git write-tree 返回为空');

    // 创建单提交孤儿 commit（无父提交，彻底避免 100MB 产物历史叠加）
    const commitHash = runGit(['commit-tree', treeHash, '-m', commitMsg], { env }).stdout.trim();
    if (!commitHash) throw new Error('git commit-tree 返回为空');

    runGit(['update-ref', `refs/heads/${branchName}`, commitHash]);
    return commitHash;
  } finally {
    try { fs.rmSync(tempIndex, { force: true }); } catch {}
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoUrl = detectRepoUrl(opts.repoUrl);
  const releasesUrl = `${repoUrl}/releases/latest`;
  const version = detectVersion(opts.version);
  const pagesUrl = derivePagesUrl(repoUrl);

  ensureMultiDist(opts.rebuild);

  const stageDir = opts.stageOnly || fs.mkdtempSync(path.join(os.tmpdir(), 'mwt3-gh-pages-'));
  const shouldCleanupStage = !opts.stageOnly;

  try {
    if (opts.stageOnly) {
      fs.rmSync(stageDir, { recursive: true, force: true });
      fs.mkdirSync(stageDir, { recursive: true });
    }

    copyDirContents(distWebDir, stageDir);
    fs.writeFileSync(path.join(stageDir, '.nojekyll'), '', 'utf8');
    fs.writeFileSync(
      path.join(stageDir, 'index.html'),
      buildLandingHtml({ repoUrl, releasesUrl, version }),
      'utf8',
    );

    const stats = walkStats(stageDir);
    if (stats.maxFile.size >= 100 * 1024 * 1024) {
      throw new Error(`发现超过 GitHub 100MB 限制的单文件：${stats.maxFile.rel}`);
    }

    let commitHash = null;
    if (!opts.stageOnly) {
      const msg = `deploy(pages): publish Superalloy War Log II ${version} online portal & multi-file web build`;
      commitHash = writeOrphanBranch(stageDir, opts.branch, msg);
    }

    console.log('');
    console.log('================ GitHub Pages 准备摘要 ================');
    console.log(`版本徽章    : ${version}`);
    console.log(`仓库主页    : ${repoUrl}`);
    console.log(`下载链接    : ${releasesUrl}`);
    if (pagesUrl) console.log(`预计网址    : ${pagesUrl}`);
    console.log(`静态文件    : ${stats.count} 个（共 ${(stats.bytes / 1024 / 1024).toFixed(2)} MiB）`);
    console.log(`最大单文件  : ${stats.maxFile.rel}（${(stats.maxFile.size / 1024 / 1024).toFixed(2)} MiB）`);
    if (opts.stageOnly) {
      console.log(`导出目录    : ${stageDir}`);
    } else {
      console.log(`本地分支    : ${opts.branch}（单提交孤儿分支，commit ${commitHash.slice(0, 7)}）`);
      console.log(`推送命令    : git push -f origin ${opts.branch}`);
    }
    console.log('=======================================================');
  } finally {
    if (shouldCleanupStage) {
      try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
    }
  }
}

try {
  main();
} catch (err) {
  console.error('[pages] 失败：', err?.message || err);
  process.exitCode = 1;
}
