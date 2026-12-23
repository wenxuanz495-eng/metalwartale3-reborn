#!/usr/bin/env node
// 补丁 swf2es dist/swf2es.js，使其可在单文件 HTML 的 blob: + file:// 环境离线运行。
// 仅依赖 Node 24 内置模块。

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MWT_ORIGIN = 'https://mwt3.local/dist/';
const MWT_SWF2ES_URL = `${MWT_ORIGIN}swf2es.js`;

/**
 * 读取 WASM 的 ULEB128。
 * @param {Buffer} buf
 * @param {number} offset
 * @returns {{ value: number, next: number }}
 */
function readUleb(buf, offset) {
  let value = 0;
  let shift = 0;
  let pos = offset;
  for (let i = 0; i < 5; i++) {
    if (pos >= buf.length) throw new Error('WASM 截断：ULEB128 越界');
    const byte = buf[pos++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: pos };
    shift += 7;
  }
  throw new Error('WASM 非法：ULEB128 过长');
}

/**
 * 去除 WASM 自定义段中的 name / producers / .debug_* 段，减小单文件体积。
 * @param {Buffer|Uint8Array} input
 * @returns {Buffer}
 */
export function stripWasmDebugSections(input) {
  const data = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (
    data.length < 8 ||
    data[0] !== 0x00 || data[1] !== 0x61 || data[2] !== 0x73 || data[3] !== 0x6d ||
    data[4] !== 0x01 || data[5] !== 0x00 || data[6] !== 0x00 || data[7] !== 0x00
  ) {
    throw new Error('WASM 魔数或版本不合法');
  }

  const chunks = [data.subarray(0, 8)];
  let pos = 8;
  while (pos < data.length) {
    const start = pos;
    const id = data[pos++];
    const sizeInfo = readUleb(data, pos);
    const size = sizeInfo.value;
    pos = sizeInfo.next;
    const payloadStart = pos;
    const payloadEnd = payloadStart + size;
    if (payloadEnd > data.length) throw new Error('WASM 截断：section 长度越界');

    let drop = false;
    if (id === 0) {
      const nameLenInfo = readUleb(data, payloadStart);
      const nameLen = nameLenInfo.value;
      const nameStart = nameLenInfo.next;
      const nameEnd = nameStart + nameLen;
      if (nameEnd > payloadEnd) throw new Error('WASM 截断：custom section 名称越界');
      const name = data.subarray(nameStart, nameEnd).toString('utf8');
      drop = name === 'name' || name === 'producers' || name.startsWith('.debug_');
    }

    if (!drop) chunks.push(data.subarray(start, payloadEnd));
    pos = payloadEnd;
  }
  return Buffer.concat(chunks);
}

/**
 * 对 swf2es.js 源码执行 A~E 锚点补丁。
 * 关键锚点 A/B/C/D 任一未命中都会抛错，防止静默产出坏包。
 * @param {string} src
 * @returns {{ code: string, stats: object }}
 */
