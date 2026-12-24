#!/usr/bin/env node
// 轻量本地 HTTP 服务器：托管 swf2es-web/dist/web/，供多文件目录模式调试与冒烟测试复用。
// 仅依赖 Node 24 内置模块。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..', 'dist', 'web');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.swf': 'application/x-shockwave-flash',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.ico': 'image/x-icon',
};

function sendText(res, status, text) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function sendFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'content-length': String(stat.size),
    'cache-control': 'no-store',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) sendText(res, 500, 'Internal Server Error');
    else res.destroy();
  });
  stream.pipe(res);
}

function handleRequest(req, res, rootDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'content-type': 'text/plain; charset=utf-8',
      'allow': 'GET, HEAD',
    });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendText(res, 400, 'Bad Request');
    return;
  }

  // 禁止空字节、反斜杠与 .. 路径穿越。
  if (pathname.includes('\0') || pathname.includes('\\')) {
    sendText(res, 400, 'Bad Request');
    return;
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments.some(segment => segment === '..' || segment === '.')) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  if (segments.length === 0) segments.push('index.html');
  if (segments.length === 1 && segments[0] === 'favicon.ico') {
    res.writeHead(204, { 'cache-control': 'no-store' });
    res.end();
    return;
  }

  const filePath = path.resolve(rootDir, ...segments);
  const relative = path.relative(rootDir, filePath);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    sendText(res, 404, 'Not Found');
    return;
  }

  if (stat.isDirectory()) {
    const indexPath = path.join(filePath, 'index.html');
    try {
      stat = fs.statSync(indexPath);
      sendFile(req, res, indexPath, stat);
    } catch {
      sendText(res, 404, 'Not Found');
    }
    return;
  }

  if (!stat.isFile()) {
    sendText(res, 404, 'Not Found');
    return;
  }

  sendFile(req, res, filePath, stat);
}

/**
 * 启动本地静态服务器。
 * 兼容 startServer(port) 与 startServer({ rootDir, port, host }) 两种调用方式。
 * @param {number|{rootDir?: string, port?: number, host?: string}} [portOrOptions=8787]
 * @returns {Promise<{ server: import('node:http').Server, port: number, url: string, close: () => Promise<void> }>}
 */
export async function startServer(portOrOptions = 8787) {
  const options =
    portOrOptions && typeof portOrOptions === 'object'
      ? portOrOptions
      : { port: portOrOptions };
  const rootDir = path.resolve(options.rootDir || webRoot);
  const port = Number(options.port ?? 8787);
  const host = options.host || '127.0.0.1';

  if (!fs.existsSync(rootDir)) {
    throw new Error(`多文件目录不存在：${rootDir}；请先运行 node swf2es-web/scripts/build.mjs`);
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res, rootDir);
  });

  await new Promise((resolve, reject) => {
    const onError = err => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });

  const address = server.address();
  const actualPort = address && typeof address === 'object' ? address.port : port;
  return {
    server,
    port: actualPort,
    url: `http://${host}:${actualPort}/`,
    close: () =>
      new Promise(resolve => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}

function parsePort(argv) {
  let port = 8787;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length));
    } else if (arg === '--port') {
      port = Number(argv[++i]);
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法：node swf2es-web/scripts/serve.mjs [--port=8787]');
      process.exit(0);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('端口必须是 0~65535 的整数');
  }
  return port;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  try {
    const port = parsePort(process.argv.slice(2));
    const { url } = await startServer(port);
    console.log(`[serve] 多文件目录模式：${url}`);
    console.log(`[serve] 托管目录：${webRoot}`);
    console.log('[serve] 按 Ctrl+C 停止');
  } catch (err) {
    console.error('[serve] 启动失败：', err?.message || err);
    process.exitCode = 1;
  }
}
