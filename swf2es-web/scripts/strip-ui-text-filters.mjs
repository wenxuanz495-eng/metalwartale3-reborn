#!/usr/bin/env node
// 构建期旧 UI 纯文字（DefineEditText）滤镜定向清理模块。
// 仅在内存处理打包产物，绝不修改原始 swf/ 源文件，亦不触碰战斗特效与非文字图层。

import zlib from 'node:zlib';

export const UI_TEXT_FILTER_TARGET_SWFS = new Set([
  'swf/newui1130.swf',
  'swf/ui/bookui760.swf',
  'swf/ui/conarmsupgradeui.swf',
  'swf/ui/dailysignui460.swf',
  'swf/ui/gameoverui490.swf',
  'swf/ui/helperui.swf',
  'swf/ui/items1060.swf',
  'swf/ui/payactivityui440.swf',
  'swf/ui/playertrainui450.swf',
  'swf/ui/vipui470.swf',
  'swf/ui/sever1130.swf',
  'swf/ui/union800.swf',
]);

export const VALID_UI_TEXT_FILTER_MODES = [
  'keep',
  'no-bevel',
  'strip-bevel-glow',
  'strip-all',
];

const REMOVE_IDS_BY_MODE = {
  keep: new Set(),
  'no-bevel': new Set([3]), // 方案 A：仅移除 BevelFilter
  'strip-bevel-glow': new Set([2, 3]), // 方案 B：移除 BevelFilter + GlowFilter
  'strip-all': new Set([0, 1, 2, 3, 4, 5, 6, 7]),
};

export function normalizeUiTextFilterMode(value) {
  if (value == null || String(value).trim() === '') return 'keep';
  const mode = String(value).trim().toLowerCase();
  if (!VALID_UI_TEXT_FILTER_MODES.includes(mode)) {
    throw new Error(
      `不支持的 --ui-text-filter 模式：${value}（可选：${VALID_UI_TEXT_FILTER_MODES.join(' | ')}）`,
    );
  }
  return mode;
}

export function shouldProcessUiTextFilterAsset(relPath) {
  if (!relPath) return false;
  const normalized = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  return UI_TEXT_FILTER_TARGET_SWFS.has(normalized);
}

function decompressSwf(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    throw new Error('非法 SWF 缓冲区：长度不足');
  }
  const sig = buf.toString('ascii', 0, 3);
  if (sig === 'FWS') {
    return { sig, raw: buf };
  }
  if (sig === 'CWS') {
    const body = zlib.inflateSync(buf.subarray(8));
    const raw = Buffer.concat([Buffer.from('FWS', 'ascii'), buf.subarray(3, 8), body]);
    return { sig, raw };
  }
  throw new Error(`不支持的 SWF 压缩头：${sig}`);
}

function recompressSwf(sig, rawUncompressed) {
  const out = Buffer.from(rawUncompressed);
  out.writeUInt32LE(out.length, 4);
  if (sig === 'FWS') {
    out.write('FWS', 0, 'ascii');
    return out;
  }
  const header = Buffer.from(out.subarray(0, 8));
  header.write('CWS', 0, 'ascii');
  const compressed = zlib.deflateSync(out.subarray(8), { level: 9 });
  return Buffer.concat([header, compressed]);
}

function readRectSize(buf, off) {
  const nbits = buf[off] >> 3;
  return Math.ceil((5 + nbits * 4) / 8);
}

function skipMatrix(buf, off) {
  let bitPos = off * 8;
  const readBits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v << 1) | ((buf[bitPos >> 3] >> (7 - (bitPos & 7))) & 1);
      bitPos++;
    }
    return v;
  };
  if (readBits(1)) {
    const nScaleBits = readBits(5);
    readBits(nScaleBits * 2);
  }
  if (readBits(1)) {
    const nRotateBits = readBits(5);
    readBits(nRotateBits * 2);
  }
  const nTranslateBits = readBits(5);
  readBits(nTranslateBits * 2);
  return Math.ceil(bitPos / 8);
}

function skipCxformWithAlpha(buf, off) {
  let bitPos = off * 8;
  const readBits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v << 1) | ((buf[bitPos >> 3] >> (7 - (bitPos & 7))) & 1);
      bitPos++;
    }
    return v;
  };
  const hasAdd = readBits(1);
  const hasMul = readBits(1);
  const nbits = readBits(4);
  if (hasMul) readBits(nbits * 4);
  if (hasAdd) readBits(nbits * 4);
  return Math.ceil(bitPos / 8);
}

