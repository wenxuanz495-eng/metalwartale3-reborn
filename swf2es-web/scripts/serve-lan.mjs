#!/usr/bin/env node
// M7 局域网手机真机试玩静态服务器（零外部依赖，支持音频 Range 请求与自动找空闲端口）
// 用法：node swf2es-web/scripts/serve-lan.mjs [--port=8080]

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const distWebDir = path.join(webRoot, 'dist', 'web');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.swf': 'application/x-shockwave-flash',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

function parsePreferredPort(argv) {
  for (const arg of argv) {
    if (arg.startsWith('--port=')) {
      const p = Number(arg.slice('--port='.length));
      if (Number.isInteger(p) && p >= 1024 && p <= 65535) return p;
    }
  }
  return 8080;
}

function ensureDistWebExists() {
  const indexHtml = path.join(distWebDir, 'index.html');
  if (fs.existsSync(indexHtml)) return;
  console.log('[M7 局域网服务] 尚未检测到 swf2es-web/dist/web/，正在自动为您生成多文件浏览器版...');
  const res = spawnSync(process.execPath, [path.join(__dirname, 'build.mjs'), '--only=multi'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (res.status !== 0 || !fs.existsSync(indexHtml)) {
    console.error('[错误] 自动构建多文件版失败，请先执行 node swf2es-web/scripts/build.mjs');
    process.exit(1);
  }
}

function listLanIPv4() {
  const nets = os.networkInterfaces();
  const primary = [];
  const virtual = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!Array.isArray(addrs)) continue;
    const lower = name.toLowerCase();
    const isVirt =
      lower.includes('wsl') ||
      lower.includes('vethernet') ||
      lower.includes('hyper-v') ||
      lower.includes('vmware') ||
      lower.includes('virtualbox') ||
      lower.includes('docker') ||
      lower.includes('loopback');
    for (const info of addrs) {
      if (!info || info.internal) continue;
      const fam = info.family === 4 || info.family === 'IPv4';
      if (!fam || !info.address) continue;
      const item = { name, address: info.address };
      if (isVirt) virtual.push(item);
      else primary.push(item);
    }
  }
  return { primary, virtual };
}

function safeResolveAsset(urlPath) {
  let decoded = '/';
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] || '/');
  } catch {
    return null;
  }
  if (decoded === '/' || decoded === '') decoded = '/index.html';
  const normalized = path.normalize(decoded).replace(/^([/\\])+/, '');
  const full = path.resolve(distWebDir, normalized);
  const rel = path.relative(distWebDir, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return full;
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const rawUrl = String(req.url || '/');
    if (rawUrl.startsWith('/favicon.ico')) {
      res.writeHead(204);
      res.end();
      return;
    }

    const filePath = safeResolveAsset(rawUrl);
    if (!filePath || !fs.existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    let stat = null;
    try {
      stat = fs.statSync(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const baseName = path.basename(filePath).toLowerCase();
    const cacheControl =
      ext === '.html' || baseName === 'mwt-save.js'
        ? 'no-cache'
        : 'public, max-age=300';

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader) && stat.size > 0) {
      const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
      let start = startStr === '' ? 0 : parseInt(startStr, 10);
      let end = endStr === '' ? stat.size - 1 : parseInt(endStr, 10);
      if (startStr === '' && endStr !== '') {
        start = Math.max(0, stat.size - parseInt(endStr, 10));
        end = stat.size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      end = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cacheControl,
      });
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

function listenWithFallback(server, startPort, maxTries = 12) {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryNext = port => {
      attempt++;
      const onError = err => {
        server.removeListener('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && attempt < maxTries) {
          tryNext(port + 1);
        } else {
          reject(err);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '0.0.0.0');
    };
    tryNext(startPort);
  });
}

async function main() {
  ensureDistWebExists();
  const preferredPort = parsePreferredPort(process.argv.slice(2));
  const server = createStaticServer();
  const port = await listenWithFallback(server, preferredPort);
  const { primary, virtual } = listLanIPv4();

  console.log('');
  console.log('================================================================');
  console.log('  《超合金战记 III》 M7 手机端 / 局域网真机试玩服务已启动！');
  console.log('================================================================');
  console.log(`  服务目录 : ${distWebDir}`);
  console.log(`  电脑本机 : http://127.0.0.1:${port}/`);
  console.log('');
  if (primary.length > 0) {
    console.log('  请在【连同一个家里 Wi-Fi】的手机浏览器（推荐 Chrome / Edge）输入：');
    for (const item of primary) {
      console.log(`    👉  http://${item.address}:${port}/    （网卡：${item.name}）`);
    }
  } else if (virtual.length > 0) {
    console.log('  检测到以下网络地址（若含虚拟网卡，请优先选 192.168.x.x）：');
    for (const item of virtual) {
      console.log(`    👉  http://${item.address}:${port}/    （网卡：${item.name}）`);
    }
  } else {
    console.log('  [提示] 未检测到局域网 Wi-Fi/网线 IPv4 地址，请检查电脑是否已连入路由器。');
  }
  console.log('');
  console.log('  【手机试玩小贴士】');
  console.log('  1. 若 Windows 弹出「防火墙安全警报」，请勾选专用网络并点「允许访问」；');
  console.log('  2. 手机横屏打开后，点右下角「全屏」即可全屏畅玩；点「触控」可切换 4 种摇杆模式与拖拽改键位；');
  console.log('  3. 点「存档」可直接导入电脑端导出的 game_save.bin，两边存档 100% 互通；');
  console.log('  4. 试玩结束后，直接关闭此窗口（或按 Ctrl+C）即可关闭服务。');
  console.log('================================================================');
  console.log('');
}

main().catch(err => {
  console.error('[M7 局域网服务启动失败]', err);
  process.exit(1);
});