export function patchSwf2esSource(src) {
  if (typeof src !== 'string' || src.length === 0) {
    throw new Error('patchSwf2esSource: 源码必须是非空字符串');
  }

  // A: 替换 import.meta.url 自动路径推导，固定单文件虚拟源。
  const anchorA = /let\s+(\w+)\s*=\s*new URL\(import\.meta\.url\);[\s\S]{0,800}?(\w+)\.p\s*=\s*`\$\{\1\.href\}\/dist\/`;[\s\S]{0,800}?\2\.u\s*=\s*(?:\([^)]*\)|\w+)\s*=>\s*`\$\{\w+\}\/dist\/\$\{\w+\([^)]*\)\}`\s*\}/;

  // B: 动态 import("./"+I.u(A)) 改为 __mwtChunk 钩子。
  const anchorB = /((\w+)\.f\.j\s*=\s*function\((\w+),(\w+)\)\{[\s\S]{0,800}?)(import\("\.\/"\+(\w+)\.u\((\w+)\)\))([\s\S]{0,800}?\};)/;

  // C: 去掉 chunk 路径的 "chunks/" 前缀。
  const anchorC = /(\w+\.u\s*=\s*(?:\([^)]*\)|\w+)\s*=>\s*)"chunks\/"\+/;

  // D: worker URL 钩子。
  const anchorD = /workerUrl:\s*(`\$\{\w+\.p\}worker\.js`|\w+\.p\s*\+\s*"worker\.js")/;

  // E: capture-worklet URL 钩子（可选健壮性）。
  const anchorE = /(\w+)\.exports\s*=\s*(\w+)\.p\s*\+\s*"capture-worklet\.js"/;

  const missing = [];
  if (!anchorA.test(src)) missing.push('A(import.meta.url 自动路径推导)');
  if (!anchorB.test(src)) missing.push('B(chunk 动态 import)');
  if (!anchorC.test(src)) missing.push('C(chunks/ 前缀)');
  if (!anchorD.test(src)) missing.push('D(workerUrl 钩子)');
  if (missing.length) {
    throw new Error(`swf2es.js 关键锚点未命中：${missing.join('、')}；请检查 swf2es 版本是否变化`);
  }

  let code = src;
  let importMetaUrlReplaced = 0;

  code = code.replace(anchorA, (_, _urlVar, requireVar) => `${requireVar}.p="${MWT_ORIGIN}"`);

  code = code.replace(
    anchorB,
    (_, prefix, _loaderVar, _argA, _argG, _importExpr, chunkVar, chunkId, suffix) => {
      const replacement = `(self.__mwtChunk&&self.__mwtChunk(${chunkVar}.u(${chunkId}))||Promise.reject(Error("missing chunk "+${chunkId})))`;
      return `${prefix}${replacement}${suffix}`;
    },
  );

  code = code.replace(anchorC, '$1');

  code = code.replace(anchorD, 'workerUrl:self.__mwtWorkerUrl||$1');

  const hasE = anchorE.test(code);
  if (hasE) {
    code = code.replace(anchorE, '$1.exports=self.__mwtWorkletUrl||($2.p+"capture-worklet.js")');
  }

  // 其余 import.meta.url 统一替换为虚拟源 URL，避免 blob:/file:// 下路径推导。
  code = code.replaceAll('import.meta.url', () => {
    importMetaUrlReplaced++;
    return JSON.stringify(MWT_SWF2ES_URL);
  });

  const stats = {
    anchorA: true,
    anchorB: true,
    anchorC: true,
    anchorD: true,
    anchorE: hasE,
    importMetaUrlReplaced,
    bytesBefore: Buffer.byteLength(src, 'utf8'),
    bytesAfter: Buffer.byteLength(code, 'utf8'),
  };

  return { code, stats };
}

// 直接执行时做一次自测：读取工具区 swf2es，验证补丁与 WASM 裁剪。
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  try {
    const toolsDir = process.env.MWT_WEB_TOOLS || 'D:\\superalloy\\web-tools';
    const distDir = path.join(toolsDir, 'swf2es-packages', 'node_modules', 'swf2es', 'dist');
    const src = readFileSync(path.join(distDir, 'swf2es.js'), 'utf8');
    const { code, stats } = patchSwf2esSource(src);
    if (code.includes('import.meta.url')) throw new Error('补丁后仍残留 import.meta.url');

    const wasm = readFileSync(path.join(distDir, 'codegen.wasm'));
    const stripped = stripWasmDebugSections(wasm);

    console.log('[patch-swf2es] 自测通过');
    console.log(JSON.stringify(stats, null, 2));
    console.log(`[patch-swf2es] codegen.wasm: ${wasm.length} -> ${stripped.length} bytes`);
  } catch (err) {
    console.error('[patch-swf2es] 自测失败：', err?.message || err);
    process.exitCode = 1;
  }
}