function skipCString(buf, off) {
  let p = off;
  while (p < buf.length && buf[p] !== 0) p++;
  if (p >= buf.length) throw new Error(`CString 缺少终止 0 字节（偏移 ${off}）`);
  return p + 1;
}

function parseFilterList(buf, off) {
  if (off >= buf.length) throw new Error(`FilterList 偏移越界：${off}`);
  const count = buf[off++];
  const items = [];
  for (let i = 0; i < count; i++) {
    const start = off;
    if (off >= buf.length) throw new Error(`FilterList 第 ${i} 项越界`);
    const id = buf[off++];
    if (id === 0) {
      off += 23; // DropShadowFilter
    } else if (id === 1) {
      off += 9; // BlurFilter
    } else if (id === 2) {
      off += 15; // GlowFilter
    } else if (id === 3) {
      off += 27; // BevelFilter
    } else if (id === 4 || id === 7) {
      const numColors = buf[off++];
      off += numColors * 5 + 19; // GradientGlow / GradientBevel
    } else if (id === 5) {
      const mx = buf[off++];
      const my = buf[off++];
      off += 8 + mx * my * 4 + 5; // ConvolutionFilter
    } else if (id === 6) {
      off += 80; // ColorMatrixFilter
    } else {
      throw new Error(`遇到未知 SWF FilterID=${id}（偏移 ${start}）`);
    }
    if (off > buf.length) {
      throw new Error(`FilterID=${id} 长度越界（end=${off} > ${buf.length}）`);
    }
    items.push({ id, raw: buf.subarray(start, off) });
  }
  return { items, nextOff: off };
}

