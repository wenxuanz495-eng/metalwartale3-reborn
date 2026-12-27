#!/usr/bin/env node
/**
 * 无损三切片脚本：将 swf/scene_mothership.swf 中两张 4985×560 的超宽透明背景
 * （charId=6 与 charId=17，DefineBitsLossless2 fmt=5）无损切分为 3 张
 * （2048×560 + 2048×560 + 889×560），并精确重建引用它们的 5 个 DefineShape
 * （charId=7, 18, 23, 27, 35），使全游戏所有位图尺寸均 <= 4096（航母背景 <= 2048）。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SWF_PATH = path.join(REPO_ROOT, 'swf', 'scene_mothership.swf');
const BACKUP_PATH = path.join(REPO_ROOT, 'config', 'build', 'backups', 'scene_mothership.orig.swf');
const MANIFEST_PATH = path.join(REPO_ROOT, 'config', 'build', 'current-resource-manifest.sha256');

const SLICE_RANGES = [
  { x0: 0, x1: 2048 },
  { x0: 2048, x1: 4096 },
  { x0: 4096, x1: 4985 },
];

class BitWriter {
  constructor() {
    this.bytes = [];
    this.cur = 0;
    this.bitCount = 0;
  }
  writeBit(b) {
    this.cur = (this.cur << 1) | (b ? 1 : 0);
    this.bitCount++;
    if (this.bitCount === 8) {
      this.bytes.push(this.cur & 0xff);
      this.cur = 0;
      this.bitCount = 0;
    }
  }
  align() {
    if (this.bitCount > 0) {
      this.bytes.push((this.cur << (8 - this.bitCount)) & 0xff);
      this.cur = 0;
      this.bitCount = 0;
    }
  }
  writeUB(val, bits) {
    for (let i = bits - 1; i >= 0; i--) {
      this.writeBit((val >>> i) & 1);
    }
  }
  writeSB(val, bits) {
    for (let i = bits - 1; i >= 0; i--) {
      this.writeBit((val >> i) & 1);
    }
  }
  writeU8(v) {
    this.align();
    this.bytes.push(v & 0xff);
  }
  writeU16LE(v) {
    this.align();
    this.bytes.push(v & 0xff, (v >>> 8) & 0xff);
  }
  toBuffer() {
    this.align();
    return Buffer.from(this.bytes);
  }
}

function bitsNeededSigned(vals) {
  let maxBits = 0;
  for (const v of vals) {
    if (v === 0) continue;
    let b = 1;
    while (b < 31) {
      const min = -(2 ** (b - 1));
      const max = (2 ** (b - 1)) - 1;
      if (v >= min && v <= max) break;
      b++;
    }
    if (b > maxBits) maxBits = b;
  }
  return maxBits;
}

function writeRect(w, { xmin, ymin, xmax, ymax }) {
  w.align();
  const nb = Math.max(1, bitsNeededSigned([xmin, xmax, ymin, ymax]));
  w.writeUB(nb, 5);
  w.writeSB(xmin, nb);
  w.writeSB(xmax, nb);
  w.writeSB(ymin, nb);
  w.writeSB(ymax, nb);
  w.align();
}

function writeMatrix(w, { sx, sy, tx, ty }) {
  w.align();
  const sxF = Math.round(sx * 65536);
  const syF = Math.round(sy * 65536);
  const sb = Math.max(1, bitsNeededSigned([sxF, syF]));
  w.writeUB(1, 1); // HasScale
  w.writeUB(sb, 5);
  w.writeSB(sxF, sb);
  w.writeSB(syF, sb);
  w.writeUB(0, 1); // HasRotate = 0
  const tb = bitsNeededSigned([tx, ty]);
  w.writeUB(tb, 5);
  if (tb > 0) {
    w.writeSB(tx, tb);
    w.writeSB(ty, tb);
  }
  w.align();
}

function writeFillStyles(w, fills) {
  w.align();
  w.writeU8(fills.length);
  for (const f of fills) {
    w.writeU8(0x43); // Non-smoothed clipped bitmap (CLAMP_TO_EDGE)
    w.writeU16LE(f.bid);
    writeMatrix(w, f);
  }
}

function writeLineStyles(w) {
  w.align();
  w.writeU8(0);
}

function emitStraightEdge(w, x0, y0, x1, y1) {
  const totalDx = x1 - x0;
  const totalDy = y1 - y0;
  if (totalDx === 0 && totalDy === 0) return;
  const maxStep = 65535;
  const steps = Math.max(1, Math.ceil(Math.abs(totalDx) / maxStep), Math.ceil(Math.abs(totalDy) / maxStep));
  let cx = x0;
  let cy = y0;
  for (let s = 1; s <= steps; s++) {
    const nx = s === steps ? x1 : x0 + Math.round((totalDx * s) / steps);
    const ny = s === steps ? y1 : y0 + Math.round((totalDy * s) / steps);
    const dx = nx - cx;
    const dy = ny - cy;
    cx = nx;
    cy = ny;
    if (dx === 0 && dy === 0) continue;
    const nb = Math.max(2, bitsNeededSigned([dx, dy]));
    if (nb > 17) throw new Error(`Edge delta overflow: dx=${dx}, dy=${dy}, nb=${nb}`);
    w.writeUB(1, 1); // TypeFlag = Edge
    w.writeUB(1, 1); // StraightFlag = 1
    w.writeUB(nb - 2, 4);
    if (dx !== 0 && dy !== 0) {
      w.writeUB(1, 1); // GeneralLineFlag = 1
      w.writeSB(dx, nb);
      w.writeSB(dy, nb);
    } else if (dy !== 0) {
      w.writeUB(0, 1); // GeneralLineFlag = 0
      w.writeUB(1, 1); // VertLineFlag = 1
      w.writeSB(dy, nb);
    } else {
      w.writeUB(0, 1); // GeneralLineFlag = 0
      w.writeUB(0, 1); // VertLineFlag = 0 (horizontal)
      w.writeSB(dx, nb);
    }
  }
}

function rectPoly(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function buildShapeTag(charId, tagType, bounds, layers) {
  const w = new BitWriter();
  w.writeU16LE(charId);
  writeRect(w, bounds);

  let fb = 1;
  const lb = 0;

  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    fb = Math.max(1, Math.ceil(Math.log2(layer.fills.length + 1)));
    if (li === 0) {
      writeFillStyles(w, layer.fills);
      writeLineStyles(w);
      w.writeUB(fb, 4);
      w.writeUB(lb, 4);
    } else {
      // StateNewStyles only (flags = 0b10000)
      w.writeUB(0, 1);
      w.writeUB(0b10000, 5);
      w.align();
      writeFillStyles(w, layer.fills);
      writeLineStyles(w);
      w.writeUB(fb, 4);
      w.writeUB(lb, 4);
    }

    for (const poly of layer.polys) {
      const pts = poly.pts;
      // StyleChangeRecord: StateFillStyle1=1, StateFillStyle0=1, StateMoveTo=1 -> 0b00111
      w.writeUB(0, 1);
      w.writeUB(0b00111, 5);
      const mb = bitsNeededSigned([pts[0][0], pts[0][1]]);
      w.writeUB(mb, 5);
      if (mb > 0) {
        w.writeSB(pts[0][0], mb);
        w.writeSB(pts[0][1], mb);
      }
      w.writeUB(0, fb); // fillStyle0 = 0
      w.writeUB(poly.fillIdx, fb); // fillStyle1 = fillIdx (right side of clockwise edge)

      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        emitStraightEdge(w, a[0], a[1], b[0], b[1]);
      }
    }
  }

  // EndShapeRecord (6 zero bits)
  w.writeUB(0, 6);
  return { type: tagType, data: w.toBuffer() };
}

function encodeTag(type, data) {
  const len = data.length;
  if (len < 0x3f) {
    const hdr = Buffer.alloc(2);
    hdr.writeUInt16LE((type << 6) | len, 0);
    return Buffer.concat([hdr, data]);
  }
  const hdr = Buffer.alloc(6);
  hdr.writeUInt16LE((type << 6) | 0x3f, 0);
  hdr.writeUInt32LE(len, 2);
  return Buffer.concat([hdr, data]);
}

function parseSwf(buf) {
  const sig = buf.subarray(0, 3).toString('ascii');
  const version = buf[3];
  const raw = sig === 'CWS'
    ? Buffer.concat([Buffer.from('FWS'), buf.subarray(3, 8), zlib.inflateSync(buf.subarray(8))])
    : buf;
  if (raw.subarray(0, 3).toString('ascii') !== 'FWS') {
    throw new Error(`Unsupported SWF signature: ${sig}`);
  }
  const nbits = raw[8] >> 3;
  const headerEnd = 8 + Math.ceil((5 + nbits * 4) / 8) + 4;
  const headerRest = raw.subarray(8, headerEnd);
  const tags = [];
  let off = headerEnd;
  while (off + 2 <= raw.length) {
    const hdr = raw.readUInt16LE(off);
    off += 2;
    const type = hdr >> 6;
    let len = hdr & 0x3f;
    if (len === 0x3f) {
      len = raw.readUInt32LE(off);
      off += 4;
    }
    const data = raw.subarray(off, off + len);
    off += len;
    tags.push({ type, data });
    if (type === 0) break;
  }
  return { version, headerRest, tags };
}

function sliceLossless2Tag(data, sliceIds) {
  const charId = data.readUInt16LE(0);
  const fmt = data[2];
  const width = data.readUInt16LE(3);
  const height = data.readUInt16LE(5);
  if (fmt !== 5 || width !== 4985 || height !== 560) {
    throw new Error(`Unexpected Lossless2 charId=${charId}: fmt=${fmt}, ${width}x${height}`);
  }
  const argb = zlib.inflateSync(data.subarray(7));
  const expectedBytes = width * height * 4;
  if (argb.length !== expectedBytes) {
    throw new Error(`Unexpected inflated size for charId=${charId}: ${argb.length} != ${expectedBytes}`);
  }
  const outTags = [];
  for (let i = 0; i < SLICE_RANGES.length; i++) {
    const { x0, x1 } = SLICE_RANGES[i];
    const sw = x1 - x0;
    const sliceBuf = Buffer.allocUnsafe(sw * height * 4);
    for (let y = 0; y < height; y++) {
      const srcStart = (y * width + x0) * 4;
      argb.copy(sliceBuf, y * sw * 4, srcStart, srcStart + sw * 4);
    }
    const z = zlib.deflateSync(sliceBuf, { level: 9 });
    const tagData = Buffer.alloc(7 + z.length);
    tagData.writeUInt16LE(sliceIds[i], 0);
    tagData[2] = 5;
    tagData.writeUInt16LE(sw, 3);
    tagData.writeUInt16LE(height, 5);
    z.copy(tagData, 7);
    outTags.push({ type: 36, data: tagData });
  }
  return outTags;
}

function buildRebuiltShapes() {
  const shapes = new Map();

  // Shape 18 (tag 2): bid 17 -> 17 / 103 / 104
  shapes.set(18, buildShapeTag(18, 2, { xmin: 6720, ymin: 837, xmax: 106420, ymax: 12037 }, [
    {
      fills: [
        { bid: 17, sx: 20, sy: 20, tx: 6720, ty: 837 },
        { bid: 103, sx: 20, sy: 20, tx: 47680, ty: 837 },
        { bid: 104, sx: 20, sy: 20, tx: 88640, ty: 837 },
      ],
      polys: [
        { fillIdx: 1, pts: rectPoly(6720, 837, 47680, 12037) },
        { fillIdx: 2, pts: rectPoly(47680, 837, 88640, 12037) },
        { fillIdx: 3, pts: rectPoly(88640, 837, 106420, 12037) },
      ],
    },
  ]));

  // Shape 27 (tag 2): bid 6 horizontally flipped (sx = -20) -> 6 / 101 / 102
  shapes.set(27, buildShapeTag(27, 2, { xmin: 6720, ymin: 837, xmax: 106420, ymax: 12037 }, [
    {
      fills: [
        { bid: 6, sx: -20, sy: 20, tx: 106420, ty: 837 },
        { bid: 101, sx: -20, sy: 20, tx: 65460, ty: 837 },
        { bid: 102, sx: -20, sy: 20, tx: 24500, ty: 837 },
      ],
      polys: [
        { fillIdx: 1, pts: rectPoly(65460, 837, 106420, 12037) },
        { fillIdx: 2, pts: rectPoly(24500, 837, 65460, 12037) },
        { fillIdx: 3, pts: rectPoly(6720, 837, 24500, 12037) },
      ],
    },
  ]));

  const base6Layer0 = {
    fills: [
      { bid: 6, sx: 20, sy: 20, tx: 6720, ty: 837 },
      { bid: 101, sx: 20, sy: 20, tx: 47680, ty: 837 },
      { bid: 102, sx: 20, sy: 20, tx: 88640, ty: 837 },
    ],
    polys: [
      { fillIdx: 1, pts: rectPoly(6720, 837, 47680, 12037) },
      { fillIdx: 2, pts: rectPoly(47680, 837, 88640, 12037) },
      { fillIdx: 3, pts: rectPoly(88640, 837, 106420, 12037) },
    ],
  };

  // Shape 23 (tag 22): base 6 slices + 3 small decals (bid 5, 4, 4)
  shapes.set(23, buildShapeTag(23, 22, { xmin: 6720, ymin: 837, xmax: 106420, ymax: 12037 }, [
    base6Layer0,
    { fills: [{ bid: 5, sx: 20, sy: 20, tx: 17605, ty: 7311 }], polys: [{ fillIdx: 1, pts: rectPoly(17605, 7311, 22925, 8871) }] },
    { fills: [{ bid: 4, sx: -20, sy: 20, tx: 28344, ty: 7511 }], polys: [{ fillIdx: 1, pts: rectPoly(24824, 7511, 28344, 8851) }] },
    { fills: [{ bid: 4, sx: -20, sy: 20, tx: 52132, ty: 7511 }], polys: [{ fillIdx: 1, pts: rectPoly(48612, 7511, 52132, 8851) }] },
  ]));

  // Shape 35 (tag 22): base 6 slices + 2 small decals (bid 5, 4)
  shapes.set(35, buildShapeTag(35, 22, { xmin: 6720, ymin: 837, xmax: 106420, ymax: 12037 }, [
    base6Layer0,
    { fills: [{ bid: 5, sx: 20, sy: 20, tx: 49452, ty: 7311 }], polys: [{ fillIdx: 1, pts: rectPoly(49452, 7311, 54772, 8871) }] },
    { fills: [{ bid: 4, sx: 20, sy: 20, tx: 19944, ty: 7511 }], polys: [{ fillIdx: 1, pts: rectPoly(19944, 7511, 23464, 8851) }] },
  ]));

  // Shape 7 (tag 32): morning_long (11 layers)
  shapes.set(7, buildShapeTag(7, 32, { xmin: 6720, ymin: 840, xmax: 165442, ymax: 12040 }, [
    // Layer 0: u in [4647.6 .. 4985] -> slice 2 (bid 102, tx = 65742 + 4096*20 = 147662)
    {
      fills: [{ bid: 102, sx: 20, sy: 20, tx: 147662, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[158694, 840], [165442, 840], [165442, 12040], [158695, 12040]] }],
    },
    // Layer 1: u in [2023 .. 4647.65] -> split across slice 0/1/2 at x=77192 and x=118152
    {
      fills: [
        { bid: 6, sx: 20, sy: 20, tx: 36232, ty: 840 },
        { bid: 101, sx: 20, sy: 20, tx: 77192, ty: 840 },
        { bid: 102, sx: 20, sy: 20, tx: 118152, ty: 840 },
      ],
      polys: [
        { fillIdx: 1, pts: rectPoly(76692, 840, 77192, 12040) },
        { fillIdx: 2, pts: rectPoly(77192, 840, 118152, 12040) },
        { fillIdx: 3, pts: rectPoly(118152, 840, 129185, 12040) },
      ],
    },
    // Layer 2: u in [446.6 .. 2023.05] -> slice 0 (bid 6)
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 21477, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[30409, 840], [61937, 840], [61938, 12040], [30410, 12040]] }],
    },
    // Layer 3: u in [0 .. 446.65] -> slice 0 (bid 6)
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 6720, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[6720, 840], [15652, 840], [15653, 12040], [6720, 12040]] }],
    },
    // Layers 4..7: u in [448.55 .. 1186.4] -> slice 0 (bid 6), preserving right transparent notch geometry
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 6682, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[15653, 840], [30408, 840], [30409, 5916], [30214, 5916], [30214, 7436], [30409, 7436], [30410, 12040], [15655, 12040]] }],
    },
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 52965, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[61936, 840], [76691, 840], [76692, 5916], [76497, 5916], [76497, 7436], [76692, 7436], [76693, 12040], [61938, 12040]] }],
    },
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 120212, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[129183, 840], [143938, 840], [143939, 5916], [143744, 5916], [143744, 7436], [143939, 7436], [143940, 12040], [129185, 12040]] }],
    },
    {
      fills: [{ bid: 6, sx: 20, sy: 20, tx: 134967, ty: 840 }],
      polys: [{ fillIdx: 1, pts: [[143938, 840], [158693, 840], [158694, 5916], [158499, 5916], [158499, 7436], [158694, 7436], [158695, 12040], [143940, 12040]] }],
    },
    // Layers 8..10: small decals (bid 5, 4, 4)
    { fills: [{ bid: 5, sx: 20, sy: 20, tx: 17605, ty: 7311 }], polys: [{ fillIdx: 1, pts: rectPoly(17605, 7311, 22925, 8871) }] },
    { fills: [{ bid: 4, sx: -20, sy: 20, tx: 28344, ty: 7511 }], polys: [{ fillIdx: 1, pts: rectPoly(24824, 7511, 28344, 8851) }] },
    { fills: [{ bid: 4, sx: -20, sy: 20, tx: 52132, ty: 7511 }], polys: [{ fillIdx: 1, pts: rectPoly(48612, 7511, 52132, 8851) }] },
  ]));

  return shapes;
}

function sha256Upper(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function updateManifest(newHash) {
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const targetRel = 'swf\\scene\\scene_mothership.swf';
  const entry = `${newHash} *${targetRel}`;
  const lines = raw.split(/\r?\n/);
  let replaced = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].replace(/\//g, '\\').includes(targetRel)) {
      lines[i] = entry;
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(entry, '');
  }
  fs.writeFileSync(MANIFEST_PATH, lines.join(eol), 'utf8');
}

function main() {
  const origBuf = fs.readFileSync(SWF_PATH);
  const oldHash = sha256Upper(origBuf);
  const parsed = parseSwf(origBuf);

  const b6 = parsed.tags.find(t => t.type === 36 && t.data.readUInt16LE(0) === 6);
  const b17 = parsed.tags.find(t => t.type === 36 && t.data.readUInt16LE(0) === 17);
  if (!b6 || !b17) throw new Error('Missing charId 6 or 17 in scene_mothership.swf');
  if (b6.data.readUInt16LE(3) <= 2048 && b17.data.readUInt16LE(3) <= 2048) {
    console.log('[slice-mothership] 已完成切片，无需重复处理。当前 SHA256:', oldHash);
    return;
  }

  if (!fs.existsSync(BACKUP_PATH)) {
    fs.mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
    fs.writeFileSync(BACKUP_PATH, origBuf);
    console.log('[slice-mothership] 已备份原文件到:', BACKUP_PATH);
  }

  const rebuiltShapes = buildRebuiltShapes();
  const newTags = [];
  for (const tag of parsed.tags) {
    if (tag.type === 36) {
      const id = tag.data.readUInt16LE(0);
      if (id === 6) {
        newTags.push(...sliceLossless2Tag(tag.data, [6, 101, 102]));
        continue;
      }
      if (id === 17) {
        newTags.push(...sliceLossless2Tag(tag.data, [17, 103, 104]));
        continue;
      }
    }
    if ([2, 22, 32].includes(tag.type)) {
      const id = tag.data.readUInt16LE(0);
      if (rebuiltShapes.has(id)) {
        newTags.push(rebuiltShapes.get(id));
        continue;
      }
    }
    newTags.push(tag);
  }

  const body = Buffer.concat([parsed.headerRest, ...newTags.map(t => encodeTag(t.type, t.data))]);
  const uncompressedLen = 8 + body.length;
  const compressed = zlib.deflateSync(body, { level: 9 });
  const outHeader = Buffer.alloc(8);
  outHeader.write('CWS', 0, 'ascii');
  outHeader[3] = parsed.version;
  outHeader.writeUInt32LE(uncompressedLen, 4);
  const outBuf = Buffer.concat([outHeader, compressed]);

  // Built-in verification: re-parse output and verify all Lossless2 bitmaps <= 2048
  const verify = parseSwf(outBuf);
  const dims = new Map();
  for (const t of verify.tags) {
    if (t.type === 36 || t.type === 20) {
      const id = t.data.readUInt16LE(0);
      const w = t.data.readUInt16LE(3);
      const h = t.data.readUInt16LE(5);
      dims.set(id, `${w}x${h}`);
      if (w > 2048 || h > 2048) {
        throw new Error(`Verification failed: charId=${id} is ${w}x${h} (>2048)`);
      }
    }
  }
  const expected = { 6: '2048x560', 101: '2048x560', 102: '889x560', 17: '2048x560', 103: '2048x560', 104: '889x560' };
  for (const [id, want] of Object.entries(expected)) {
    if (dims.get(Number(id)) !== want) {
      throw new Error(`Verification failed: charId=${id} expected ${want}, got ${dims.get(Number(id))}`);
    }
  }

  fs.writeFileSync(SWF_PATH, outBuf);
  const sceneSubPath = path.join(REPO_ROOT, 'swf', 'scene', 'scene_mothership.swf');
  fs.mkdirSync(path.dirname(sceneSubPath), { recursive: true });
  fs.writeFileSync(sceneSubPath, outBuf);
  const newHash = sha256Upper(outBuf);
  updateManifest(newHash);

  console.log('[slice-mothership] 无损三切片完成并自检通过！');
  console.log(`  文件大小: ${origBuf.length} -> ${outBuf.length} bytes`);
  console.log(`  原 SHA256: ${oldHash}`);
  console.log(`  新 SHA256: ${newHash}`);
  console.log('  切片位图:', Object.fromEntries(dims));
}

main();