function parseTags(buf, startOff, endOff) {
  const tags = [];
  let off = startOff;
  let sawEnd = false;
  while (off + 2 <= endOff) {
    const tagStart = off;
    const codeAndLen = buf.readUInt16LE(off);
    off += 2;
    const code = codeAndLen >> 6;
    let len = codeAndLen & 0x3f;
    if (len === 0x3f) {
      if (off + 4 > endOff) throw new Error(`长标签头越界（code=${code}）`);
      len = buf.readUInt32LE(off);
      off += 4;
    }
    if (off + len > endOff) {
      throw new Error(`标签内容越界（code=${code}, len=${len}, end=${off + len} > ${endOff}）`);
    }
    tags.push({
      code,
      data: buf.subarray(off, off + len),
      rawTag: buf.subarray(tagStart, off + len),
    });
    off += len;
    if (code === 0) {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw new Error('SWF 标签流缺少 End 标签（code=0）');
  return { tags, parsedEnd: off };
}

function encodeTag(code, payload) {
  if (payload.length < 0x3f) {
    const hdr = Buffer.alloc(2);
    hdr.writeUInt16LE((code << 6) | payload.length, 0);
    return Buffer.concat([hdr, payload]);
  }
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE((code << 6) | 0x3f, 0);
  hdr.writeUInt32LE(payload.length, 2);
  return Buffer.concat([hdr, payload]);
}

function processTimelineTags(tags, editTexts, removeIds, stats, isTopLevel) {
  const depthChar = new Map();
  let anyChanged = false;
  const outChunks = [];

  for (const tag of tags) {
    if (tag.code === 26 || tag.code === 70) {
      const d = tag.data;
      const f1 = d[0];
      let p = 1;
      let f2 = 0;
      if (tag.code === 70) {
        f2 = d[1];
        p = 2;
      }
      const depth = d.readUInt16LE(p);
      p += 2;
      if (tag.code === 70 && ((f2 & 0x08) || ((f2 & 0x10) && !(f1 & 0x02)))) {
        p = skipCString(d, p);
      }
      let cid = depthChar.get(depth);
      if (f1 & 0x02) {
        cid = d.readUInt16LE(p);
        p += 2;
        depthChar.set(depth, cid);
      }
      if (tag.code === 70 && (f2 & 0x01)) {
        if (f1 & 0x04) p = skipMatrix(d, p);
        if (f1 & 0x08) p = skipCxformWithAlpha(d, p);
        if (f1 & 0x10) p += 2;
        if (f1 & 0x20) p = skipCString(d, p);
        if (f1 & 0x40) p += 2;
        const filterStart = p;
        const { items, nextOff: filterEnd } = parseFilterList(d, filterStart);

        if (editTexts.has(cid)) {
          const kept = items.filter(it => !removeIds.has(it.id));
          const removedHere = items.length - kept.length;
          if (removedHere > 0) {
            stats.po3Touched++;
            stats.removedFilters += removedHere;
            stats.remainingEditTextFilters += kept.length;
            const prefix = Buffer.from(d.subarray(0, filterStart));
            const suffix = d.subarray(filterEnd);
            let newPayload;
            if (kept.length === 0) {
              prefix[1] = f2 & ~0x01;
              newPayload = Buffer.concat([prefix, suffix]);
            } else {
              newPayload = Buffer.concat([
                prefix,
                Buffer.from([kept.length]),
                ...kept.map(it => it.raw),
                suffix,
              ]);
            }
            outChunks.push(encodeTag(70, newPayload));
            anyChanged = true;
            continue;
          } else {
            stats.remainingEditTextFilters += items.length;
          }
        } else {
          stats.nonTextFilters += items.length;
        }
      }
      outChunks.push(tag.rawTag);
    } else if (tag.code === 28) {
      depthChar.delete(tag.data.readUInt16LE(0));
      outChunks.push(tag.rawTag);
    } else if (isTopLevel && tag.code === 39) {
      // DefineSprite
      const spriteHeader = tag.data.subarray(0, 4);
      const { tags: subTags } = parseTags(tag.data, 4, tag.data.length);
      const subRes = processTimelineTags(subTags, editTexts, removeIds, stats, false);
      if (subRes.changed) {
        const newSpritePayload = Buffer.concat([spriteHeader, subRes.buffer]);
        outChunks.push(encodeTag(39, newSpritePayload));
        anyChanged = true;
      } else {
        outChunks.push(tag.rawTag);
      }
    } else if (isTopLevel && tag.code === 34) {
      // DefineButton2
      const btnRes = processDefineButton2(tag.data, editTexts, removeIds, stats);
      if (btnRes.changed) {
        outChunks.push(encodeTag(34, btnRes.payload));
        anyChanged = true;
      } else {
        outChunks.push(tag.rawTag);
      }
    } else {
      outChunks.push(tag.rawTag);
    }
  }

  return {
    changed: anyChanged,
    buffer: anyChanged ? Buffer.concat(outChunks) : null,
  };
}

function processDefineButton2(d, editTexts, removeIds, stats) {
  const actionOffset = d.readUInt16LE(3);
  const recordsLimit = actionOffset === 0 ? d.length : 3 + actionOffset;
  let p = 5;
  let changed = false;
  const recordChunks = [];
  let endBytePos = -1;

  while (p < recordsLimit) {
    const recStart = p;
    const flags = d[p++];
    if (flags === 0) {
      endBytePos = recStart;
      break;
    }
    const cid = d.readUInt16LE(p);
    p += 2;
    p += 2; // PlaceDepth
    p = skipMatrix(d, p);
    p = skipCxformWithAlpha(d, p);

    let filterStart = -1;
    let filterEnd = -1;
    let items = null;
    if (flags & 0x10) {
      filterStart = p;
      const parsed = parseFilterList(d, p);
      items = parsed.items;
      filterEnd = parsed.nextOff;
      p = filterEnd;
    }
    if (flags & 0x20) {
      p += 1; // BlendMode
    }
    const recEnd = p;

    if (items && editTexts.has(cid)) {
      const kept = items.filter(it => !removeIds.has(it.id));
      const removedHere = items.length - kept.length;
      if (removedHere > 0) {
        stats.btnTouched++;
        stats.removedFilters += removedHere;
        stats.remainingEditTextFilters += kept.length;
        const prefix = Buffer.from(d.subarray(recStart, filterStart));
        const suffix = d.subarray(filterEnd, recEnd);
        if (kept.length === 0) {
          prefix[0] = flags & ~0x10;
          recordChunks.push(Buffer.concat([prefix, suffix]));
        } else {
          recordChunks.push(Buffer.concat([
            prefix,
            Buffer.from([kept.length]),
            ...kept.map(it => it.raw),
            suffix,
          ]));
        }
        changed = true;
        continue;
      } else {
        stats.remainingEditTextFilters += items.length;
      }
    } else if (items) {
      stats.nonTextFilters += items.length;
    }

    recordChunks.push(d.subarray(recStart, recEnd));
  }

  if (endBytePos < 0) {
    throw new Error('DefineButton2 缺少 ButtonRecord 终止字节 0x00');
  }
  if (!changed) {
    return { changed: false, payload: null };
  }

  const newRecordsBuf = Buffer.concat(recordChunks);
  const oldRecordsLen = endBytePos - 5;
  const delta = newRecordsBuf.length - oldRecordsLen;
  const header = Buffer.from(d.subarray(0, 5));
  if (actionOffset !== 0) {
    const newActionOffset = actionOffset + delta;
    if (newActionOffset < 0 || newActionOffset > 0xffff) {
      throw new Error(`DefineButton2 ActionOffset 溢出：${actionOffset} -> ${newActionOffset}`);
    }
    header.writeUInt16LE(newActionOffset, 3);
  }
  const tail = d.subarray(endBytePos); // 包含终止 0x00 及后续 ButtonCondAction
  return {
    changed: true,
    payload: Buffer.concat([header, newRecordsBuf, tail]),
  };
}

function scanVerify(swfBuffer, removeIds) {
  const { raw } = decompressSwf(swfBuffer);
  const declaredLen = raw.readUInt32LE(4);
  if (declaredLen !== raw.length) {
    throw new Error(`二次自检失败：SWF FileLength=${declaredLen} 与实际解压长度 ${raw.length} 不一致`);
  }
  const headerEnd = 8 + readRectSize(raw, 8) + 4;
  const { tags } = parseTags(raw, headerEnd, raw.length);
  const editTexts = new Set();
  for (const t of tags) {
    if (t.code === 37 || t.code === 11 || t.code === 33) {
      editTexts.add(t.data.readUInt16LE(0));
    }
  }
  const verifyStats = {
    po3Touched: 0,
    btnTouched: 0,
    removedFilters: 0,
    remainingEditTextFilters: 0,
    nonTextFilters: 0,
  };
  processTimelineTags(tags, editTexts, removeIds, verifyStats, true);
  return verifyStats;
}

export function stripUiTextFiltersFromSwf(swfBuffer, rawMode = 'keep') {
  const mode = normalizeUiTextFilterMode(rawMode);
  if (mode === 'keep') {
    return {
      buffer: swfBuffer,
      stats: {
        mode,
        modified: false,
        editTextCount: 0,
        po3Touched: 0,
        btnTouched: 0,
        removedFilters: 0,
        remainingEditTextFilters: 0,
        nonTextFiltersBefore: 0,
        nonTextFiltersAfter: 0,
        bytesBefore: swfBuffer.length,
        bytesAfter: swfBuffer.length,
      },
    };
  }

  const removeIds = REMOVE_IDS_BY_MODE[mode];
  const { sig, raw } = decompressSwf(swfBuffer);
  const headerEnd = 8 + readRectSize(raw, 8) + 4;
  const { tags } = parseTags(raw, headerEnd, raw.length);

  const editTexts = new Set();
  for (const tag of tags) {
    if (tag.code === 37 || tag.code === 11 || tag.code === 33) {
      editTexts.add(tag.data.readUInt16LE(0));
    }
  }

  const stats = {
    po3Touched: 0,
    btnTouched: 0,
    removedFilters: 0,
    remainingEditTextFilters: 0,
    nonTextFilters: 0,
  };
  const res = processTimelineTags(tags, editTexts, removeIds, stats, true);

  if (!res.changed) {
    return {
      buffer: swfBuffer,
      stats: {
        mode,
        modified: false,
        editTextCount: editTexts.size,
        po3Touched: 0,
        btnTouched: 0,
        removedFilters: 0,
        remainingEditTextFilters: stats.remainingEditTextFilters,
        nonTextFiltersBefore: stats.nonTextFilters,
        nonTextFiltersAfter: stats.nonTextFilters,
        bytesBefore: swfBuffer.length,
        bytesAfter: swfBuffer.length,
      },
    };
  }

  const newUncompressed = Buffer.concat([raw.subarray(0, headerEnd), res.buffer]);
  const outBuf = recompressSwf(sig, newUncompressed);

  // 重写后立即二次全量解析自检
  const after = scanVerify(outBuf, removeIds);
  if (after.removedFilters !== 0) {
    throw new Error(`二次自检失败：仍有 ${after.removedFilters} 个应移除的文字滤镜残留`);
  }
  if (after.nonTextFilters !== stats.nonTextFilters) {
    throw new Error(
      `二次自检失败：非文字滤镜数量发生变化（${stats.nonTextFilters} -> ${after.nonTextFilters}）`,
    );
  }

  return {
    buffer: outBuf,
    stats: {
      mode,
      modified: true,
      editTextCount: editTexts.size,
      po3Touched: stats.po3Touched,
      btnTouched: stats.btnTouched,
      removedFilters: stats.removedFilters,
      remainingEditTextFilters: after.remainingEditTextFilters,
      nonTextFiltersBefore: stats.nonTextFilters,
      nonTextFiltersAfter: after.nonTextFilters,
      bytesBefore: swfBuffer.length,
      bytesAfter: outBuf.length,
    },
  };
}
