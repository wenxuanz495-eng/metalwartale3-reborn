// 自动打包生成：M2/M3 官方存档、修改器、M4 稳定性护栏与 M5 高刷补帧控制运行时
(() => {
'use strict';
// ---- save-codec.mjs ----
// M2 存档编解码与校验模块（零外部依赖，兼容 file:// 与 Node 24）
// 100% 对齐游戏 LocalSave.as 与原版 server/amf.go 的 deflate-raw + AMF3/AMF0 格式。

const MAX_SAVE_BYTES = 16 * 1024 * 1024;
const MAX_INFLATED_BYTES = 32 * 1024 * 1024;
const MAX_COLLECTION_LEN = 1 << 20;
const MAX_DEPTH = 512;

const CODEC_TEXT_DECODER = new TextDecoder('utf-8', { fatal: false });
const CODEC_TEXT_ENCODER = new TextEncoder();

// 纯 JS SHA-256 常量表（file:// 非安全上下文中 crypto.subtle 不可用，必须自备）
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

function sha256Hex(input) {
  const src = toUint8Array(input) || new Uint8Array(0);
  const len = src.byteLength;
  const bitLenHi = Math.floor(len / 0x20000000);
  const bitLenLo = (len << 3) >>> 0;
  const padLen = ((len + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(src, 0);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(v => v.toString(16).padStart(8, '0'))
    .join('');
}

function bytesToBase64(input) {
  const bytes = toUint8Array(input);
  if (!bytes || bytes.byteLength === 0) return '';
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  const CHUNK = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let bin = '';
    for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j]);
    parts.push(bin);
  }
  return btoa(parts.join(''));
}

function base64ToBytes(b64) {
  if (!b64 || typeof b64 !== 'string') return new Uint8Array(0);
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function runStreamTransform(bytes, streamInstance, maxOutputBytes) {
  const writer = streamInstance.writable.getWriter();
  const reader = streamInstance.readable.getReader();
  const writeTask = (async () => {
    try {
      await writer.write(bytes);
      await writer.close();
    } catch {
      // 忽略写入端因解压失败触发的中止错误，由读端抛出
    }
  })();

  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > maxOutputBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('解压结果超出 32 MB 上限');
        }
        chunks.push(value);
      }
    }
  } finally {
    await writeTask.catch(() => {});
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function tryDecompress(bytes, format) {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const ds = new DecompressionStream(format);
    const out = await runStreamTransform(bytes, ds, MAX_INFLATED_BYTES);
    return out.byteLength > 0 ? out : null;
  } catch {
    return null;
  }
}

class AmfCodecReader {
  constructor(bytes) {
    this.data = bytes;
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = 0;
    this.objects = [];
    this.traits = [];
    this.strings = [];
  }

  remaining() {
    return this.data.byteLength - this.pos;
  }

  take(n) {
    if (n < 0 || this.pos + n > this.data.byteLength) {
      throw new Error('数据提前结束');
    }
    const slice = this.data.subarray(this.pos, this.pos + n);
    this.pos += n;
    return slice;
  }

  u8() {
    if (this.pos + 1 > this.data.byteLength) throw new Error('数据提前结束');
    return this.data[this.pos++];
  }

  u16() {
    if (this.pos + 2 > this.data.byteLength) throw new Error('数据提前结束');
    const v = this.dv.getUint16(this.pos, false);
    this.pos += 2;
    return v;
  }

  u32() {
    if (this.pos + 4 > this.data.byteLength) throw new Error('数据提前结束');
    const v = this.dv.getUint32(this.pos, false);
    this.pos += 4;
    return v;
  }

  i32() {
    if (this.pos + 4 > this.data.byteLength) throw new Error('数据提前结束');
    const v = this.dv.getInt32(this.pos, false);
    this.pos += 4;
    return v;
  }

  double() {
    if (this.pos + 8 > this.data.byteLength) throw new Error('数据提前结束');
    const v = this.dv.getFloat64(this.pos, false);
    this.pos += 8;
    return v;
  }

  utf0() {
    const n = this.u16();
    return CODEC_TEXT_DECODER.decode(this.take(n));
  }

  readAMF0(depth = 0) {
    if (depth > MAX_DEPTH) throw new Error('嵌套层级过深');
    const t = this.u8();
    switch (t) {
      case 0x00: return this.double();
      case 0x01: return this.u8() !== 0;
      case 0x02: return this.utf0();
      case 0x03: return this.readAMF0Object(depth + 1);
      case 0x05:
      case 0x06:
      case 0x09: return null;
      case 0x07: {
        const idx = this.u16();
        return idx < this.objects.length ? this.objects[idx] : { $ref: idx };
      }
      case 0x08:
        this.u32();
        return this.readAMF0Object(depth + 1);
      case 0x0a: {
        const n = this.u32();
        if (n > MAX_COLLECTION_LEN || n > this.remaining()) throw new Error('非法 AMF0 数组长度');
        const arr = [];
        const objIdx = this.objects.length;
        this.objects.push(arr);
        for (let i = 0; i < n; i++) arr.push(this.readAMF0(depth + 1));
        this.objects[objIdx] = arr;
        return arr;
      }
      case 0x0b: {
        const ms = this.double();
        this.u16();
        return { $date: ms };
      }
      case 0x0c:
      case 0x0f: {
        const n = this.u32();
        return CODEC_TEXT_DECODER.decode(this.take(n));
      }
      case 0x10: {
        const className = this.utf0();
        const obj = this.readAMF0Object(depth + 1);
        obj.$type = className;
        return obj;
      }
      case 0x11:
        return this.readAMF3(depth + 1);
      default:
        throw new Error(`不支持的 AMF0 类型 0x${t.toString(16)}`);
    }
  }

  readAMF0Object(depth) {
    const obj = {};
    this.objects.push(obj);
    while (true) {
      const key = this.utf0();
      if (key === '') {
        const end = this.u8();
        if (end !== 0x09) this.pos--;
        return obj;
      }
      obj[key] = this.readAMF0(depth + 1);
    }
  }

  readU29() {
    let b = this.u8();
    if (b < 0x80) return b;
    let v = (b & 0x7f) << 7;
    b = this.u8();
    if (b < 0x80) return v | b;
    v = (v | (b & 0x7f)) << 7;
    b = this.u8();
    if (b < 0x80) return v | b;
    v = (v | (b & 0x7f)) << 8;
    b = this.u8();
    return v | b;
  }

  readAMF3String() {
    const ref = this.readU29();
    if ((ref & 1) === 0) {
      const idx = ref >>> 1;
      return idx < this.strings.length ? this.strings[idx] : '';
    }
    const n = ref >>> 1;
    if (n === 0) return '';
    const s = CODEC_TEXT_DECODER.decode(this.take(n));
    this.strings.push(s);
    return s;
  }

  readAMF3ObjectRef(ref) {
    const idx = ref >>> 1;
    if (idx < 0 || idx >= this.objects.length) {
      throw new Error(`非法 AMF3 对象引用 ${idx}`);
    }
    return this.objects[idx];
  }

  readAMF3(depth = 0) {
    if (depth > MAX_DEPTH) throw new Error('嵌套层级过深');
    const t = this.u8();
    switch (t) {
      case 0x00:
      case 0x01: return null;
      case 0x02: return false;
      case 0x03: return true;
      case 0x04: {
        let v = this.readU29();
        if (v & 0x10000000) v -= 0x20000000;
        return v;
      }
      case 0x05: return this.double();
      case 0x06:
      case 0x07:
      case 0x0b: return this.readAMF3String();
      case 0x08: {
        const ref = this.readU29();
        if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);
        const obj = { $date: this.double() };
        this.objects.push(obj);
        return obj;
      }
      case 0x09: return this.readAMF3Array(depth);
      case 0x0a: return this.readAMF3Object(depth);
      case 0x0c: {
        const ref = this.readU29();
        if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);
        const out = new Uint8Array(this.take(ref >>> 1));
        this.objects.push(out);
        return out;
      }
      case 0x0d:
      case 0x0e:
      case 0x0f:
      case 0x10:
        return this.readAMF3Vector(t, depth);
      case 0x11:
        return this.readAMF3Dictionary(depth);
      default:
        throw new Error(`不支持的 AMF3 类型 0x${t.toString(16)}`);
    }
  }

  readAMF3Array(depth) {
    const ref = this.readU29();
    if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);
    const denseLen = ref >>> 1;
    if (denseLen > MAX_COLLECTION_LEN) throw new Error('非法 AMF3 数组长度');

    // 关键：必须先占位登记到 objects 表，确保后续对象引用下标与 Flash Player 完全一致
    const objIdx = this.objects.length;
    const assoc = {};
    this.objects.push(assoc);

    let hasAssoc = false;
    while (true) {
      const key = this.readAMF3String();
      if (key === '') break;
      hasAssoc = true;
      assoc[key] = this.readAMF3(depth + 1);
    }

    if (denseLen > this.remaining()) throw new Error('AMF3 稠密数组越界');
    const arr = [];
    for (let i = 0; i < denseLen; i++) arr.push(this.readAMF3(depth + 1));

    if (!hasAssoc) {
      this.objects[objIdx] = arr;
      return arr;
    }
    assoc.$dense = arr;
    this.objects[objIdx] = assoc;
    return assoc;
  }

  readAMF3Object(depth) {
    const ref = this.readU29();
    if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);

    let traits;
    if ((ref & 3) === 1) {
      const idx = ref >>> 2;
      if (idx >= this.traits.length) throw new Error('非法 AMF3 traits 引用');
      traits = this.traits[idx];
    } else {
      const externalizable = (ref & 4) !== 0;
      const dynamic = (ref & 8) !== 0;
      const count = ref >>> 4;
      const className = this.readAMF3String();
      const keys = [];
      for (let i = 0; i < count; i++) keys.push(this.readAMF3String());
      traits = { externalizable, dynamic, className, keys };
      this.traits.push(traits);
    }

    if (traits.externalizable) {
      throw new Error('不支持外部序列化 AMF3 对象');
    }

    const obj = {};
    if (traits.className) obj.$type = traits.className;
    this.objects.push(obj);

    for (const key of traits.keys) {
      obj[key] = this.readAMF3(depth + 1);
    }
    if (traits.dynamic) {
      while (true) {
        const key = this.readAMF3String();
        if (key === '') break;
        obj[key] = this.readAMF3(depth + 1);
      }
    }
    return obj;
  }

  readAMF3Vector(typeMarker, depth) {
    const ref = this.readU29();
    if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);
    const len = ref >>> 1;
    if (len > MAX_COLLECTION_LEN) throw new Error('非法 AMF3 Vector 长度');
    this.u8(); // fixed flag
    if (typeMarker === 0x10) this.readAMF3String(); // object type name
    const arr = [];
    this.objects.push(arr);
    for (let i = 0; i < len; i++) {
      if (typeMarker === 0x0d) arr.push(this.i32());
      else if (typeMarker === 0x0e) arr.push(this.u32());
      else if (typeMarker === 0x0f) arr.push(this.double());
      else arr.push(this.readAMF3(depth + 1));
    }
    return arr;
  }

  readAMF3Dictionary(depth) {
    const ref = this.readU29();
    if ((ref & 1) === 0) return this.readAMF3ObjectRef(ref);
    const len = ref >>> 1;
    if (len > MAX_COLLECTION_LEN) throw new Error('非法 AMF3 Dictionary 长度');
    this.u8(); // weakKeys
    const obj = {};
    this.objects.push(obj);
    for (let i = 0; i < len; i++) {
      const k = this.readAMF3(depth + 1);
      const v = this.readAMF3(depth + 1);
      obj[String(k)] = v;
    }
    return obj;
  }
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array);
}

function isGeneratedBlankData(data) {
  if (!isPlainObject(data)) return true;
  const level = Number(data.level) || 0;
  if (level > 1) return false;

  const hasListItems = container => {
    if (!container || typeof container !== 'object') return false;
    if (Array.isArray(container.arr)) return container.arr.length > 0;
    if (container.arr && Array.isArray(container.arr.$dense)) return container.arr.$dense.length > 0;
    return true;
  };

  const noArms = !data.armsItems || !hasListItems(data.armsItems);
  const noSubs = !data.subItems || !hasListItems(data.subItems);
  const noCars = !data.carItems || !hasListItems(data.carItems);
  return noArms && noSubs && noCars;
}

const LEGACY_SAVE_KEYS = [
  'playerName', 'level', 'armsItems', 'subItems', 'carItems',
  'money', 'stage', 'skill', 'map', 'nowSaveIndex',
];

function getSlotFromLocalSlots(localSlots, index) {
  if (!localSlots || typeof localSlots !== 'object') return null;
  if (Array.isArray(localSlots)) return localSlots[index] ?? null;
  const key = String(index);
  if (Object.prototype.hasOwnProperty.call(localSlots, key) && localSlots[key] != null) {
    return localSlots[key];
  }
  if (Array.isArray(localSlots.$dense) && localSlots.$dense[index] != null) {
    return localSlots.$dense[index];
  }
  return null;
}

function isValidV2Container(root) {
  if (!isPlainObject(root)) return false;
  const ls = root.localSlots;
  if (Array.isArray(ls)) return true;
  if (isPlainObject(ls)) {
    if (Array.isArray(ls.$dense)) return true;
    for (let i = 0; i < 8; i++) {
      if (Object.prototype.hasOwnProperty.call(ls, String(i))) return true;
    }
    if (typeof root.localSaveVersion === 'number') return true;
  }
  return false;
}

function isValidLegacyRoot(root) {
  if (!isPlainObject(root)) return false;
  let hits = 0;
  for (const k of LEGACY_SAVE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(root, k)) hits++;
  }
  return hits >= 2;
}

// 与游戏原版 ServerUI.as（getid / getindex）100% 一致的槽位号映射：
// 游戏界面 01 号 <-> localSlots[2]；02 号 <-> localSlots[0]；03 号 <-> localSlots[1]；04~08 号 <-> localSlots[3~7]
const RAW_INDEX_TO_DISPLAY_SLOT = [2, 3, 1, 4, 5, 6, 7, 8];
const DISPLAY_SLOT_TO_RAW_INDEX = [2, 0, 1, 3, 4, 5, 6, 7];

function rawIndexToDisplaySlot(rawIndex) {
  const i = Number(rawIndex);
  if (!Number.isInteger(i) || i < 0 || i > 7) return 8;
  return RAW_INDEX_TO_DISPLAY_SLOT[i];
}

function displaySlotToRawIndex(displaySlot) {
  const n = Number(displaySlot);
  if (!Number.isInteger(n) || n < 1 || n > 8) return 7;
  return DISPLAY_SLOT_TO_RAW_INDEX[n - 1];
}

function extractSlotInfo(index, slotObj, rawData) {
  const data = rawData ?? (isPlainObject(slotObj) ? slotObj.data : null);
  const title = isPlainObject(slotObj) && typeof slotObj.title === 'string' ? slotObj.title : '';
  const datetime = isPlainObject(slotObj) && typeof slotObj.datetime === 'string' ? slotObj.datetime : '';
  let playerName = isPlainObject(data) && typeof data.playerName === 'string' ? data.playerName.trim() : '';
  let level = isPlainObject(data) && Number.isFinite(Number(data.level)) ? Math.floor(Number(data.level)) : 0;

  if (!playerName && title) {
    const sep = title.lastIndexOf('_');
    playerName = sep > 0 ? title.slice(0, sep) : title;
    if (!level && sep > 0) {
      const parsed = Number(title.slice(sep + 1));
      if (Number.isFinite(parsed)) level = Math.floor(parsed);
    }
  }

  return {
    index,
    displaySlot: rawIndexToDisplaySlot(index),
    title: title || `${playerName || '本地存档'}_${level}`,
    datetime,
    playerName: playerName || '未命名角色',
    level,
    displayLevel: level + 1,
    isBlank: isGeneratedBlankData(data),
  };
}

function buildSummaryText(slots) {
  if (!slots.length) return '初始空存档（暂无角色）';
  const desc = slots
    .slice(0, 3)
    .map(s => `${s.playerName} Lv.${s.displayLevel ?? (s.level + 1)}`)
    .join('、');
  const suffix = slots.length > 3 ? ` 等 ${slots.length} 个角色` : '';
  return `${slots.length} 个角色（${desc}${suffix}）`;
}

async function decodeSaveContainer(rawInput) {
  const bytes = toUint8Array(rawInput);
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, error: '存档文件为空（0 字节）' };
  }
  if (bytes.byteLength > MAX_SAVE_BYTES) {
    return { ok: false, error: '存档文件过大（超过 16 MB），不是合法的 game_save.bin' };
  }

  const candidates = [];
  for (const fmt of ['deflate-raw', 'deflate', 'gzip']) {
    const inflated = await tryDecompress(bytes, fmt);
    if (inflated) candidates.push({ encoding: fmt, data: inflated });
  }
  candidates.push({ encoding: 'raw', data: bytes });

  let parsed = null;
  for (const cand of candidates) {
    for (const amfVersion of [3, 0]) {
      try {
        const reader = new AmfCodecReader(cand.data);
        const root = amfVersion === 3 ? reader.readAMF3() : reader.readAMF0();
        if (isPlainObject(root)) {
          parsed = { root, encoding: cand.encoding, amfVersion, inflatedSize: cand.data.byteLength };
          break;
        }
      } catch {
        // 尝试下一种格式
      }
    }
    if (parsed) break;
  }

  if (!parsed) {
    return { ok: false, error: '无法解析存档内容：文件可能已损坏，或不是有效的 game_save.bin' };
  }

  const { root, encoding, amfVersion, inflatedSize } = parsed;
  const v2 = isValidV2Container(root);
  const legacy = !v2 && isValidLegacyRoot(root);

  if (!v2 && !legacy) {
    return { ok: false, error: '该文件不是有效的《超合金战记 III》存档结构' };
  }

  return { ok: true, bytes, root, encoding, amfVersion, inflatedSize, v2, legacy };
}

async function inspectSaveBytes(rawInput) {
  const decoded = await decodeSaveContainer(rawInput);
  if (!decoded.ok) return decoded;

  const { bytes, root, encoding, amfVersion, inflatedSize, v2 } = decoded;
  const slots = [];
  if (v2) {
    for (let displayNo = 1; displayNo <= 8; displayNo++) {
      const rawIdx = displaySlotToRawIndex(displayNo);
      const slot = getSlotFromLocalSlots(root.localSlots, rawIdx);
      if (!slot || !isPlainObject(slot) || slot.data == null) continue;
      const info = extractSlotInfo(rawIdx, slot, slot.data);
      if (!info.isBlank) slots.push(info);
    }
  } else {
    const info = extractSlotInfo(2, { datetime: '旧版本地存档' }, root);
    if (!info.isBlank) slots.push(info);
  }

  return {
    ok: true,
    encoding,
    amfVersion,
    size: bytes.byteLength,
    inflatedSize,
    sha256: sha256Hex(bytes),
    localSaveVersion: v2 ? (Number(root.localSaveVersion) || 2) : 1,
    slots,
    activeRoleCount: slots.length,
    isBlankSave: slots.length === 0,
    summaryText: buildSummaryText(slots),
  };
}

// 完整无损 AMF3 编码器（带字符串表、对象引用表、traits 复用，支持按槽位合并与未来 M3 修改器）
class Amf3CodecWriter {
  constructor() {
    this.chunks = [];
    this.strings = new Map();
    this.objects = new Map();
    this.traits = new Map();
  }

  pushByte(b) {
    this.chunks.push(Uint8Array.of(b & 0xff));
  }

  pushBytes(arr) {
    this.chunks.push(arr);
  }

  writeU29(val) {
    const v = val & 0x1fffffff;
    if (v < 0x80) {
      this.pushByte(v);
    } else if (v < 0x4000) {
      this.pushByte(((v >>> 7) & 0x7f) | 0x80);
      this.pushByte(v & 0x7f);
    } else if (v < 0x200000) {
      this.pushByte(((v >>> 14) & 0x7f) | 0x80);
      this.pushByte(((v >>> 7) & 0x7f) | 0x80);
      this.pushByte(v & 0x7f);
    } else {
      this.pushByte(((v >>> 22) & 0x7f) | 0x80);
      this.pushByte(((v >>> 15) & 0x7f) | 0x80);
      this.pushByte(((v >>> 8) & 0x7f) | 0x80);
      this.pushByte(v & 0xff);
    }
  }

  writeDoubleRaw(val) {
    const buf = new Uint8Array(8);
    new DataView(buf.buffer).setFloat64(0, val, false);
    this.pushBytes(buf);
  }

  writeStringRaw(str) {
    if (!str) {
      this.writeU29(1);
      return;
    }
    const existing = this.strings.get(str);
    if (existing !== undefined) {
      this.writeU29(existing << 1);
      return;
    }
    const encoded = CODEC_TEXT_ENCODER.encode(str);
    this.strings.set(str, this.strings.size);
    this.writeU29((encoded.byteLength << 1) | 1);
    this.pushBytes(encoded);
  }

  writeObjectRefIfSeen(obj) {
    const existing = this.objects.get(obj);
    if (existing !== undefined) {
      this.writeU29(existing << 1);
      return true;
    }
    this.objects.set(obj, this.objects.size);
    return false;
  }

  writeValue(val, depth = 0) {
    if (depth > MAX_DEPTH) {
      throw new Error('编码失败：存档对象嵌套层级过深');
    }
    if (val === null || val === undefined) {
      this.pushByte(0x01);
      return;
    }
    if (typeof val === 'boolean') {
      this.pushByte(val ? 0x03 : 0x02);
      return;
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        this.pushByte(0x05);
        this.writeDoubleRaw(0);
        return;
      }
      if (Number.isInteger(val) && !Object.is(val, -0) && val >= -0x10000000 && val <= 0x0fffffff) {
        this.pushByte(0x04);
        this.writeU29(val);
      } else {
        this.pushByte(0x05);
        this.writeDoubleRaw(val);
      }
      return;
    }
    if (typeof val === 'string') {
      this.pushByte(0x06);
      this.writeStringRaw(val);
      return;
    }
    if (val instanceof Uint8Array) {
      this.pushByte(0x0c);
      if (this.writeObjectRefIfSeen(val)) return;
      this.writeU29((val.byteLength << 1) | 1);
      this.pushBytes(val);
      return;
    }
    if (Array.isArray(val)) {
      this.pushByte(0x09);
      if (this.writeObjectRefIfSeen(val)) return;
      this.writeU29((val.length << 1) | 1);
      this.writeStringRaw('');
      for (let i = 0; i < val.length; i++) {
        this.writeValue(val[i], depth + 1);
      }
      return;
    }
    if (typeof val === 'object') {
      const keys = Object.keys(val);
      if (keys.length === 1 && keys[0] === '$date' && typeof val.$date === 'number') {
        this.pushByte(0x08);
        if (this.writeObjectRefIfSeen(val)) return;
        this.writeU29(1);
        this.writeDoubleRaw(val.$date);
        return;
      }
      if (Array.isArray(val.$dense)) {
        this.pushByte(0x09);
        if (this.writeObjectRefIfSeen(val)) return;
        this.writeU29((val.$dense.length << 1) | 1);
        for (const k of keys) {
          if (!k || k === '$dense') continue;
          this.writeStringRaw(k);
          this.writeValue(val[k], depth + 1);
        }
        this.writeStringRaw('');
        for (let i = 0; i < val.$dense.length; i++) {
          this.writeValue(val.$dense[i], depth + 1);
        }
        return;
      }

      this.pushByte(0x0a);
      if (this.writeObjectRefIfSeen(val)) return;

      const className = typeof val.$type === 'string' ? val.$type : '';
      const traitsKey = `dyn:${className}`;
      const existingTrait = this.traits.get(traitsKey);
      if (existingTrait !== undefined) {
        this.writeU29((existingTrait << 2) | 1);
      } else {
        this.traits.set(traitsKey, this.traits.size);
        this.writeU29(0x0b); // inline, dynamic, 0 sealed traits
        this.writeStringRaw(className);
      }

      for (const k of keys) {
        if (!k || k === '$type') continue;
        this.writeStringRaw(k);
        this.writeValue(val[k], depth + 1);
      }
      this.writeStringRaw('');
      return;
    }
    this.pushByte(0x01);
  }

  toUint8Array() {
    let total = 0;
    for (const c of this.chunks) total += c.byteLength;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }
}

async function encodeSavePayload(root) {
  const writer = new Amf3CodecWriter();
  writer.writeValue(root);
  const rawAmf = writer.toUint8Array();
  const cs = new CompressionStream('deflate-raw');
  return runStreamTransform(rawAmf, cs, MAX_SAVE_BYTES);
}

function deepCloneSaveValue(val, seen = new Map()) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (seen.has(val)) return seen.get(val);
  if (val instanceof Uint8Array) {
    const copy = new Uint8Array(val.byteLength);
    copy.set(val);
    seen.set(val, copy);
    return copy;
  }
  if (Array.isArray(val)) {
    const arr = new Array(val.length);
    seen.set(val, arr);
    for (let i = 0; i < val.length; i++) {
      arr[i] = deepCloneSaveValue(val[i], seen);
    }
    return arr;
  }
  const obj = {};
  seen.set(val, obj);
  for (const [k, v] of Object.entries(val)) {
    obj[k] = deepCloneSaveValue(v, seen);
  }
  return obj;
}

function normalizeToV2Container(decoded) {
  const slots = new Array(8).fill(null);
  if (!decoded || !decoded.ok) {
    return { localSaveVersion: 2, localSlots: slots };
  }
  if (decoded.v2) {
    for (let i = 0; i < 8; i++) {
      const slot = getSlotFromLocalSlots(decoded.root.localSlots, i);
      if (!slot || !isPlainObject(slot) || slot.data == null) continue;
      const info = extractSlotInfo(i, slot, slot.data);
      if (info.isBlank) continue;
      const cloned = deepCloneSaveValue(slot);
      cloned.index = i;
      if (cloned.status == null) cloned.status = 1;
      slots[i] = cloned;
    }
    const container = {};
    for (const [k, v] of Object.entries(decoded.root)) {
      if (k === 'localSlots' || k === 'localSaveVersion') continue;
      container[k] = deepCloneSaveValue(v);
    }
    container.localSaveVersion = 2;
    container.localSlots = slots;
    return container;
  }

  // 旧版 V1 单角色存档：按游戏 LocalSave.as 约定映射到槽位 3（下标 2）
  const info = extractSlotInfo(2, { datetime: '旧版本地存档' }, decoded.root);
  if (!info.isBlank) {
    slots[2] = {
      index: 2,
      title: info.title,
      datetime: info.datetime || '旧版本地存档',
      status: 1,
      data: deepCloneSaveValue(decoded.root),
    };
  }
  return { localSaveVersion: 2, localSlots: slots };
}

/**
 * 按槽位选择合并导入（支持 1~8 号中单选、多选、跨槽位写入，未选中的原有槽位原封不动保留）。
 * @param {{ baseBytes?: Uint8Array|null, incomingBytes: Uint8Array, selections: Array<number|{sourceIndex: number, targetIndex?: number}> }} params
 */
async function mergeSaveSlots({ baseBytes = null, incomingBytes, selections = [] }) {
  if (!Array.isArray(selections) || selections.length === 0) {
    return { ok: false, error: '请至少勾选 1 个要导入的槽位' };
  }

  const normalizedSelections = [];
  const usedTargets = new Set();
  for (const item of selections) {
    const sourceIndex = typeof item === 'number' ? item : Number(item?.sourceIndex);
    const targetIndex =
      typeof item === 'number'
        ? sourceIndex
        : item?.targetIndex === undefined
          ? sourceIndex
          : Number(item.targetIndex);
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex > 7) {
      return { ok: false, error: '来源槽位编号超出 1~8 范围' };
    }
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > 7) {
      return { ok: false, error: '目标槽位编号超出 1~8 范围' };
    }
    if (usedTargets.has(targetIndex)) {
      return { ok: false, error: `目标槽位 ${String(rawIndexToDisplaySlot(targetIndex)).padStart(2, '0')} 被重复选择，请调整写入位置` };
    }
    usedTargets.add(targetIndex);
    normalizedSelections.push({ sourceIndex, targetIndex });
  }

  const incomingDecoded = await decodeSaveContainer(incomingBytes);
  if (!incomingDecoded.ok) {
    return { ok: false, error: incomingDecoded.error };
  }
  const incomingV2 = normalizeToV2Container(incomingDecoded);

  let baseDecoded = null;
  if (baseBytes && baseBytes.byteLength > 0) {
    const parsedBase = await decodeSaveContainer(baseBytes);
    if (!parsedBase.ok) {
      return { ok: false, error: `当前主存档解析失败，已中止合并以保护数据：${parsedBase.error}` };
    }
    baseDecoded = parsedBase;
  }
  const mergedV2 = normalizeToV2Container(baseDecoded);

  const importedSlots = [];
  for (const { sourceIndex, targetIndex } of normalizedSelections) {
    const srcSlot = incomingV2.localSlots[sourceIndex];
    if (!srcSlot || !isPlainObject(srcSlot) || srcSlot.data == null) {
      return { ok: false, error: `导入文件的槽位 ${String(rawIndexToDisplaySlot(sourceIndex)).padStart(2, '0')} 为空，无法导入` };
    }
    const clonedSlot = deepCloneSaveValue(srcSlot);
    clonedSlot.index = targetIndex;
    if (clonedSlot.status == null) clonedSlot.status = 1;
    mergedV2.localSlots[targetIndex] = clonedSlot;
    const info = extractSlotInfo(targetIndex, clonedSlot, clonedSlot.data);
    importedSlots.push({
      sourceIndex,
      targetIndex,
      sourceDisplaySlot: rawIndexToDisplaySlot(sourceIndex),
      targetDisplaySlot: rawIndexToDisplaySlot(targetIndex),
      playerName: info.playerName,
      level: info.level,
      displayLevel: info.displayLevel,
      datetime: info.datetime,
    });
  }

  let mergedBytes;
  try {
    mergedBytes = await encodeSavePayload(mergedV2);
  } catch (err) {
    return { ok: false, error: `合并重编码存档失败：${err?.message || err}` };
  }

  const summary = await inspectSaveBytes(mergedBytes);
  if (!summary.ok) {
    return { ok: false, error: `合并后存档自检未通过，已放弃写入：${summary.error}` };
  }

  return {
    ok: true,
    bytes: mergedBytes,
    summary,
    importedSlots,
  };
}

async function encodeMinimalTestSaveV2(slotList = []) {
  const localSlots = new Array(8).fill(null);
  for (const item of slotList) {
    const idx = Number(item?.index);
    if (!Number.isInteger(idx) || idx < 0 || idx > 7) continue;
    const playerName = String(item.playerName || '测试玩家');
    const level = Math.max(1, Math.floor(Number(item.level) || 2));
    localSlots[idx] = {
      index: idx,
      title: item.title || `${playerName}_${level}`,
      datetime: item.datetime || '2026-12-23 18:00:00',
      status: 1,
      data: {
        playerName,
        level,
        money: Number(item.money) || 1000,
        armsItems: { arr: [{ id: 1 }] },
        subItems: { arr: [] },
        carItems: { arr: [{ id: 1 }] },
        ...(item.extraData || {}),
      },
    };
  }

  return encodeSavePayload({ localSaveVersion: 2, localSlots });
}
// ---- save-manager.mjs ----
// M2 官方存档持久化与多重备份管理器（IndexedDB 主存储 + localStorage 双保险镜像/降级）
// 与端游 game_save.bin 保持 100% 原始字节互通。


const DB_NAME = 'mwt3-swf2es-saves-v1';
const DB_VERSION = 1;
const STORE_CURRENT = 'current';
const STORE_BACKUPS = 'backups';

const LS_PRIMARY_KEY = 'mwt3.swf2es.primary.v1';
const LS_BACKUPS_KEY = 'mwt3.swf2es.backups.v1';
const LS_MIRROR_MAX_BYTES = 3 * 1024 * 1024;

const MAX_BACKUPS_IDB = 30;
const MAX_BACKUPS_LS = 6;
const AUTO_SAVE_THROTTLE_MS = 60 * 1000;

const BACKUP_REASON_LABELS = {
  'auto-save': '自动存盘前备份',
  'manual': '手动备份',
  'in-game': '游戏内备份',
  'pre-import': '导入前自动保护',
  'pre-modifier': '修改前自动保护',
  'pre-restore': '回滚前自动保护',
  'pre-clear': '清空前自动保护',
};

function copyBytes(input) {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  if (input instanceof ArrayBuffer) return new Uint8Array(input.slice(0));
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
  return null;
}

function formatStampForFilename(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

function makeBackupId(reason) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `bk-${Date.now()}-${reason}-${rand}`;
}

function stripPrimaryMeta(record) {
  if (!record) return null;
  return {
    updatedAt: record.updatedAt,
    source: record.source,
    sha256: record.sha256,
    size: record.size,
    summary: record.summary,
  };
}

function stripBackupMeta(record) {
  if (!record) return null;
  return {
    id: record.id,
    createdAt: record.createdAt,
    reason: record.reason,
    reasonLabel: record.reasonLabel || BACKUP_REASON_LABELS[record.reason] || '历史备份',
    size: record.size,
    sha256: record.sha256,
    summary: record.summary,
  };
}

function triggerFileDownload(blob, filename, rawBytes = null) {
  if (
    typeof window !== 'undefined' &&
    window.MwtAndroid &&
    typeof window.MwtAndroid.saveExportBase64 === 'function' &&
    rawBytes != null
  ) {
    const bytes = rawBytes instanceof Uint8Array
      ? rawBytes
      : new TextEncoder().encode(String(rawBytes));
    try {
      const ok = window.MwtAndroid.saveExportBase64(filename, bytesToBase64(bytes));
      if (ok) return true;
    } catch {
      // Android 桥接异常时回退到浏览器 Blob 下载
    }
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    let settled = false;
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CURRENT)) {
          db.createObjectStore(STORE_CURRENT, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
          db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          reject(req.error || new Error('打开 IndexedDB 失败'));
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB 被其他标签页锁定'));
        }
      };
    } catch (err) {
      reject(err);
    }
  });
}

function idbReq(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 请求失败'));
  });
}

function idbTxDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'));
  });
}

function probeLocalStorage() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const probeKey = '__mwt3_ls_probe__';
    localStorage.setItem(probeKey, '1');
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function createSaveManager(options = {}) {
  const mode = options.mode === 'single' ? 'single' : 'multi';
  const getEmptyTemplateBytes = typeof options.getEmptyTemplateBytes === 'function'
    ? options.getEmptyTemplateBytes
    : async () => null;
  const onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};

  let db = null;
  let hasLs = false;
  let engine = 'memory';
  let initPromise = null;

  let primaryRecord = null;
  let backupsCache = []; // 完整列表按 createdAt 倒序排列（内存缓存，与持久化同步）
  let writeBlockedReason = '';

  function emit(type, detail = {}) {
    try {
      onEvent({ type, ...detail, status: buildStatusSync() });
    } catch (err) {
      console.warn('[MWT Save] 事件回调异常：', err);
    }
  }

  function getStorageInfo() {
    return {
      engine,
      origin: typeof location !== 'undefined' ? location.origin : '',
      protocol: typeof location !== 'undefined' ? location.protocol : '',
      mode,
    };
  }

  function buildStatusSync() {
    return {
      hasPrimary: Boolean(primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0),
      primaryMeta: stripPrimaryMeta(primaryRecord),
      backupCount: backupsCache.length,
      maxBackups: db ? MAX_BACKUPS_IDB : MAX_BACKUPS_LS,
      storage: getStorageInfo(),
      lastSavedAt: primaryRecord?.updatedAt || null,
    };
  }

  function readLsPrimary() {
    if (!hasLs) return null;
    try {
      const raw = localStorage.getItem(LS_PRIMARY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.b64 !== 'string') return null;
      const bytes = base64ToBytes(parsed.b64);
      if (!bytes || bytes.byteLength === 0) return null;
      return {
        key: 'primary',
        bytes,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        source: parsed.source || 'localstorage-mirror',
        sha256: parsed.sha256 || sha256Hex(bytes),
        size: bytes.byteLength,
        summary: parsed.summary || null,
      };
    } catch {
      return null;
    }
  }

  function writeLsPrimary(record) {
    if (!hasLs) return;
    try {
      if (!record) {
        localStorage.removeItem(LS_PRIMARY_KEY);
        return;
      }
      if (record.bytes.byteLength > LS_MIRROR_MAX_BYTES) {
        // 超过 3 MiB 时不写 localStorage 镜像，避免挤爆 5 MiB 配额
        return;
      }
      localStorage.setItem(LS_PRIMARY_KEY, JSON.stringify({
        updatedAt: record.updatedAt,
        source: record.source,
        sha256: record.sha256,
        size: record.size,
        summary: record.summary,
        b64: bytesToBase64(record.bytes),
      }));
    } catch {
      // 镜像写入失败不阻断 IndexedDB 主存储
    }
  }

  function readLsBackups() {
    if (!hasLs) return [];
    try {
      const raw = localStorage.getItem(LS_BACKUPS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const out = [];
      for (const item of arr) {
        if (!item || typeof item.b64 !== 'string') continue;
        const bytes = base64ToBytes(item.b64);
        if (!bytes || bytes.byteLength === 0) continue;
        out.push({
          id: item.id,
          createdAt: item.createdAt,
          reason: item.reason,
          reasonLabel: item.reasonLabel || BACKUP_REASON_LABELS[item.reason] || '历史备份',
          size: bytes.byteLength,
          sha256: item.sha256 || sha256Hex(bytes),
          summary: item.summary || null,
          bytes,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  function writeLsBackups(list) {
    if (!hasLs || db) return;
    try {
      const serialized = list.map(item => ({
        id: item.id,
        createdAt: item.createdAt,
        reason: item.reason,
        reasonLabel: item.reasonLabel,
        size: item.size,
        sha256: item.sha256,
        summary: item.summary,
        b64: bytesToBase64(item.bytes),
      }));
      localStorage.setItem(LS_BACKUPS_KEY, JSON.stringify(serialized));
    } catch {
      // 降级配额满时保留最新条目
    }
  }

  async function savePrimaryToBackend(record) {
    if (db) {
      const tx = db.transaction(STORE_CURRENT, 'readwrite');
      if (record) tx.objectStore(STORE_CURRENT).put(record);
      else tx.objectStore(STORE_CURRENT).delete('primary');
      await idbTxDone(tx);
    }
    writeLsPrimary(record);
  }

  async function putBackupToBackend(record) {
    if (db) {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      tx.objectStore(STORE_BACKUPS).put(record);
      await idbTxDone(tx);
    } else {
      writeLsBackups(backupsCache);
    }
  }

  async function deleteBackupsFromBackend(ids) {
    if (!ids.length) return;
    if (db) {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      const store = tx.objectStore(STORE_BACKUPS);
      for (const id of ids) store.delete(id);
      await idbTxDone(tx);
    } else {
      writeLsBackups(backupsCache);
    }
  }

  function sortBackupsDesc() {
    backupsCache.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function pruneBackups(keepId) {
    const maxCount = db ? MAX_BACKUPS_IDB : MAX_BACKUPS_LS;
    if (backupsCache.length <= maxCount) return;

    const toDelete = [];
    while (backupsCache.length > maxCount) {
      // 优先淘汰最旧的 auto-save；如果没有 auto-save，再淘汰最旧的其他备份（绝不删 keepId）
      let victimIdx = -1;
      for (let i = backupsCache.length - 1; i >= 0; i--) {
        if (backupsCache[i].id === keepId) continue;
        if (backupsCache[i].reason === 'auto-save') {
          victimIdx = i;
          break;
        }
      }
      if (victimIdx === -1) {
        for (let i = backupsCache.length - 1; i >= 0; i--) {
          if (backupsCache[i].id !== keepId) {
            victimIdx = i;
            break;
          }
        }
      }
      if (victimIdx === -1) break;
      const [removed] = backupsCache.splice(victimIdx, 1);
      toDelete.push(removed.id);
    }
    await deleteBackupsFromBackend(toDelete);
  }

  async function createSnapshotFromRecord(sourceRecord, reason, { force = false } = {}) {
    if (!sourceRecord || !sourceRecord.bytes || sourceRecord.bytes.byteLength === 0) return null;
    const nowMs = Date.now();

    if (!force && reason === 'auto-save') {
      const lastAuto = backupsCache.find(b => b.reason === 'auto-save');
      if (lastAuto) {
        if (lastAuto.sha256 === sourceRecord.sha256) return null;
        const delta = nowMs - Date.parse(lastAuto.createdAt || '');
        if (Number.isFinite(delta) && delta < AUTO_SAVE_THROTTLE_MS) return null;
      }
    }

    const backup = {
      id: makeBackupId(reason),
      createdAt: new Date(nowMs).toISOString(),
      reason,
      reasonLabel: BACKUP_REASON_LABELS[reason] || '历史备份',
      size: sourceRecord.bytes.byteLength,
      sha256: sourceRecord.sha256 || sha256Hex(sourceRecord.bytes),
      summary: sourceRecord.summary || null,
      bytes: copyBytes(sourceRecord.bytes),
    };

    backupsCache.unshift(backup);
    sortBackupsDesc();
    await putBackupToBackend(backup);
    await pruneBackups(backup.id);
    return backup;
  }

  async function doInit() {
    hasLs = probeLocalStorage();
    try {
      db = await openIdb();
      engine = hasLs ? 'indexeddb+mirror' : 'indexeddb';
    } catch (err) {
      db = null;
      engine = hasLs ? 'localstorage' : 'memory';
      console.warn('[MWT Save] IndexedDB 不可用，已自动切换存储模式：', engine, err);
    }

    if (db) {
      try {
        const tx = db.transaction([STORE_CURRENT, STORE_BACKUPS], 'readonly');
        const cur = await idbReq(tx.objectStore(STORE_CURRENT).get('primary'));
        const allBackups = await idbReq(tx.objectStore(STORE_BACKUPS).getAll());
        await idbTxDone(tx).catch(() => {});

        if (cur && cur.bytes) {
          const bytes = copyBytes(cur.bytes);
          if (bytes && bytes.byteLength > 0) {
            primaryRecord = { ...cur, bytes };
          }
        }
        backupsCache = (Array.isArray(allBackups) ? allBackups : [])
          .filter(b => b && b.bytes)
          .map(b => ({ ...b, bytes: copyBytes(b.bytes) }));
        sortBackupsDesc();
      } catch (err) {
        console.warn('[MWT Save] 读取 IndexedDB 失败：', err);
      }

      // 若 IndexedDB 尚无主档但 localStorage 镜像里有有效存档，自动补回 IndexedDB
      if (!primaryRecord && hasLs) {
        const mirror = readLsPrimary();
        if (mirror) {
          const checked = await inspectSaveBytes(mirror.bytes);
          if (checked.ok) {
            mirror.summary = checked;
            primaryRecord = mirror;
            await savePrimaryToBackend(primaryRecord).catch(() => {});
          }
        }
      }
    } else if (hasLs) {
      primaryRecord = readLsPrimary();
      backupsCache = readLsBackups();
      sortBackupsDesc();
    }

    // 补齐老记录可能缺失的 summary
    if (primaryRecord && !primaryRecord.summary) {
      const checked = await inspectSaveBytes(primaryRecord.bytes);
      if (checked.ok) primaryRecord.summary = checked;
    }

    if (engine === 'memory') {
      emit('storage-warning', {
        message: '当前浏览器环境限制了本地存储，刷新页面后存档会丢失，请游玩后务必点击「导出 game_save.bin」保存进度。',
      });
    }

    return buildStatusSync();
  }

  function init() {
    if (!initPromise) initPromise = doInit();
    return initPromise;
  }

  async function getStatus() {
    await init();
    return buildStatusSync();
  }

  async function getPrimaryBytes() {
    await init();
    if (!primaryRecord || !primaryRecord.bytes) return null;
    return copyBytes(primaryRecord.bytes);
  }

  async function writePrimaryRecord(bytes, summary, source) {
    const record = {
      key: 'primary',
      bytes: copyBytes(bytes),
      updatedAt: new Date().toISOString(),
      source,
      sha256: summary.sha256,
      size: bytes.byteLength,
      summary,
    };
    await savePrimaryToBackend(record);
    primaryRecord = record;
    return record;
  }

  async function handleApiRequest(rawKey, rawMethod, rawBody) {
    const key = String(rawKey || '').replace(/^\/+/, '');
    const method = String(rawMethod || 'GET').toUpperCase();

    if (key === 'api/game-save') {
      await init();
      if (method === 'GET') {
        if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
          return {
            status: 200,
            type: 'application/octet-stream',
            bytes: copyBytes(primaryRecord.bytes),
          };
        }
        const tpl = copyBytes(await getEmptyTemplateBytes());
        if (!tpl || tpl.byteLength === 0) {
          return { status: 404, type: 'text/plain; charset=utf-8', text: '' };
        }
        return { status: 200, type: 'application/octet-stream', bytes: tpl };
      }

      if (method === 'POST') {
        if (writeBlockedReason) {
          emit('rejected', { error: writeBlockedReason });
          return {
            status: 423,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: writeBlockedReason }),
          };
        }
        const bytes = copyBytes(rawBody);
        if (!bytes || bytes.byteLength === 0) {
          emit('rejected', { error: '游戏提交了空存档数据，已拦截保护原有进度' });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: 'empty save payload' }),
          };
        }
        if (bytes.byteLength > MAX_SAVE_BYTES) {
          emit('rejected', { error: '存档体积超出上限，已拦截' });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: 'save payload too large' }),
          };
        }

        const summary = await inspectSaveBytes(bytes);
        if (!summary.ok) {
          emit('rejected', { error: `游戏写入的存档数据校验未通过：${summary.error}` });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: summary.error }),
          };
        }

        // 防角色意外减少护栏（对齐原版 Go 服务端 store.go）
        const currentRoles = primaryRecord?.summary?.activeRoleCount || 0;
        if (currentRoles > 0 && summary.activeRoleCount < currentRoles) {
          const msg = `检测到角色数量异常减少（${currentRoles} → ${summary.activeRoleCount}），已拒绝覆盖以保护现有存档`;
          emit('rejected', { error: msg });
          return {
            status: 400,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: false, error: msg }),
          };
        }

        if (primaryRecord && primaryRecord.sha256 === summary.sha256) {
          return {
            status: 200,
            type: 'application/json; charset=utf-8',
            text: JSON.stringify({ ok: true, unchanged: true, size: bytes.byteLength, sha256: summary.sha256 }),
          };
        }

        if (primaryRecord && !primaryRecord.summary?.isBlankSave) {
          await createSnapshotFromRecord(primaryRecord, 'auto-save', { force: false });
        }

        await writePrimaryRecord(bytes, summary, 'game-save');
        emit('saved', { summary, size: bytes.byteLength, sha256: summary.sha256 });
        return {
          status: 200,
          type: 'application/json; charset=utf-8',
          text: JSON.stringify({
            ok: true,
            size: bytes.byteLength,
            sha256: summary.sha256,
            activeRoleCount: summary.activeRoleCount,
          }),
        };
      }
    }

    if (key === 'api/game-save/backup' && method === 'POST') {
      await init();
      if (!primaryRecord) {
        return {
          status: 404,
          type: 'application/json; charset=utf-8',
          text: JSON.stringify({ ok: false, error: '当前暂无主存档可备份' }),
        };
      }
      const backup = await createSnapshotFromRecord(primaryRecord, 'in-game', { force: true });
      emit('backed-up', { backup: stripBackupMeta(backup) });
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ ok: true, backup: stripBackupMeta(backup) }),
      };
    }

    return null;
  }

  async function inspectFileBytes(rawInput) {
    const bytes = copyBytes(rawInput);
    if (!bytes) return { ok: false, error: '无法读取文件内容' };
    return inspectSaveBytes(bytes);
  }

  async function importBytes(rawInput, filename = 'game_save.bin') {
    await init();
    const bytes = copyBytes(rawInput);
    const summary = await inspectSaveBytes(bytes);
    if (!summary.ok) {
      return { ok: false, error: summary.error };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-import', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(bytes, summary, `import:${filename}`);
    emit('imported', { filename, mode: 'full', summary, backupCreated, size: bytes.byteLength, sha256: summary.sha256 });
    return {
      ok: true,
      mode: 'full',
      filename,
      summary,
      backupCreated,
      size: bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  async function importSelectedSlots(rawInput, selections, filename = 'game_save.bin') {
    await init();
    const bytes = copyBytes(rawInput);
    if (!bytes || bytes.byteLength === 0) {
      return { ok: false, error: '导入文件为空' };
    }

    const merged = await mergeSaveSlots({
      baseBytes: primaryRecord?.bytes || null,
      incomingBytes: bytes,
      selections,
    });
    if (!merged.ok) {
      return { ok: false, error: merged.error };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-import', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(merged.bytes, merged.summary, `import-slots:${filename}`);
    emit('imported', {
      filename,
      mode: 'slots',
      summary: merged.summary,
      importedSlots: merged.importedSlots,
      backupCreated,
      size: merged.bytes.byteLength,
      sha256: merged.summary.sha256,
    });
    return {
      ok: true,
      mode: 'slots',
      filename,
      summary: merged.summary,
      importedSlots: merged.importedSlots,
      backupCreated,
      size: merged.bytes.byteLength,
      sha256: merged.summary.sha256,
    };
  }

  async function exportPrimary() {
    await init();
    if (!primaryRecord || !primaryRecord.bytes || primaryRecord.bytes.byteLength === 0) {
      return { ok: false, error: '当前还没有可导出的游戏存档，请先进入游戏并保存一次进度' };
    }
    const bytes = copyBytes(primaryRecord.bytes);
    const filename = 'game_save.bin';
    triggerFileDownload(new Blob([bytes], { type: 'application/octet-stream' }), filename, bytes);
    return {
      ok: true,
      filename,
      size: bytes.byteLength,
      sha256: primaryRecord.sha256,
      bytes,
    };
  }

  async function createBackup(reason = 'manual') {
    await init();
    if (!primaryRecord || !primaryRecord.bytes || primaryRecord.bytes.byteLength === 0) {
      return { ok: false, error: '当前没有主存档，无法创建备份' };
    }
    const bk = await createSnapshotFromRecord(primaryRecord, reason, { force: true });
    const meta = stripBackupMeta(bk);
    emit('backed-up', { backup: meta });
    return { ok: true, backup: meta };
  }

  async function listBackups() {
    await init();
    return backupsCache.map(stripBackupMeta);
  }

  async function getBackupBytes(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    return found ? copyBytes(found.bytes) : null;
  }

  async function restoreBackup(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    if (!found || !found.bytes) {
      return { ok: false, error: '未找到对应的历史备份' };
    }
    const summary = await inspectSaveBytes(found.bytes);
    if (!summary.ok) {
      return { ok: false, error: `该备份数据已损坏，无法回滚：${summary.error}` };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-restore', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(found.bytes, summary, `restore:${found.id}`);
    emit('restored', { restoredId: found.id, summary, backupCreated });
    return {
      ok: true,
      restoredId: found.id,
      summary,
      backupCreated,
      size: found.bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  async function downloadBackup(id) {
    await init();
    const found = backupsCache.find(b => b.id === id);
    if (!found || !found.bytes) {
      return { ok: false, error: '未找到对应的历史备份' };
    }
    const bytes = copyBytes(found.bytes);
    const stamp = formatStampForFilename(new Date(found.createdAt || Date.now()));
    const filename = `game_save-backup-${stamp}.bin`;
    triggerFileDownload(new Blob([bytes], { type: 'application/octet-stream' }), filename, bytes);
    return {
      ok: true,
      filename,
      size: bytes.byteLength,
      sha256: found.sha256,
      bytes,
    };
  }

  async function deleteBackup(id) {
    await init();
    const idx = backupsCache.findIndex(b => b.id === id);
    if (idx === -1) return { ok: false, error: '未找到对应的历史备份' };
    backupsCache.splice(idx, 1);
    await deleteBackupsFromBackend([id]);
    emit('backup-deleted', { id });
    return { ok: true, id };
  }

  async function exportAllBackupsBundle() {
    await init();
    if (!primaryRecord && backupsCache.length === 0) {
      return { ok: false, error: '当前既没有主存档也没有历史备份，无需打包导出' };
    }
    const bundle = {
      format: 'mwt3-swf2es-vault-v1',
      exportedAt: new Date().toISOString(),
      storage: getStorageInfo(),
      primary: primaryRecord
        ? {
            ...stripPrimaryMeta(primaryRecord),
            b64: bytesToBase64(primaryRecord.bytes),
          }
        : null,
      backups: backupsCache.map(b => ({
        ...stripBackupMeta(b),
        b64: bytesToBase64(b.bytes),
      })),
    };
    const filename = `mwt3-save-vault-${formatStampForFilename()}.json`;
    const jsonText = JSON.stringify(bundle, null, 2);
    triggerFileDownload(new Blob([jsonText], { type: 'application/json; charset=utf-8' }), filename, jsonText);
    return {
      ok: true,
      filename,
      count: backupsCache.length,
      primaryIncluded: Boolean(primaryRecord),
    };
  }

  async function clearPrimary() {
    await init();
    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-clear', { force: true });
      backupCreated = stripBackupMeta(bk);
    }
    await savePrimaryToBackend(null);
    primaryRecord = null;
    emit('cleared', { backupCreated });
    return { ok: true, backupCreated };
  }

  function setWriteBlocked(reason = '') {
    writeBlockedReason = String(reason || '');
  }

  async function saveModifiedBytes(rawInput, { expectedSha256 = null, label = 'modifier' } = {}) {
    await init();
    if (writeBlockedReason) {
      return { ok: false, error: writeBlockedReason };
    }
    const bytes = copyBytes(rawInput);
    if (!bytes || bytes.byteLength === 0) {
      return { ok: false, error: '修改后的存档数据为空，已拒绝写入' };
    }
    if (expectedSha256 && primaryRecord && primaryRecord.sha256 && primaryRecord.sha256 !== expectedSha256) {
      return {
        ok: false,
        error: '检测到存档已被其他操作或标签页更新，请关闭重开修改器后再保存，防止覆盖最新进度。',
      };
    }

    const summary = await inspectSaveBytes(bytes);
    if (!summary.ok) {
      return { ok: false, error: `修改后存档校验未通过，已放弃写入：${summary.error}` };
    }

    let backupCreated = null;
    if (primaryRecord && primaryRecord.bytes && primaryRecord.bytes.byteLength > 0) {
      const bk = await createSnapshotFromRecord(primaryRecord, 'pre-modifier', { force: true });
      backupCreated = stripBackupMeta(bk);
    }

    await writePrimaryRecord(bytes, summary, `modifier:${label}`);
    emit('modified', { label, summary, backupCreated, size: bytes.byteLength, sha256: summary.sha256 });
    return {
      ok: true,
      label,
      summary,
      backupCreated,
      size: bytes.byteLength,
      sha256: summary.sha256,
    };
  }

  return {
    init,
    getStorageInfo,
    getStatus,
    getPrimaryBytes,
    setWriteBlocked,
    handleApiRequest,
    inspectFileBytes,
    importBytes,
    importSelectedSlots,
    saveModifiedBytes,
    exportPrimary,
    createBackup,
    listBackups,
    getBackupBytes,
    restoreBackup,
    downloadBackup,
    deleteBackup,
    exportAllBackupsBundle,
    clearPrimary,
  };
}
// ---- save-ui.mjs ----
// M2 官方存档管理与历史备份保险箱 UI 弹窗
// 全部使用页面内确认条（不调用 window.confirm / window.alert），全中文通俗文案。


const SAVE_UI_STYLE_ID = 'mwt-save-ui-styles';

function formatSlotNo(displayNo) {
  return String(displayNo).padStart(2, '0');
}

function getSlotDisplayNo(slot) {
  return slot?.displaySlot ?? rawIndexToDisplaySlot(slot?.index);
}

function getSlotDisplayLevel(slot) {
  return slot?.displayLevel ?? ((Number(slot?.level) || 0) + 1);
}

function formatBytesHuman(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatTimeShort(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function describeStorageEngine(engine) {
  if (engine === 'indexeddb+mirror') return '本地浏览器保险箱（双保险镜像）';
  if (engine === 'indexeddb') return '本地浏览器保险箱（IndexedDB）';
  if (engine === 'localstorage') return '本地浏览器兼容存储（localStorage）';
  return '临时内存模式（刷新后丢失，请及时导出）';
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectSaveUiStyles() {
  if (document.getElementById(SAVE_UI_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SAVE_UI_STYLE_ID;
  style.textContent = `
    .mwt-save-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(6, 10, 16, 0.78);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-save-backdrop[hidden] { display: none; }
    .mwt-save-dialog {
      width: min(760px, 100%);
      max-height: min(88dvh, 820px);
      display: flex;
      flex-direction: column;
      background: #101924;
      color: #d6e2ec;
      border: 1px solid #30455c;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-save-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-save-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-save-header h2 b { color: #ff9d50; }
    .mwt-save-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-save-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-save-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-save-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: rgba(255, 157, 80, 0.14);
      border: 1px solid #ff9d50;
      color: #ffd7b5;
    }
    .mwt-save-banner[hidden] { display: none; }
    .mwt-save-toast {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      border: 1px solid #35526f;
      background: #162434;
      color: #cde3f7;
    }
    .mwt-save-toast[hidden] { display: none; }
    .mwt-save-toast[data-tone="ok"] {
      background: rgba(34, 153, 84, 0.16);
      border-color: #2ecc71;
      color: #b7f5cf;
    }
    .mwt-save-toast[data-tone="warn"] {
      background: rgba(243, 156, 18, 0.16);
      border-color: #f39c12;
      color: #ffe2ad;
    }
    .mwt-save-toast[data-tone="error"] {
      background: rgba(231, 76, 60, 0.18);
      border-color: #e74c3c;
      color: #ffc5bf;
    }
    .mwt-save-card {
      background: #141f2d;
      border: 1px solid #26384c;
      border-radius: 8px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mwt-save-card-title {
      font-weight: 700;
      color: #fff;
      font-size: 14px;
    }
    .mwt-save-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      background: #203144;
      color: #9dc0dd;
      border: 1px solid #334c66;
    }
    .mwt-save-pill.is-active {
      background: rgba(46, 204, 113, 0.16);
      color: #9bf3bd;
      border-color: #2ecc71;
    }
    .mwt-save-pill.is-protect {
      background: rgba(255, 157, 80, 0.15);
      color: #ffbe88;
      border-color: #c9793a;
    }
    .mwt-save-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      font-size: 12.5px;
      color: #8fa3b4;
    }
    .mwt-save-slots {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-slot {
      padding: 6px 10px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #283a4e;
      font-size: 12.5px;
      color: #d7e4ef;
    }
    .mwt-save-slot strong { color: #ff9d50; }
    .mwt-save-tip {
      font-size: 12px;
      color: #8ea5b9;
      background: #0d1520;
      border-left: 3px solid #446484;
      padding: 8px 10px;
      border-radius: 4px;
    }
    .mwt-save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mwt-save-btn {
      background: #243242;
      color: #fff;
      border: 1px solid #425a74;
      padding: 7px 13px;
      border-radius: 6px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-save-btn:hover:not(:disabled) { border-color: #ff9d50; background: #2c3d50; }
    .mwt-save-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-save-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      color: #fff;
      font-weight: 600;
    }
    .mwt-save-btn.is-primary:hover:not(:disabled) { background: #e88337; }
    .mwt-save-btn.is-danger {
      background: #3b2024;
      border-color: #8c3d44;
      color: #ffb8bd;
    }
    .mwt-save-btn.is-danger:hover:not(:disabled) { border-color: #e74c3c; background: #52282d; }
    .mwt-save-btn.is-sm { padding: 4px 9px; font-size: 12px; }
    .mwt-save-confirm-box {
      padding: 12px;
      border-radius: 7px;
      background: #1a2433;
      border: 1px solid #c9793a;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-save-confirm-box[hidden] { display: none; }
    .mwt-save-backup-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mwt-save-backup-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #243547;
    }
    .mwt-save-backup-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1 1 280px;
    }
    .mwt-save-backup-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .mwt-save-backup-sub {
      font-size: 12px;
      color: #8fa3b4;
      word-break: break-word;
    }
    .mwt-save-empty {
      padding: 18px 12px;
      text-align: center;
      color: #7f95a9;
      font-size: 13px;
      background: #0e1620;
      border: 1px dashed #2b3e52;
      border-radius: 7px;
    }
    .mwt-slot-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-slot-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 600px) {
      .mwt-slot-grid { grid-template-columns: 1fr; }
    }
    .mwt-slot-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 9px 10px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #2b3f54;
      transition: border-color .15s, background .15s;
    }
    .mwt-slot-card.is-selected {
      border-color: #ff9d50;
      background: #172331;
    }
    .mwt-slot-card.is-empty {
      opacity: 0.58;
      border-style: dashed;
      border-color: #243445;
    }
    .mwt-slot-card.is-conflict {
      border-color: #e74c3c;
      background: rgba(231, 76, 60, 0.12);
    }
    .mwt-slot-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-slot-check-label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 13px;
      color: #e3edf5;
      min-width: 0;
    }
    .mwt-slot-check-label input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: #ff9d50;
      cursor: pointer;
      margin: 0;
      flex: 0 0 auto;
    }
    .mwt-slot-check-label strong { color: #ff9d50; }
    .mwt-slot-target {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #9cb3c7;
    }
    .mwt-slot-target select {
      background: #192635;
      color: #e6f0f8;
      border: 1px solid #3c546e;
      border-radius: 4px;
      padding: 2px 6px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .mwt-slot-target select:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-slot-sub {
      font-size: 11.5px;
      color: #8fa3b4;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 10px;
    }
    .mwt-slot-hint { font-size: 11.5px; }
    .mwt-slot-hint.is-ok { color: #8be5ae; }
    .mwt-slot-hint.is-warn { color: #ffbe88; }
    .mwt-slot-hint.is-err { color: #ff9c94; font-weight: 600; }
    .mwt-save-guard-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10120;
      background: rgba(4, 8, 14, 0.84);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 18px;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #e4eef7;
    }
    .mwt-save-guard-backdrop[hidden] { display: none; }
    .mwt-save-guard-box {
      width: min(480px, 100%);
      background: #141e2b;
      border: 2px solid #e74c3c;
      border-radius: 10px;
      padding: 20px 22px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .mwt-save-guard-box h3 {
      margin: 0;
      font-size: 17px;
      color: #ff9c94;
    }
    .mwt-save-guard-box p {
      margin: 0;
      font-size: 13.5px;
      color: #d6e3ef;
    }
    .mwt-save-guard-warn {
      padding: 10px 12px;
      border-radius: 6px;
      background: rgba(231, 76, 60, 0.16);
      border-left: 3px solid #e74c3c;
      color: #ffc5bf;
      font-size: 13px;
    }
  `;
  document.head.append(style);
}

function mountSaveUI({ button, saveManager, statusEl, onRequestReload, isInGameSession, resetToTitleScreen } = {}) {
  injectSaveUiStyles();
  const reloadFn = typeof onRequestReload === 'function' ? onRequestReload : () => location.reload();
  const inGameFn = typeof isInGameSession === 'function' ? isInGameSession : () => false;

  async function ensureSafeTitleScreenBeforeMutation() {
    if (inGameFn() && typeof resetToTitleScreen === 'function') {
      await resetToTitleScreen();
      return true;
    }
    return false;
  }

  if (button) {
    button.disabled = false;
    button.title = '打开官方存档管理与备份保险箱';
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'mwt-save-modal';
  backdrop.className = 'mwt-save-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="mwt-save-dialog" role="dialog" aria-modal="true" aria-label="存档管理与备份保险箱">
      <div class="mwt-save-header">
        <h2>官方存档管理 <b>· 备份保险箱</b></h2>
        <button type="button" class="mwt-save-close" data-action="close">关闭 (Esc)</button>
      </div>
      <div class="mwt-save-body">
        <div id="mwt-save-reload-banner" class="mwt-save-banner" hidden>
          <span id="mwt-save-reload-text">存档已更新！关掉本窗口后，直接点主题界面的「读取存档」即可载入最新存档。</span>
          <button type="button" class="mwt-save-btn is-primary" data-action="reload-now">整页刷新</button>
        </div>
        <div id="mwt-save-toast" class="mwt-save-toast" hidden></div>

        <section id="mwt-save-current" class="mwt-save-card"></section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title">快捷操作（与端游 game_save.bin 100% 互通）</span>
          </div>
          <div class="mwt-save-actions">
            <button type="button" class="mwt-save-btn is-primary" data-action="export">导出 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="import">导入 game_save.bin</button>
            <button type="button" class="mwt-save-btn" data-action="backup-now">立即手动备份</button>
            <button type="button" class="mwt-save-btn" data-action="export-vault">打包下载全部备份</button>
            <button type="button" class="mwt-save-btn is-danger" data-action="clear-primary">重置为初始空档</button>
          </div>
          <input type="file" id="mwt-save-file-input" hidden accept="application/octet-stream">

          <div id="mwt-save-import-preview" class="mwt-save-confirm-box" hidden></div>
          <div id="mwt-save-inline-confirm" class="mwt-save-confirm-box" hidden></div>
        </section>

        <section class="mwt-save-card">
          <div class="mwt-save-card-head">
            <span class="mwt-save-card-title" id="mwt-save-backups-title">历史备份保险箱</span>
            <span class="mwt-save-pill">每次导入 / 回滚 / 清空前自动保护</span>
          </div>
          <div id="mwt-save-backups" class="mwt-save-backup-list"></div>
        </section>
      </div>
    </div>
  `;
  document.body.append(backdrop);

  const reloadBanner = backdrop.querySelector('#mwt-save-reload-banner');
  const reloadTextEl = backdrop.querySelector('#mwt-save-reload-text');
  const toastEl = backdrop.querySelector('#mwt-save-toast');
  const currentEl = backdrop.querySelector('#mwt-save-current');
  const fileInput = backdrop.querySelector('#mwt-save-file-input');
  const importPreviewEl = backdrop.querySelector('#mwt-save-import-preview');
  const inlineConfirmEl = backdrop.querySelector('#mwt-save-inline-confirm');
  const backupsTitleEl = backdrop.querySelector('#mwt-save-backups-title');
  const backupsEl = backdrop.querySelector('#mwt-save-backups');

  // 独立防呆二次确认弹窗（z-index 高于存档弹窗）：游玩中替换/覆盖/回滚/重置主存档前必弹「是 / 否」
  const guardBackdrop = document.createElement('div');
  guardBackdrop.id = 'mwt-save-guard-modal';
  guardBackdrop.className = 'mwt-save-guard-backdrop';
  guardBackdrop.hidden = true;
  guardBackdrop.innerHTML = `
    <div class="mwt-save-guard-box" role="alertdialog" aria-modal="true" aria-label="主存档替换防呆确认">
      <h3 id="mwt-save-guard-title">⚠️ 您正在游玩的主存档即将被替换</h3>
      <p id="mwt-save-guard-desc"></p>
      <div class="mwt-save-guard-warn" id="mwt-save-guard-warn">
        检测到本轮已经进入过存档。点击「是」将会强制退出当前进度、重新载入主题界面（约 1 秒），并替换当前主存档；如有未保存的关卡进度，请先点「否」回游戏保存。
      </div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn is-danger" data-guard-action="yes">是，确认替换并退回主题界面</button>
        <button type="button" class="mwt-save-btn" data-guard-action="no">否，取消操作</button>
      </div>
    </div>
  `;
  document.body.append(guardBackdrop);

  const guardTitleEl = guardBackdrop.querySelector('#mwt-save-guard-title');
  const guardDescEl = guardBackdrop.querySelector('#mwt-save-guard-desc');
  const guardYesBtn = guardBackdrop.querySelector('[data-guard-action="yes"]');
  let guardResolve = null;

  function askInGameReplaceConfirm({ title, desc, yesText }) {
    if (!inGameFn()) return Promise.resolve(true);
    guardTitleEl.textContent = title || '⚠️ 您正在游玩的主存档即将被替换';
    guardDescEl.textContent = desc || '继续操作将会替换您当前正在游玩的主存档，并自动退回重新载入主题界面。';
    guardYesBtn.textContent = yesText || '是，确认替换并退回主题界面';
    guardBackdrop.hidden = false;
    return new Promise(resolve => {
      guardResolve = resolve;
    });
  }

  function finishGuard(accepted) {
    guardBackdrop.hidden = true;
    if (guardResolve) {
      const fn = guardResolve;
      guardResolve = null;
      fn(Boolean(accepted));
    }
  }

  guardBackdrop.addEventListener('click', event => {
    const btn = event.target.closest('[data-guard-action]');
    if (!btn) {
      if (event.target === guardBackdrop) finishGuard(false);
      return;
    }
    finishGuard(btn.dataset.guardAction === 'yes');
  });

  let pendingImport = null; // { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap }
  let pendingConfirm = null; // { type: 'clear' | 'restore' | 'delete', backupId?, label }

  function showToast(message, tone = 'ok') {
    toastEl.dataset.tone = tone;
    toastEl.textContent = message;
    toastEl.hidden = false;
  }

  function clearToast() {
    toastEl.hidden = true;
    toastEl.textContent = '';
  }

  function hideConfirmPanels() {
    pendingImport = null;
    pendingConfirm = null;
    importPreviewEl.hidden = true;
    importPreviewEl.innerHTML = '';
    inlineConfirmEl.hidden = true;
    inlineConfirmEl.innerHTML = '';
  }

  function renderSlotsHtml(summary) {
    const slots = [...(summary?.slots || [])].sort((a, b) => getSlotDisplayNo(a) - getSlotDisplayNo(b));
    if (!slots.length) {
      return '<div class="mwt-save-slot">当前暂无已创建的角色（完成新手教程并存档后会自动显示）</div>';
    }
    return slots
      .map(
        s =>
          `<div class="mwt-save-slot">槽位 ${formatSlotNo(getSlotDisplayNo(s))} · <strong>${escapeHtml(s.playerName)}</strong> · Lv.${getSlotDisplayLevel(s)}` +
          (s.datetime ? ` · ${escapeHtml(s.datetime)}` : '') +
          '</div>',
      )
      .join('');
  }

  async function render() {
    const [status, backups] = await Promise.all([
      saveManager.getStatus(),
      saveManager.listBackups(),
    ]);

    const hasPrimary = status.hasPrimary;
    const meta = status.primaryMeta;
    const summary = meta?.summary;

    currentEl.innerHTML = `
      <div class="mwt-save-card-head">
        <span class="mwt-save-card-title">当前游戏存档状态</span>
        <span class="mwt-save-pill ${hasPrimary ? 'is-active' : ''}">${hasPrimary ? '已保存进度' : '初始空档'}</span>
      </div>
      <div class="mwt-save-meta">
        <span>存储位置：${escapeHtml(describeStorageEngine(status.storage.engine))}</span>
        <span>文件大小：${hasPrimary ? formatBytesHuman(meta.size) : '尚未生成'}</span>
        <span>最近保存：${hasPrimary ? formatDateTime(meta.updatedAt) : '暂无'}</span>
        ${hasPrimary && meta.sha256 ? `<span>校验前缀：<code>${meta.sha256.slice(0, 12)}</code></span>` : ''}
      </div>
      <div class="mwt-save-slots">${renderSlotsHtml(summary)}</div>
      <div class="mwt-save-tip">
        提示：游戏内保存进度时会自动存入当前浏览器的本地保险箱；如果你要更换电脑、换浏览器、移动 HTML 文件位置或清理浏览器数据，请先点「导出 game_save.bin」备份到电脑文件夹。
      </div>
    `;

    const exportBtn = backdrop.querySelector('[data-action="export"]');
    const backupBtn = backdrop.querySelector('[data-action="backup-now"]');
    const clearBtn = backdrop.querySelector('[data-action="clear-primary"]');
    const vaultBtn = backdrop.querySelector('[data-action="export-vault"]');
    if (exportBtn) exportBtn.disabled = !hasPrimary;
    if (backupBtn) backupBtn.disabled = !hasPrimary;
    if (clearBtn) clearBtn.disabled = !hasPrimary;
    if (vaultBtn) vaultBtn.disabled = !hasPrimary && backups.length === 0;

    backupsTitleEl.textContent = `历史备份保险箱（${backups.length} / ${status.maxBackups} 份）`;

    if (!backups.length) {
      backupsEl.innerHTML = '<div class="mwt-save-empty">还没有历史备份。你每次自动存盘、手动备份，或在导入/回滚存档前，系统都会在这里自动留一份恢复点。</div>';
    } else {
      backupsEl.innerHTML = backups
        .map(b => {
          const isProtect = b.reason !== 'auto-save';
          const summaryText = b.summary?.summaryText || '有效存档';
          return `
            <div class="mwt-save-backup-item" data-backup-row="${escapeHtml(b.id)}">
              <div class="mwt-save-backup-info">
                <div class="mwt-save-backup-top">
                  <span class="mwt-save-pill ${isProtect ? 'is-protect' : ''}">${escapeHtml(b.reasonLabel)}</span>
                  <strong>${formatDateTime(b.createdAt)}</strong>
                  <span>${formatBytesHuman(b.size)}</span>
                </div>
                <div class="mwt-save-backup-sub">${escapeHtml(summaryText)} · 校验 ${escapeHtml((b.sha256 || '').slice(0, 10))}</div>
              </div>
              <div class="mwt-save-actions">
                <button type="button" class="mwt-save-btn is-sm" data-action="restore" data-backup-id="${escapeHtml(b.id)}">回滚到此备份</button>
                <button type="button" class="mwt-save-btn is-sm" data-action="download-backup" data-backup-id="${escapeHtml(b.id)}">下载 .bin</button>
                <button type="button" class="mwt-save-btn is-sm is-danger" data-action="delete-backup" data-backup-id="${escapeHtml(b.id)}">删除</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderImportPreviewPanel() {
    if (!pendingImport) return;
    const { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap } = pendingImport;

    // 统计目标槽位冲突（两个已勾选的来源槽位指向了同一个目标槽位）
    const targetCounts = new Map();
    for (const srcIdx of checkedSet) {
      const tgt = targetMap.get(srcIdx) ?? srcIdx;
      targetCounts.set(tgt, (targetCounts.get(tgt) || 0) + 1);
    }
    const conflictTargets = new Set(
      [...targetCounts.entries()].filter(([, cnt]) => cnt > 1).map(([tgt]) => tgt),
    );

    const populatedCount = slotMap.size;
    const selectedCount = checkedSet.size;
    const hasConflict = conflictTargets.size > 0;

    const cardsHtml = [];
    for (let displayNo = 1; displayNo <= 8; displayNo++) {
      const i = displaySlotToRawIndex(displayNo);
      const slotLabel = formatSlotNo(displayNo);
      const srcSlot = slotMap.get(i) || null;
      const curSame = currentSlotMap.get(i) || null;
      if (!srcSlot) {
        const keepText = curSame
          ? `合并导入时保留当前：${curSame.playerName} Lv.${getSlotDisplayLevel(curSame)}`
          : '空槽位';
        cardsHtml.push(`
          <div class="mwt-slot-card is-empty" data-slot-index="${i}" data-display-slot="${displayNo}">
            <div class="mwt-slot-card-top">
              <span class="mwt-slot-check-label">
                <input type="checkbox" disabled>
                <span>槽位 ${slotLabel} · 导入文件中为空</span>
              </span>
            </div>
            <div class="mwt-slot-sub">${escapeHtml(keepText)}</div>
          </div>
        `);
        continue;
      }

      const checked = checkedSet.has(i);
      const tgtIdx = targetMap.get(i) ?? i;
      const tgtDisplayNo = rawIndexToDisplaySlot(tgtIdx);
      const tgtLabel = formatSlotNo(tgtDisplayNo);
      const isConflict = checked && conflictTargets.has(tgtIdx);
      const curAtTarget = currentSlotMap.get(tgtIdx) || null;

      let hintHtml = '';
      if (!checked) {
        hintHtml = '<div class="mwt-slot-hint" style="color:#7e93a6;">未勾选，本次不导入</div>';
      } else if (isConflict) {
        hintHtml = `<div class="mwt-slot-hint is-err">目标槽位 ${tgtLabel} 与其他已选项冲突，请更换写入位置</div>`;
      } else if (curAtTarget) {
        hintHtml = `<div class="mwt-slot-hint is-warn">将覆盖当前槽位 ${tgtLabel}：${escapeHtml(curAtTarget.playerName)} Lv.${getSlotDisplayLevel(curAtTarget)}</div>`;
      } else {
        hintHtml = `<div class="mwt-slot-hint is-ok">当前槽位 ${tgtLabel} 为空，将直接填入</div>`;
      }

      const optionsHtml = Array.from({ length: 8 }, (_, k) => {
        const optDisplayNo = k + 1;
        const optRawIdx = displaySlotToRawIndex(optDisplayNo);
        return `<option value="${optRawIdx}"${optRawIdx === tgtIdx ? ' selected' : ''}>槽位 ${formatSlotNo(optDisplayNo)}</option>`;
      }).join('');

      cardsHtml.push(`
        <div class="mwt-slot-card ${checked ? 'is-selected' : ''} ${isConflict ? 'is-conflict' : ''}" data-slot-index="${i}" data-display-slot="${displayNo}">
          <div class="mwt-slot-card-top">
            <label class="mwt-slot-check-label">
              <input type="checkbox" data-slot-check="${i}" data-display-slot="${displayNo}"${checked ? ' checked' : ''}>
              <span>槽位 ${slotLabel} · <strong>${escapeHtml(srcSlot.playerName)}</strong> · Lv.${getSlotDisplayLevel(srcSlot)}</span>
            </label>
            <label class="mwt-slot-target" title="默认写入原槽位，也可以改放到 01~08 任意槽位">
              <span>→</span>
              <select data-slot-target="${i}" data-display-slot="${displayNo}"${checked ? '' : ' disabled'}>${optionsHtml}</select>
            </label>
          </div>
          ${srcSlot.datetime ? `<div class="mwt-slot-sub">时间：${escapeHtml(srcSlot.datetime)}</div>` : ''}
          ${hintHtml}
        </div>
      `);
    }

    const canMerge = selectedCount > 0 && !hasConflict;
    const mergeLabel =
      selectedCount === 0
        ? '请至少勾选 1 个槽位'
        : hasConflict
          ? '请先解决目标槽位冲突'
          : `合并导入选中的 ${selectedCount} 个槽位`;

    importPreviewEl.innerHTML = `
      <div class="mwt-slot-toolbar">
        <div>
          <strong>准备导入存档：${escapeHtml(filename)}</strong>（${formatBytesHuman(bytes.byteLength)} · 含 ${populatedCount} 个有效槽位）
        </div>
        <div class="mwt-save-actions">
          <button type="button" class="mwt-save-btn is-sm" data-action="select-all-slots"${populatedCount === 0 ? ' disabled' : ''}>全选有效槽位</button>
          <button type="button" class="mwt-save-btn is-sm" data-action="select-none-slots"${selectedCount === 0 ? ' disabled' : ''}>取消全选</button>
          <button type="button" class="mwt-save-btn is-sm" data-action="reset-slot-targets"${populatedCount === 0 ? ' disabled' : ''}>恢复原槽位</button>
        </div>
      </div>
      <div class="mwt-slot-grid">${cardsHtml.join('')}</div>
      <div style="font-size:12.5px;color:#ffd7b5;">
        说明：「合并导入」只更新你勾选的槽位，其余原有角色全部保留；「整文件原样替换」会把 1~8 号槽位整体替换为导入文件。两者确认前都会先自动存一份「导入前自动保护」恢复点。${
          inGameFn()
            ? '<br><strong style="color:#ffbe85;">安全保护：检测到本轮已进入过存档，点击确认后将自动退出当前进度并重新载入主题界面（约 1 秒），防止旧内存覆盖新存档。</strong>'
            : ''
        }
      </div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn is-primary" data-action="confirm-import-slots"${canMerge ? '' : ' disabled'}>${escapeHtml(mergeLabel)}</button>
        <button type="button" class="mwt-save-btn" data-action="confirm-import">整文件原样替换（全部 8 槽）</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    importPreviewEl.hidden = false;
  }

  async function showImportPreview(filename, bytes, summary) {
    hideConfirmPanels();
    const status = await saveManager.getStatus();
    const currentSlotMap = new Map();
    for (const s of status.primaryMeta?.summary?.slots || []) {
      currentSlotMap.set(s.index, s);
    }
    const slotMap = new Map();
    const checkedSet = new Set();
    const targetMap = new Map();
    for (const s of summary?.slots || []) {
      slotMap.set(s.index, s);
      checkedSet.add(s.index);
      targetMap.set(s.index, s.index);
    }
    pendingImport = { filename, bytes, summary, slotMap, currentSlotMap, checkedSet, targetMap };
    renderImportPreviewPanel();
  }

  function showInlineConfirm(config) {
    hideConfirmPanels();
    pendingConfirm = config;
    inlineConfirmEl.innerHTML = `
      <div><strong>${escapeHtml(config.title)}</strong></div>
      <div style="font-size:12.5px;color:#ffd7b5;">${escapeHtml(config.detail)}</div>
      <div class="mwt-save-actions">
        <button type="button" class="mwt-save-btn ${config.danger ? 'is-danger' : 'is-primary'}" data-action="confirm-inline">${escapeHtml(config.confirmText)}</button>
        <button type="button" class="mwt-save-btn" data-action="cancel-confirm">取消</button>
      </div>
    `;
    inlineConfirmEl.hidden = false;
  }

  async function open() {
    clearToast();
    hideConfirmPanels();
    backdrop.hidden = false;
    await render();
  }

  function close() {
    hideConfirmPanels();
    backdrop.hidden = true;
  }

  if (button) {
    button.addEventListener('click', () => {
      open();
    });
  }

  backdrop.addEventListener('click', async event => {
    if (event.target === backdrop) {
      close();
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'close') {
      close();
      return;
    }
    if (action === 'reload-now') {
      reloadFn();
      return;
    }
    if (action === 'cancel-confirm') {
      hideConfirmPanels();
      return;
    }
    if (action === 'export') {
      const res = await saveManager.exportPrimary();
      if (res.ok) showToast(`已导出 ${res.filename}（${formatBytesHuman(res.size)}），可直接放到端游存档目录使用。`, 'ok');
      else showToast(res.error || '导出失败', 'warn');
      return;
    }
    if (action === 'import') {
      clearToast();
      fileInput.value = '';
      fileInput.click();
      return;
    }
    if (action === 'select-all-slots' && pendingImport) {
      pendingImport.checkedSet.clear();
      for (const idx of pendingImport.slotMap.keys()) pendingImport.checkedSet.add(idx);
      renderImportPreviewPanel();
      return;
    }
    if (action === 'select-none-slots' && pendingImport) {
      pendingImport.checkedSet.clear();
      renderImportPreviewPanel();
      return;
    }
    if (action === 'reset-slot-targets' && pendingImport) {
      for (const idx of pendingImport.slotMap.keys()) pendingImport.targetMap.set(idx, idx);
      renderImportPreviewPanel();
      return;
    }
    if (action === 'confirm-import-slots' && pendingImport) {
      const { filename, bytes, checkedSet, targetMap } = pendingImport;
      const selections = [...checkedSet]
        .sort((a, b) => a - b)
        .map(sourceIndex => ({
          sourceIndex,
          targetIndex: targetMap.get(sourceIndex) ?? sourceIndex,
        }));
      const ok = await askInGameReplaceConfirm({
        title: '⚠️ 您正在游玩的主存档即将被替换',
        desc: `即将按槽位合并导入「${filename}」中的 ${selections.length} 个槽位（导入前会自动为旧档存恢复点）。确认继续吗？`,
        yesText: '是，确认导入并退回主题界面',
      });
      if (!ok) return;
      const didReset = await ensureSafeTitleScreenBeforeMutation();
      const res = await saveManager.importSelectedSlots(bytes, selections, filename);
      if (res.ok) {
        hideConfirmPanels();
        if (reloadTextEl) {
          reloadTextEl.textContent = didReset
            ? '存档已更新并已自动退回主题界面！关掉本窗口直接点「读取存档」即可载入新进度。'
            : '存档已更新！关掉本窗口直接点主题界面的「读取存档」即可载入最新存档。';
        }
        reloadBanner.hidden = false;
        const importedDesc = res.importedSlots
          .map(s => {
            const srcNo = formatSlotNo(s.sourceDisplaySlot ?? rawIndexToDisplaySlot(s.sourceIndex));
            const tgtNo = formatSlotNo(s.targetDisplaySlot ?? rawIndexToDisplaySlot(s.targetIndex));
            return s.sourceIndex === s.targetIndex
              ? `槽位 ${tgtNo}（${s.playerName}）`
              : `槽位 ${srcNo}→${tgtNo}（${s.playerName}）`;
          })
          .join('、');
        showToast(
          `已按槽位合并导入 ${res.importedSlots.length} 个角色：${importedDesc}` +
            (res.backupCreated ? '；已自动为旧进度创建恢复点。' : '。'),
          'ok',
        );
        await render();
      } else {
        showToast(`按槽位导入失败：${res.error}`, 'error');
      }
      return;
    }
    if (action === 'confirm-import' && pendingImport) {
      const { filename, bytes } = pendingImport;
      const ok = await askInGameReplaceConfirm({
        title: '⚠️ 您正在游玩的主存档即将被整文件替换',
        desc: `即将用「${filename}」整文件替换当前的全部 8 个槽位（替换前会自动为旧档存恢复点）。确认继续吗？`,
        yesText: '是，确认替换并退回主题界面',
      });
      if (!ok) return;
      const didReset = await ensureSafeTitleScreenBeforeMutation();
      const res = await saveManager.importBytes(bytes, filename);
      hideConfirmPanels();
      if (res.ok) {
        if (reloadTextEl) {
          reloadTextEl.textContent = didReset
            ? '存档已整文件导入并已自动退回主题界面！关掉本窗口直接点「读取存档」即可载入。'
            : '存档已更新！关掉本窗口直接点主题界面的「读取存档」即可载入最新存档。';
        }
        reloadBanner.hidden = false;
        showToast(
          `已整文件导入 ${filename}（${res.summary.summaryText}）` +
            (res.backupCreated ? '，并已为旧进度创建恢复点。' : '。'),
          'ok',
        );
        await render();
      } else {
        showToast(`导入失败：${res.error}`, 'error');
      }
      return;
    }
    if (action === 'backup-now') {
      const res = await saveManager.createBackup('manual');
      if (res.ok) {
        showToast(`已创建手动备份（${formatDateTime(res.backup.createdAt)}）。`, 'ok');
        await render();
      } else {
        showToast(res.error || '创建备份失败', 'warn');
      }
      return;
    }
    if (action === 'export-vault') {
      const res = await saveManager.exportAllBackupsBundle();
      if (res.ok) {
        showToast(`已打包下载 ${res.filename}（含 ${res.count} 份历史备份${res.primaryIncluded ? '与当前主存档' : ''}）。`, 'ok');
      } else {
        showToast(res.error || '打包导出失败', 'warn');
      }
      return;
    }
    if (action === 'clear-primary') {
      showInlineConfirm({
        type: 'clear',
        title: '确认重置为初始空档？',
        detail:
          '重置后当前进度会恢复为新号，但历史备份保险箱不会被删除，且系统会先为当前进度拍一份「清空前自动保护」恢复点。' +
          (inGameFn() ? '（检测到本轮已进入过存档，确认后将自动退回并重新载入主题界面，防止旧内存覆盖。）' : ''),
        confirmText: inGameFn() ? '确认重置并退回主题界面' : '确认重置',
        danger: true,
      });
      return;
    }
    if (action === 'restore') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'restore',
        backupId: id,
        title: '确认回滚到这份历史备份？',
        detail:
          '回滚前系统会先把当前进度存成一份「回滚前自动保护」恢复点。' +
          (inGameFn() ? '（检测到本轮已进入过存档，确认后将自动退回并重新载入主题界面，防止旧内存覆盖。）' : ''),
        confirmText: inGameFn() ? '确认回滚并退回主题界面' : '确认回滚',
        danger: false,
      });
      return;
    }
    if (action === 'download-backup') {
      const id = target.dataset.backupId;
      const res = await saveManager.downloadBackup(id);
      if (res.ok) showToast(`已下载备份 ${res.filename}（改名为 game_save.bin 即可直接给端游使用）。`, 'ok');
      else showToast(res.error || '下载失败', 'error');
      return;
    }
    if (action === 'delete-backup') {
      const id = target.dataset.backupId;
      showInlineConfirm({
        type: 'delete',
        backupId: id,
        title: '确认删除这条历史备份？',
        detail: '删除后仅移除这一条历史记录，不影响当前正在游玩的主存档。',
        confirmText: '确认删除',
        danger: true,
      });
      return;
    }
    if (action === 'confirm-inline' && pendingConfirm) {
      const job = pendingConfirm;
      if (job.type === 'clear') {
        const ok = await askInGameReplaceConfirm({
          title: '⚠️ 您正在游玩的主存档即将被清空重置',
          desc: '确认将当前主存档重置为初始空档？（旧进度会先自动存进历史备份保险箱，随时可回滚。）',
          yesText: '是，确认重置并退回主题界面',
        });
        if (!ok) return;
        hideConfirmPanels();
        const didReset = await ensureSafeTitleScreenBeforeMutation();
        const res = await saveManager.clearPrimary();
        if (res.ok) {
          if (reloadTextEl) {
            reloadTextEl.textContent = didReset
              ? '已重置为初始空档并自动退回主题界面，旧进度已安全存入历史备份保险箱。'
              : '已重置为初始空档，旧进度已自动存入历史备份保险箱。';
          }
          reloadBanner.hidden = false;
          showToast('已重置为初始空档，旧进度已自动存入历史备份保险箱。', 'ok');
          await render();
        }
      } else if (job.type === 'restore') {
        const ok = await askInGameReplaceConfirm({
          title: '⚠️ 您正在游玩的主存档即将被历史备份替换',
          desc: '确认回滚到所选历史备份？（当前进度会先自动存一份恢复点，随时可再回退。）',
          yesText: '是，确认回滚并退回主题界面',
        });
        if (!ok) return;
        hideConfirmPanels();
        const didReset = await ensureSafeTitleScreenBeforeMutation();
        const res = await saveManager.restoreBackup(job.backupId);
        if (res.ok) {
          if (reloadTextEl) {
            reloadTextEl.textContent = didReset
              ? '已回滚到历史备份并自动退回主题界面！关掉本窗口直接点「读取存档」即可载入。'
              : '已回滚到历史备份！关掉本窗口直接点主题界面的「读取存档」即可载入。';
          }
          reloadBanner.hidden = false;
          showToast(`已回滚到历史备份（${res.summary.summaryText}）。`, 'ok');
          await render();
        } else {
          showToast(res.error || '回滚失败', 'error');
        }
      } else if (job.type === 'delete') {
        hideConfirmPanels();
        const res = await saveManager.deleteBackup(job.backupId);
        if (res.ok) {
          showToast('已删除该条历史备份。', 'ok');
          await render();
        }
      }
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const checked = await saveManager.inspectFileBytes(bytes);
      if (!checked.ok) {
        hideConfirmPanels();
        showToast(`文件校验未通过，已拦截（未修改现有存档）：${checked.error}`, 'error');
        return;
      }
      clearToast();
      await showImportPreview(file.name, bytes, checked);
    } catch (err) {
      showToast(`读取文件失败：${err?.message || err}`, 'error');
    }
  });

  importPreviewEl.addEventListener('change', event => {
    if (!pendingImport) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('input[data-slot-check]')) {
      const idx = Number(target.dataset.slotCheck);
      if (target.checked) pendingImport.checkedSet.add(idx);
      else pendingImport.checkedSet.delete(idx);
      renderImportPreviewPanel();
    } else if (target.matches('select[data-slot-target]')) {
      const idx = Number(target.dataset.slotTarget);
      const tgt = Number(target.value);
      if (Number.isInteger(tgt) && tgt >= 0 && tgt <= 7) {
        pendingImport.targetMap.set(idx, tgt);
        renderImportPreviewPanel();
      }
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!guardBackdrop.hidden) finishGuard(false);
      else if (!backdrop.hidden) close();
    }
  });

  function handleSaveEvent(evt) {
    if (!evt) return;
    if (evt.type === 'saved' && statusEl && !String(statusEl.textContent || '').startsWith('错误：')) {
      const roles = evt.summary?.activeRoleCount ?? 0;
      statusEl.textContent = `已自动存档（${formatTimeShort()} · ${roles} 个角色）`;
    } else if (evt.type === 'rejected' && statusEl) {
      statusEl.textContent = `存档保护拦截：${evt.error || '数据异常'}`;
    } else if (evt.type === 'storage-warning' && statusEl) {
      statusEl.textContent = evt.message;
    }
    if (!backdrop.hidden) {
      render().catch(() => {});
    }
  }

  return {
    open,
    close,
    refresh: render,
    handleSaveEvent,
    modalEl: backdrop,
  };
}
// ---- tab-lock.mjs ----
// M3 同存档防双开活体锁（兼容 file:// 单文件与 http:// 多文件模式，极低开销）
// 机制：
// 1. 正常关闭标签页时通过 pagehide/beforeunload 0ms 释放，重开绝不误报；
// 2. 活着的标签页每 2 秒续一次心跳时间戳；异常崩溃超过 6 秒自动作废，彻底防死锁；
// 3. 新页检测到未过期占用时，主动发一条 storage 敲门消息等待 300ms 活体确认；
// 4. 提供二次确认应急接管按钮，接管后旧页立即失活锁死并禁止继续写档。

const LOCK_STYLE_ID = 'mwt-tab-lock-styles';
const HEARTBEAT_MS = 2000;
const STALE_MS = 6500;
const PROBE_WAIT_MS = 320;

function makeTabId() {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function readJsonLS(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJsonLS(key, val) {
  try {
    if (val === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

function isLocalStorageAvailable() {
  try {
    const k = '__mwt_lock_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

function createTabLock({ scopeKey = 'mwt3-swf2es-save-lock-v1', onLostLock } = {}) {
  const lockKey = scopeKey;
  const pingKey = `${scopeKey}:ping`;
  const pongKey = `${scopeKey}:pong`;
  const tabId = makeTabId();
  const hasLS = isLocalStorageAvailable();

  let owned = false;
  let generation = 0;
  let timer = null;
  let lostNotified = false;
  const pongWaiters = new Map();

  function handleLost(reason) {
    if (!owned || lostNotified) return;
    owned = false;
    lostNotified = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (typeof onLostLock === 'function') {
      try {
        onLostLock(reason);
      } catch {}
    }
  }

  function writeHeartbeat() {
    if (!owned || !hasLS) return;
    const current = readJsonLS(lockKey);
    if (current && current.tabId && current.tabId !== tabId && Number(current.generation || 0) >= generation) {
      handleLost('另一个标签页已强制接管了游戏存档控制权，为防止冲突，当前页面已停止写档。');
      return;
    }
    writeJsonLS(lockKey, {
      tabId,
      generation,
      updatedAt: Date.now(),
    });
  }

  function startHeartbeat() {
    if (timer) clearInterval(timer);
    writeHeartbeat();
    timer = setInterval(writeHeartbeat, HEARTBEAT_MS);
  }

  function onStorage(event) {
    if (!hasLS || !event.key) return;
    if (event.key === pingKey && owned && event.newValue) {
      try {
        const msg = JSON.parse(event.newValue);
        if (msg && msg.from && msg.from !== tabId && msg.nonce) {
          writeJsonLS(pongKey, {
            nonce: msg.nonce,
            holder: tabId,
            generation,
            at: Date.now(),
          });
        }
      } catch {}
      return;
    }
    if (event.key === pongKey && event.newValue) {
      try {
        const msg = JSON.parse(event.newValue);
        if (msg && msg.nonce && pongWaiters.has(msg.nonce)) {
          const resolve = pongWaiters.get(msg.nonce);
          pongWaiters.delete(msg.nonce);
          resolve(msg);
        }
      } catch {}
      return;
    }
    if (event.key === lockKey && owned) {
      try {
        const cur = event.newValue ? JSON.parse(event.newValue) : null;
        if (cur && cur.tabId && cur.tabId !== tabId) {
          handleLost('检测到另一个标签页接管了存档主权，当前页面已锁定并禁止继续存盘。');
        }
      } catch {}
    }
  }

  function release() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!owned || !hasLS) {
      owned = false;
      return;
    }
    const cur = readJsonLS(lockKey);
    if (cur && cur.tabId === tabId) {
      writeJsonLS(lockKey, null);
    }
    owned = false;
  }

  if (hasLS) {
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', release);
    window.addEventListener('beforeunload', release);
  }

  function probeLiveHolder() {
    return new Promise(resolve => {
      const nonce = `${tabId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const t = setTimeout(() => {
        pongWaiters.delete(nonce);
        resolve(null);
      }, PROBE_WAIT_MS);
      pongWaiters.set(nonce, msg => {
        clearTimeout(t);
        resolve(msg);
      });
      writeJsonLS(pingKey, { from: tabId, nonce, at: Date.now() });
    });
  }

  async function acquire() {
    if (!hasLS) {
      owned = true;
      return { acquired: true, degraded: true };
    }

    const now = Date.now();
    const cur = readJsonLS(lockKey);
    const hasOtherRecord = cur && cur.tabId && cur.tabId !== tabId;

    if (!hasOtherRecord) {
      generation = Number(cur?.generation || 0) + 1;
      owned = true;
      lostNotified = false;
      startHeartbeat();
      return { acquired: true };
    }

    const age = now - Number(cur.updatedAt || 0);
    // 先发一次 320ms 活体敲门探测（即便时间戳未过期，也能区分活页和刚崩掉的旧页）
    const pong = await probeLiveHolder();
    if (pong && pong.holder && pong.holder !== tabId) {
      return {
        acquired: false,
        liveConfirmed: true,
        holderId: pong.holder,
        holderUpdatedAt: cur.updatedAt,
      };
    }

    // 没收到回话：如果心跳已经超过 6.5 秒，判定旧页已异常退出，自动清理死锁放行
    const curAfter = readJsonLS(lockKey);
    const freshAge = curAfter ? Date.now() - Number(curAfter.updatedAt || 0) : STALE_MS + 1;
    if (!curAfter || curAfter.tabId === tabId || freshAge > STALE_MS) {
      generation = Number(curAfter?.generation || 0) + 1;
      owned = true;
      lostNotified = false;
      startHeartbeat();
      return { acquired: true, recoveredStale: true };
    }

    // 心跳还在 6.5 秒内且刚续过（例如旧页正在短暂卡顿或文件页 storage 事件受限）
    return {
      acquired: false,
      liveConfirmed: false,
      holderId: curAfter.tabId,
      holderUpdatedAt: curAfter.updatedAt,
    };
  }

  function forceTakeover() {
    if (!hasLS) {
      owned = true;
      return { acquired: true };
    }
    const cur = readJsonLS(lockKey);
    generation = Number(cur?.generation || 0) + 1;
    owned = true;
    lostNotified = false;
    startHeartbeat();
    return { acquired: true, forced: true };
  }

  return {
    tabId,
    isOwned: () => owned,
    acquire,
    forceTakeover,
    release,
  };
}

function injectLockStyles() {
  if (document.getElementById(LOCK_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = LOCK_STYLE_ID;
  style.textContent = `
    .mwt-lock-overlay {
      position: fixed;
      inset: 0;
      z-index: 20000;
      background: rgba(6, 10, 16, 0.92);
      backdrop-filter: blur(4px);
      display: grid;
      place-items: center;
      padding: 20px;
      font: 14px/1.6 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #d6e2ec;
    }
    .mwt-lock-overlay[hidden] { display: none; }
    .mwt-lock-card {
      width: min(520px, 100%);
      background: #121c29;
      border: 1px solid #d9752b;
      border-radius: 12px;
      padding: 22px 24px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-lock-card h2 {
      margin: 0;
      font-size: 18px;
      color: #ffb878;
    }
    .mwt-lock-card p {
      margin: 0;
      color: #bfd0de;
      font-size: 13.5px;
    }
    .mwt-lock-note {
      padding: 10px 12px;
      border-radius: 7px;
      background: #0b121b;
      border-left: 3px solid #ff9d50;
      font-size: 12.5px;
      color: #9cb3c7;
    }
    .mwt-lock-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 4px;
    }
    .mwt-lock-btn {
      padding: 8px 15px;
      border-radius: 6px;
      border: 1px solid #445c76;
      background: #223040;
      color: #fff;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-lock-btn:hover { border-color: #ff9d50; }
    .mwt-lock-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      font-weight: 600;
    }
    .mwt-lock-btn.is-danger {
      background: #3f2025;
      border-color: #a64650;
      color: #ffc2c7;
    }
    .mwt-lock-confirm {
      padding: 12px;
      border-radius: 7px;
      background: #23161b;
      border: 1px solid #b94a55;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 13px;
      color: #ffd3d7;
    }
    .mwt-lock-confirm[hidden] { display: none; }
  `;
  document.head.append(style);
}

function createTabLockOverlay({ tabLock, onAcquired } = {}) {
  injectLockStyles();
  const overlay = document.createElement('div');
  overlay.id = 'mwt-tab-lock-overlay';
  overlay.className = 'mwt-lock-overlay';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="mwt-lock-card" role="alertdialog" aria-modal="true" aria-label="同存档防双开保护">
      <h2 id="mwt-lock-title">检测到另一个标签页正在运行本游戏</h2>
      <p id="mwt-lock-desc">为防止同时打开两个游戏页面读写同一份浏览器存档导致进度互相覆盖，当前页面已暂时锁定，禁止进入游戏。</p>
      <div class="mwt-lock-note" id="mwt-lock-note">
        请切回之前打开的游戏标签页继续游玩；如果你已经关闭了旧页面，点击下方「重新检查」即可立即进入（异常崩溃留下的占用标记也会在 6 秒后自动失效）。
      </div>
      <div class="mwt-lock-actions">
        <button type="button" class="mwt-lock-btn is-primary" data-lock-action="retry">重新检查（旧页已关闭）</button>
        <button type="button" class="mwt-lock-btn is-danger" data-lock-action="ask-takeover">强制由当前页面接管</button>
      </div>
      <div class="mwt-lock-confirm" id="mwt-lock-confirm" hidden>
        <div>确认强制接管？接管后本页将立即获得存档控制权，如果旧标签页其实还开着，它会被自动锁定并停止存盘。</div>
        <div class="mwt-lock-actions">
          <button type="button" class="mwt-lock-btn is-danger" data-lock-action="confirm-takeover">确认接管并进入</button>
          <button type="button" class="mwt-lock-btn" data-lock-action="cancel-takeover">取消</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(overlay);

  const titleEl = overlay.querySelector('#mwt-lock-title');
  const descEl = overlay.querySelector('#mwt-lock-desc');
  const noteEl = overlay.querySelector('#mwt-lock-note');
  const confirmEl = overlay.querySelector('#mwt-lock-confirm');

  let mode = 'blocked'; // 'blocked' | 'lost'

  function showBlocked(info) {
    mode = 'blocked';
    titleEl.textContent = '检测到另一个标签页正在运行本游戏';
    descEl.textContent =
      '为防止同时打开两个游戏页面读写同一份浏览器存档导致进度互相覆盖，当前页面已暂时锁定，禁止进入游戏。';
    noteEl.textContent = info?.liveConfirmed
      ? '已收到旧标签页的实时在线响应。请切回旧标签页继续游玩，或先关闭旧标签页后再点下方「重新检查」。'
      : '检测到几秒前仍有同浏览器标签页活跃。如果你刚刚关闭了旧页面，稍等片刻点「重新检查」即可进入。';
    confirmEl.hidden = true;
    overlay.hidden = false;
  }

  function showLost(reason) {
    mode = 'lost';
    titleEl.textContent = '当前页面已失去存档控制权';
    descEl.textContent =
      reason || '另一个标签页已接管游戏存档，为防止两边同时写档冲掉进度，当前页面已自动锁定并停止存盘。';
    noteEl.textContent = '你可以直接关闭本标签页，切到新接管的标签页继续游玩；如需切回本页，请先刷新或点击接管。';
    confirmEl.hidden = true;
    overlay.hidden = false;
  }

  function hide() {
    confirmEl.hidden = true;
    overlay.hidden = true;
  }

  overlay.addEventListener('click', async event => {
    const btn = event.target.closest('[data-lock-action]');
    if (!btn) return;
    const action = btn.dataset.lockAction;
    if (action === 'retry') {
      const res = await tabLock.acquire();
      if (res.acquired) {
        hide();
        if (typeof onAcquired === 'function') await onAcquired({ mode, forced: false });
      } else {
        showBlocked(res);
      }
      return;
    }
    if (action === 'ask-takeover') {
      confirmEl.hidden = false;
      return;
    }
    if (action === 'cancel-takeover') {
      confirmEl.hidden = true;
      return;
    }
    if (action === 'confirm-takeover') {
      tabLock.forceTakeover();
      hide();
      if (typeof onAcquired === 'function') await onAcquired({ mode, forced: true });
    }
  });

  return {
    overlayEl: overlay,
    showBlocked,
    showLost,
    hide,
  };
}
// ---- modifier-engine.mjs ----
// M3 官方网页版修改器核心数据引擎（零外部依赖，纯前端无 Go 后台）
// 100% 对齐老版 modifier.html、server/editor.go、server/car_affix.go 与游戏源码 AdditionalDefine.as / ServerUI.as。


const RANK_NAMES = [
  '新兵', '下士', '中士', '上士', '少尉', '中尉', '上尉', '少校', '中校', '上校',
  '少将', '中将', '上将', '五星上将', '元帅', '大元帅', '大元帅+1', '大元帅+2', '大元帅+3', '大元帅+4',
  '钢铁元帅', '钢铁元帅+1', '钢铁元帅+2', '钢铁元帅+3', '钢铁元帅+4',
  '行星元帅', '行星元帅+1', '行星元帅+2', '行星元帅+3', '行星元帅+4',
];

const CUSTOM_CARS = [
  ['platinumChariots', '白金战车'], ['optimusPrime', '擎天柱'], ['megatron', '威震天'],
  ['avanty', '亡语者'], ['optimusPrime2', '擎天柱Ⅱ'], ['mcQueen', '闪电'],
  ['moumou', '法拉利梦幻'], ['bentley', '精灵斗士'], ['prime', '补天士'],
  ['adui_z', '奥迪Z'], ['kamikaze', '神风追击'], ['deathgod', '死灵骑士'],
  ['jufengzhichui', '飓风之锤'], ['yueguang', '月光'], ['hundunlizhi', '混沌荔枝'],
];

const CUSTOM_WEAPONS = [
  ['armsItems', 'dragonHead', '龙之怒'], ['armsItems', 'beelzebub', '魔王专用'],
  ['armsItems', 'nuclearBomb', '基洛夫'], ['armsItems', 'hanbingfengbao', '寒冰风暴'],
  ['armsItems', 'lightlizhi', '曙光荔枝'], ['armsItems', 'kaisazhilei', '凯撒之泪'],
  ['armsItems', 'moumouGun', '小小的太阳'], ['armsItems', 'shenfenpao', '神风追击'],
  ['armsItems', 'conAries', '白羊座'], ['armsItems', 'conVirgo', '处女座'],
  ['armsItems', 'conTaurus', '金牛座'], ['armsItems', 'conCancer', '巨蟹座'],
  ['armsItems', 'conCapricornus', '摩羯座'], ['armsItems', 'conSagittarius', '射手座'],
  ['armsItems', 'conLeo', '狮子座'], ['armsItems', 'conPisces', '双鱼座'],
  ['armsItems', 'conGemini', '双子座'], ['armsItems', 'conAquarius', '水瓶座'],
  ['armsItems', 'conLibra', '天秤座'], ['armsItems', 'conScorpio', '天蝎座'],
  ['subItems', 'windSword', '塞巴斯塔（副武器）'], ['subItems', 'skullHeads', '黑寡妇（副武器）'],
  ['subItems', 'blueKnife', '龙吟（副武器）'], ['subItems', 'killPig', '杀猪刀（副武器）'],
  ['subItems', 'shilongren', '噬龙刃（副武器）'], ['subItems', 'darklizhi', '暗黑荔枝（副武器）'],
];

const SPECIAL_FEATURE_FLAGS = [
  ['modInfiniteEnergy', '无限能量'],
  ['modGod', '车身无敌'],
  ['modOneHit', '一击必杀'],
  ['modUnlockAll', '关卡全解锁'],
  ['modAllLevelsPassed', '所有关卡通关'],
  ['modUnlockPrologue', '解锁序章（可重玩序章）'],
  ['modCraftFree', '研发无视全部条件'],
  ['modNoExtraCooldown', '副本挑战无冷却'],
  ['modNoTaskCooldown', '任务无冷却时间'],
  ['modSkillTrainFree', '技能升级无消耗（含人物训练）'],
  ['modFreeBuy', '购买无需花费（G/M币与材料）'],
  ['modNoSkillCooldown', '战斗技能无冷却时间'],
  ['modInfiniteGift', '礼包无限领取（含等级礼包等）'],
  ['disableAutoCollectLifePer', '（非托管时）禁止自动拾取医疗箱'],
  ['autoCollectLifePerInAuto', '（托管时）自动拾取医疗箱'],
];

const CHIP_AFFIXES = [
  ['dps_pro', 'DPS百分比提升'], ['dps', 'DPS提升'], ['crit_pro', '暴击几率提升'], ['crit_mul', '暴击伤害提升'],
  ['coin', '金币获取提升'], ['exp', '经验获取提升'], ['achieve', '功勋获取提升'], ['energy_max', '能量上限提升'],
  ['energy_rate', '能量回复提升'], ['life_max', '耐久上限提升'], ['life_rate', '耐久回复提升'], ['life_steal', '击中回复耐久'],
  ['defence_max', '防御上限提升'], ['lifeBall', '药箱回复提高'], ['allAdd', '全能训练提升'], ['lifeAdd', '体能训练提升'],
  ['attackAdd', '射击训练提升'], ['subAdd', '控制训练提升'], ['defenceAdd', '防御训练提升'],
];

const PURPLE_COMBAT_AFFIXES = ['dps_pro', 'dps', 'crit_pro', 'crit_mul', 'allAdd', 'attackAdd', 'subAdd'];
const CHIP_CAPS = { white_chip: 1, blue_chip: 2, yellow_chip: 4, orange_chip: 6, green_chip: 8 };

const CHIP_RANGE_TABLES = {
  dps: [[11, 25, 152], [21, 176, 430], [31, 462, 789], [41, 829, 1215], [51, 1261, 1698], [61, 1749, 2231], [71, 2287, 2812], [81, 2872, 3436], [91, 3500, 4099], [101, 4167, 4800], [111, 4873, 5538], [121, 5614, 6310], [131, 6500, 8000], [141, 8500, 10000], [99999, 8000, 12000]],
  dps_pro: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  crit_pro: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  crit_mul: [[11, 0.11, 0.2], [21, 0.21, 0.3], [31, 0.31, 0.4], [41, 0.41, 0.5], [51, 0.51, 0.6], [61, 0.61, 0.8], [71, 0.81, 1], [81, 1.01, 1.2], [91, 1.21, 1.4], [101, 1.41, 1.6], [111, 1.61, 1.8], [121, 1.81, 2], [131, 2.01, 2.2], [141, 2.21, 2.4], [99999, 2.3, 2.6]],
  life_max: [[11, 0.01, 0.05], [21, 0.06, 0.1], [31, 0.11, 0.15], [41, 0.16, 0.2], [51, 0.21, 0.25], [61, 0.26, 0.3], [71, 0.31, 0.35], [81, 0.36, 0.4], [91, 0.41, 0.45], [101, 0.46, 0.5], [111, 0.51, 0.55], [121, 0.56, 0.6], [131, 0.61, 0.65], [141, 0.66, 0.7], [99999, 0.66, 0.75]],
  life_rate: [[11, 10, 39], [21, 47, 151], [31, 167, 339], [41, 362, 601], [51, 632, 939], [61, 977, 1351], [71, 1397, 1839], [81, 1892, 2401], [91, 2462, 3039], [101, 3107, 3751], [111, 3827, 4539], [121, 4624, 5401], [131, 5500, 6500], [141, 6500, 7500], [99999, 10000, 20000]],
  life_steal: [[11, 20, 65], [21, 78, 253], [31, 278, 565], [41, 603, 1003], [51, 1053, 1565], [61, 1628, 2253], [71, 2328, 3062], [81, 3153, 4003], [91, 4103, 5065], [101, 5178, 6253], [111, 6378, 7565], [121, 7703, 9003], [131, 10000, 12000], [141, 12000, 14000], [99999, 15000, 20000]],
  defence_max: [[11, 20, 64], [21, 70, 128], [31, 135, 192], [41, 199, 257], [51, 263, 321], [61, 327, 385], [71, 392, 450], [81, 456, 514], [91, 520, 578], [101, 585, 642], [111, 649, 707], [121, 713, 771], [131, 800, 900], [141, 901, 1000], [99999, 1000, 1200]],
  exp: [[11, 1, 20], [31, 21, 40], [51, 41, 60], [71, 61, 80], [91, 81, 100], [111, 101, 120], [131, 121, 140], [141, 141, 160], [99999, 161, 180]],
  coin: [[11, 0.01, 0.1], [31, 0.11, 0.2], [51, 0.21, 0.3], [71, 0.31, 0.4], [91, 0.41, 0.5], [111, 0.51, 0.6], [131, 0.61, 0.7], [141, 0.71, 0.8], [99999, 0.71, 0.9]],
  achieve: [[11, 0.01, 0.1], [31, 0.11, 0.2], [51, 0.21, 0.3], [71, 0.31, 0.4], [91, 0.41, 0.5], [111, 0.51, 0.6], [131, 0.61, 0.7], [141, 0.71, 0.8], [99999, 0.71, 0.9]],
  lifeBall: [[11, 0.01, 0.08], [31, 0.09, 0.16], [51, 0.17, 0.24], [71, 0.25, 0.32], [91, 0.33, 0.4], [111, 0.41, 0.48], [131, 0.49, 0.56], [141, 0.57, 0.64], [99999, 0.6, 0.7]],
};
const CHIP_RANGE_MODES = {
  dps: 'int', dps_pro: 'per3', crit_pro: 'per2', crit_mul: 'per2',
  life_max: 'per3', life_rate: 'int', life_steal: 'int', defence_max: 'int',
  exp: 'int', coin: 'per3', achieve: 'per3', lifeBall: 'per3',
};

const CAR_AFFIXES = [
  ['allAdd', '全能训练提升', '%'], ['attackAdd', '射击训练提升', '%'],
  ['subAdd', '控制训练提升', '%'], ['lifeAdd', '体能训练提升', '%'],
  ['defence_max', '防御值提升', '点'], ['defence_mul', '防御百分比提升', '%'],
  ['life_value', '耐久值提升', '点'], ['life_max', '耐久百分比提升', '%'],
];
const CAR_QUALITIES = {
  white: ['白色', 1, 0, 0],
  blue: ['蓝色', 1.2, 2, 4],
  yellow: ['金色', 1.5, 3, 5],
  orange: ['橙色', 1.8, 5, 7],
  green: ['绿色', 2.8, 7, 7],
};
const CAR_ARMORS = {
  mixed: '混合装甲',
  motion: '爆炸反应装甲',
  energy: '复合装甲',
  boom: '电磁干扰装甲',
};
const CAR_LATE_DEFENCE = [[1900, 2150], [2300, 2600], [2700, 3000], [3200, 3600], [3800, 4500], [4500, 5200], [5300, 6400], [6800, 8000]];
const CAR_LATE_LIFE = [[120000, 150000], [160000, 210000], [220000, 290000], [300000, 380000], [400000, 520000], [500000, 640000], [700000, 850000], [900000, 1000000]];

const P1_LEVEL_COUNT = 70;
const P2_LEVEL_COUNT = 101;
const P2_SCORE_OFFSET = 100;

const FREE_HEART_CHAPTERS = [
  ['序章', ['原能魔方']],
  ['第一章', ['追寻审判者', '空中突袭', '突击者队长', '废墟城市', '神秘研究所', '城市杀手']],
  ['第二章', ['北方使者', '护送任务', '夺取战舰', '攻占土伦港', '海神号沉没', '至急救援', '全军覆没']],
  ['第三章', ['重兵压阵', '千里奔袭', '消灭副官', '四面合围', '攻城坦克', '乘胜追击', '相持不下', '突围而出']],
  ['第四章', ['退守登曼', '登曼初战', '迂回作战', '围攻月都', '阻击援军', '铁鸦的末日', '终结审判者', '四月行动', '决战月都']],
  ['第五章', ['挺进南斯', '城北鏖兵', '突入城区', '第八军团', '先知现身', '千里追击', '浴血奋战']],
  ['第六章', ['肃清残敌', '建立阵地', '稳固阵地', '北部防线', '南部防线']],
  ['第七章', ['战火重燃', '空中堡垒', '敌势如潮', '援军抵达', '暴君必死', '战争总动员', '隐形的敌人', '北线受挫', '机械路霸', '重归暗影']],
  ['第八章', ['卡斯堡垒', '登岛作战', '老友重逢', '猛犸战神', '城下鏖战', '堡垒激战', '决斗外场', '决斗内场']],
  ['第九章', ['战争工厂', '巨兽熔炉', '风暴战士', '风暴熄灭', '荣耀殿堂', '激光上校', '雷电止境', '电光之影', '黑暗复生']],
  ['第十章', ['敌军来袭', '突击部队', '声东击西', '天使陨落', '强行登陆', '天降神兵', '突入基地', '钢铁之墓', '疯狂进攻', '主动出击', '第二波攻击', '杀戮者来袭', '全力进攻', '进攻受挫', '渗透破坏', '歪打误撞', '乘势攻击', '攻陷基地', '断其后路', '合击上校']],
  ['第十一章', ['新的进攻', '坚守哨站', '急速突击', '身陷重围', '内外合击', '胜利突围', '齐心协力', '棋差一招', '绝境逢生']],
  ['第十二章', ['风卷残云', '全军出击', '城外初战', '城头激战', '稳守后方', '死亡使者', '城墙攻防战1', '城墙攻防战2', '巨兽恩佐斯', '追击战1', '追击战2', '凤凰战舰']],
  ['第十三章', ['珍惜矿洞', '危险临近', '绿色魔影', '艰难前进', '孤军深入', '赤色风暴', '急速支援', '团团围困', '破敌突围', '强攻大门上', '强攻大门下', '紫色闪电', '快速通过', '摧毁核心', '第五统领', '最后攻击', '矿洞大战', '决战镇压者']],
  ['第十四章', ['超级武器', '陨落的基地', '愤怒复仇', '卷土重来', '坚守待援', '击破攻城者', '源源不断', '抢占要地', '截断援兵', '乘势进攻', '击杀信使', '击破章鱼上校', '总攻开始', '遭遇援军', '击杀监军', '误入雷区', '杀出重围', '决战火焰', '围城战上', '围城战下', '击败守门人', '切断支援', '横扫战场', '摧毁锻炉', '进入通道', '生死绝境', '狭路相逢', '进攻研究所', '截取资料', '击杀看守者', '作战中心', '剑盾卫士', '剑盾队长', '势如破竹', '负隅顽抗', '胜利在望', '突袭作战', '强行侦查', '排除阴影', '攻占大厅上', '攻占大厅中', '攻占大厅下']],
];

const FREE_HEART_LEVELS = (() => {
  const out = [];
  for (const [chapter, names] of FREE_HEART_CHAPTERS) {
    names.forEach((name, pos) => {
      const index = out.length;
      const pack = index < P1_LEVEL_COUNT ? 'p1' : 'p2';
      out.push({
        index,
        chapter,
        section: chapter === '序章' ? 0 : pos + 1,
        name,
        pack,
        packName: pack === 'p1' ? '自由之心' : '月球危机',
        packIndex: pack === 'p1' ? index : index - P1_LEVEL_COUNT,
      });
    });
  }
  return out;
})();

const STORY_LEVELS = FREE_HEART_LEVELS;

function storyLevelScoreKey(levelOrIndex, diff = 0) {
  const lv = typeof levelOrIndex === 'number' ? STORY_LEVELS[levelOrIndex] : levelOrIndex;
  if (!lv) throw new Error('未知关卡索引');
  const d = Math.max(0, Math.min(3, Math.trunc(Number(diff) || 0)));
  if (lv.pack === 'p1') return `p1_${d}_${lv.packIndex}`;
  if (lv.pack === 'p2') return `p2_${d}_${lv.packIndex + P2_SCORE_OFFSET}`;
  throw new Error('未知战役所属关卡');
}

function repairDenseArray(value) {
  if (Array.isArray(value)) return value;
  const result = [];
  if (value && typeof value === 'object') {
    if (Array.isArray(value.$dense)) result.push(...value.$dense);
    for (const [k, item] of Object.entries(value)) {
      if (k !== '$dense' && /^\d+$/.test(k)) result[Number(k)] = item;
    }
  }
  return result;
}

function normalizeAMFArrayMaps(value, depth = 0) {
  if (depth > 64 || value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = normalizeAMFArrayMaps(value[i], depth + 1);
    return value;
  }
  if (Array.isArray(value.$dense)) {
    const keys = Object.keys(value).filter(k => k !== '$dense');
    const allNumeric = keys.every(k => /^\d+$/.test(k));
    if (allNumeric) {
      let maxIndex = value.$dense.length - 1;
      for (const k of keys) {
        const idx = Number(k);
        if (idx > maxIndex) maxIndex = idx;
      }
      const arr = new Array(maxIndex + 1).fill(null);
      for (let i = 0; i < value.$dense.length; i++) arr[i] = normalizeAMFArrayMaps(value.$dense[i], depth + 1);
      for (const k of keys) arr[Number(k)] = normalizeAMFArrayMaps(value[k], depth + 1);
      return arr;
    }
  }
  for (const k of Object.keys(value)) {
    value[k] = normalizeAMFArrayMaps(value[k], depth + 1);
  }
  return value;
}

function normalizeCurrencyMirrors(root) {
  if (!root || typeof root !== 'object' || !Array.isArray(root.localSlots)) return;
  for (let i = 0; i < 8; i++) {
    const slot = root.localSlots[i];
    if (!slot || typeof slot !== 'object' || !slot.data || typeof slot.data !== 'object') continue;
    const d = slot.data;
    if (Object.prototype.hasOwnProperty.call(d, 'GCoin')) d.GCoin2 = d.GCoin;
    if (Object.prototype.hasOwnProperty.call(d, 'MCoin')) d.MCoin2 = d.MCoin;
    if (Object.prototype.hasOwnProperty.call(d, 'level')) d.level2 = d.level;
    slot.index = i;
    if (typeof d.playerName === 'string' && d.playerName.trim()) {
      const lv = Number.isFinite(Number(d.level)) ? Math.max(0, Math.floor(Number(d.level))) : 0;
      slot.title = `${d.playerName.trim()}_${lv}`;
    }
  }
}

function validateCarLevelLimits(value, depth = 0) {
  if (depth > 64 || !value || typeof value !== 'object') return;
  if (value.carItems && typeof value.carItems === 'object') {
    const cars = [
      ...repairDenseArray(value.carItems.equArr),
      ...repairDenseArray(value.carItems.arr),
    ];
    for (const car of cars) {
      if (!car || typeof car !== 'object') continue;
      const name = String(car.cnName || car.name || car.baseLabel || '未命名战车');
      for (const field of ['levelOverride', 'affixLevel']) {
        if (Object.prototype.hasOwnProperty.call(car, field) && car[field] != null) {
          const n = Number(car[field]);
          if (!Number.isFinite(n) || n < 0 || n > 210 || Math.trunc(n) !== n) {
            throw new Error(`战车「${name}」的 ${field} 必须是 0～210 的整数`);
          }
        }
      }
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) validateCarLevelLimits(item, depth + 1);
  } else {
    for (const v of Object.values(value)) validateCarLevelLimits(v, depth + 1);
  }
}

function validateEditorValue(value, depth = 0) {
  if (depth > 64) throw new Error('存档嵌套层级超过 64 层');
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (value.length > 1024 * 1024) throw new Error('单个字符串长度超过 1 MB');
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('数值不能是 NaN 或 Infinity');
    if (Math.abs(value) > 9007199254740991) throw new Error('数值超出安全范围，可能导致存档精度损坏');
    return;
  }
  if (value instanceof Uint8Array) return;
  if (Array.isArray(value)) {
    if (value.length > 1000000) throw new Error('数组长度过大');
    for (const item of value) validateEditorValue(item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) validateEditorValue(v, depth + 1);
  }
}

async function loadEditableSave(saveManager) {
  const bytes = await saveManager.getPrimaryBytes();
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, error: '当前还没有可编辑的存档。请先进入游戏完成新手教程并保存一次，或在「存档」弹窗中导入端游 game_save.bin。' };
  }
  const decoded = await decodeSaveContainer(bytes);
  if (!decoded.ok) return { ok: false, error: decoded.error };
  const root = normalizeAMFArrayMaps(normalizeToV2Container(decoded));
  const summary = await inspectSaveBytes(bytes);
  if (!summary.ok || summary.activeRoleCount === 0) {
    return { ok: false, error: '当前存档还没有有效角色，请先进入游戏创建角色并存档，或导入已有存档。' };
  }
  return {
    ok: true,
    root,
    summary,
    sha256: summary.sha256,
    size: bytes.byteLength,
  };
}

function validatePlayerLevelLimits(root) {
  if (!root || typeof root !== 'object' || !Array.isArray(root.localSlots)) return;
  for (let i = 0; i < 8; i++) {
    const slot = root.localSlots[i];
    if (!slot || typeof slot !== 'object' || !slot.data || typeof slot.data !== 'object') continue;
    if (Object.prototype.hasOwnProperty.call(slot.data, 'level') && slot.data.level != null) {
      const stored = Number(slot.data.level);
      if (!Number.isInteger(stored) || stored < 0 || stored > PLAYER_MAX_LEVEL - 1) {
        const displayNo = String(rawIndexToDisplaySlot(i)).padStart(2, '0');
        throw new Error(
          `槽位 ${displayNo} 的人物等级超出合法上限：显示等级必须是 1～${PLAYER_MAX_LEVEL} 级（底层值 0～${PLAYER_MAX_LEVEL - 1}），已拒绝写入以防坏档`,
        );
      }
    }
  }
}

async function commitEditableSave(saveManager, root, { expectedSha256 = null, label = 'modifier' } = {}) {
  const normalized = normalizeAMFArrayMaps(root);
  normalizeCurrencyMirrors(normalized);
  validatePlayerLevelLimits(normalized);
  validateCarLevelLimits(normalized);
  validateEditorValue(normalized);
  const encoded = await encodeSavePayload(normalized);
  return saveManager.saveModifiedBytes(encoded, { expectedSha256, label });
}

function rankRequirement(level) {
  const rank = Math.max(1, level);
  if (level >= 24) return 600000;
  if (level >= 19) return 500000;
  if (level >= 15) return 400000;
  if (level >= 14) return 300000;
  return rank * rank * 500;
}

function cumulativeRankMerit(level, current) {
  let total = 0;
  for (let i = 0; i < level; i++) total += rankRequirement(i);
  return total + current;
}

function applyRankToSlotData(data, rankLevel, currentMerit) {
  const lv = Math.max(0, Math.min(RANK_NAMES.length - 1, Math.trunc(Number(rankLevel) || 0)));
  const max = rankRequirement(lv);
  const merit = Math.max(0, Math.min(max, Math.trunc(Number(currentMerit) || 0)));
  data.rankLevel = lv;
  data.playerRank = RANK_NAMES[lv];
  data.achieve = merit;
  data.allAchieve = cumulativeRankMerit(lv, merit);
}

function getVipRank(data) {
  const nowVip = data && data.vipData && data.vipData.nowVip ? String(data.vipData.nowVip) : '';
  if (/^vipCard_11[1-4]$/.test(nowVip)) return parseInt(nowVip.slice(-1), 10);
  if (nowVip.startsWith('vipCard_1')) {
    const n = parseInt(nowVip.slice(8), 10);
    if (n >= 11 && n <= 14) return n - 10;
  }
  if (/^vipCard_[1-4]$/.test(nowVip)) return parseInt(nowVip.slice(8), 10);
  return 0;
}

function isVipFollowStory(data) {
  return data?.modVipFollowStory !== false;
}

function computeStoryVipRank(data) {
  if (!data || typeof data !== 'object') return 0;
  if (data.modAllLevelsPassed) return 4;
  const cleared = detectClearedLevelIndex(data);
  if (cleared >= 52) return 4;
  if (cleared >= 37) return 3;
  if (cleared >= 30) return 2;
  if (cleared >= 13) return 1;
  return 0;
}

function applyVipRank(data, rank) {
  if (!data.vipData || typeof data.vipData !== 'object') data.vipData = {};
  const vip = data.vipData;
  if (typeof vip.giftGetB !== 'boolean') vip.giftGetB = false;
  if (typeof vip.experienceTime !== 'number') vip.experienceTime = -100;
  const isFollow = rank === 'follow' || Number(rank) < 0;
  data.modVipFollowStory = isFollow;
  const resolved = isFollow ? computeStoryVipRank(data) : Number(rank);
  const r = Math.max(0, Math.min(4, Math.trunc(resolved || 0)));
  if (r <= 0) {
    vip.nowVip = '';
    vip.durationTime = '';
    vip.buffGetB = false;
    vip.buffTime = 0;
    vip.experienceTime = -100;
  } else {
    vip.nowVip = `vipCard_${10 + r}`;
    vip.durationTime = '';
    vip.buffGetB = true;
    vip.buffTime = -100;
    vip.experienceTime = -100;
  }
  data.growVip = r > 0;
  return vip.nowVip;
}

function applySpecialFeatureFlags(data, flagValues, vipRank) {
  for (const [key] of SPECIAL_FEATURE_FLAGS) {
    if (Object.prototype.hasOwnProperty.call(flagValues, key)) {
      data[key] = Boolean(flagValues[key]);
    }
  }
  if (data.modUnlockAll || data.modAllLevelsPassed) {
    data.modUnlockPrologue = true;
  }
  applyVipRank(data, vipRank);
  if (data.challengeTaskData) {
    data.challengeTaskData.readyAt = repairDenseArray(data.challengeTaskData.readyAt);
    data.challengeTaskData.failArr = repairDenseArray(data.challengeTaskData.failArr);
    data.challengeTaskData.taskReadyAt = repairDenseArray(data.challengeTaskData.taskReadyAt);
  }
  if (data.collectTaskData) {
    data.collectTaskData.readyAt = repairDenseArray(data.collectTaskData.readyAt);
    data.collectTaskData.taskReadyAt = repairDenseArray(data.collectTaskData.taskReadyAt);
  }
  if (data.taskData) {
    data.taskData.slotReadyAt = repairDenseArray(data.taskData.slotReadyAt);
    data.taskData.normalCardReadyAt = repairDenseArray(data.taskData.normalCardReadyAt);
  }
  if (data.modNoTaskCooldown) {
    if (data.challengeTaskData) data.challengeTaskData.taskReadyAt = [];
    if (data.collectTaskData) data.collectTaskData.taskReadyAt = [];
    if (data.taskData) data.taskData.slotReadyAt = [0, 0, 0, 0, 0];
  }
  if (data.modNoExtraCooldown) {
    if (data.extraData) data.extraData.cooldownReadyAt = repairDenseArray(data.extraData.cooldownReadyAt).map(() => 0);
    if (data.weekExtraData) {
      for (const item of repairDenseArray(data.weekExtraData.arr)) {
        if (item && typeof item === 'object') item.readyAt = 0;
      }
    }
    if (data.specialExtraData) data.specialExtraData.readyAt = repairDenseArray(data.specialExtraData.readyAt).map(() => 0);
    if (data.challengeTaskData) data.challengeTaskData.taskReadyAt = [];
  }
}

function freeHeartLabel(lv) {
  if (!lv) return '未开始';
  const packName = lv.packName || '自由之心';
  return lv.chapter === '序章' ? `${packName} · 序章 ${lv.name}` : `${packName} · ${lv.chapter} ${lv.section}-${lv.name}`;
}

function detectClearedLevelIndex(data) {
  const scoreObj = data?.newLevelData?.scoreObj;
  const entries = scoreObj && typeof scoreObj === 'object' ? Object.entries(scoreObj) : [];
  let best = -1;
  for (const [k, rawV] of entries) {
    const score = Number(rawV);
    if (!Number.isFinite(score) || score < 0) continue;
    let m = /^p1_[0-3]_(\d+)$/.exec(k);
    if (m) {
      const lv = Number(m[1]);
      if (lv >= 0 && lv < P1_LEVEL_COUNT && lv > best) best = lv;
      continue;
    }
    m = /^p2_[0-3]_(\d+)$/.exec(k);
    if (m) {
      const rawLv = Number(m[1]);
      if (rawLv >= P2_SCORE_OFFSET && rawLv < P2_SCORE_OFFSET + P2_LEVEL_COUNT) {
        const unified = P1_LEVEL_COUNT + (rawLv - P2_SCORE_OFFSET);
        if (unified > best) best = unified;
      }
    }
  }
  if (best >= 0) return best;
  if (data?.newLevelData) {
    const nld = data.newLevelData;
    const p2Lock = Math.trunc(Number(nld.p2?.lockNum || 0));
    if (p2Lock >= 2) {
      const p2Cleared = p2Lock >= P2_LEVEL_COUNT ? P2_LEVEL_COUNT - 1 : p2Lock - 2;
      return P1_LEVEL_COUNT + Math.max(0, Math.min(P2_LEVEL_COUNT - 1, p2Cleared));
    }
    const p1Lock = Math.trunc(Number(nld.p1?.lockNum || 0));
    if (p1Lock >= 2) {
      const p1Cleared = p1Lock >= P1_LEVEL_COUNT ? P1_LEVEL_COUNT - 1 : p1Lock - 2;
      return Math.max(-1, Math.min(P1_LEVEL_COUNT - 1, p1Cleared));
    }
  }
  return -1;
}

function applyStoryProgressToLevel(data, clearedIndex, options = {}) {
  if (!data || typeof data !== 'object') throw new Error('存档数据无效');
  const idx = Number(clearedIndex);
  if (!Number.isInteger(idx) || idx < -1 || idx > STORY_LEVELS.length - 1) {
    throw new Error('未知关卡进度');
  }
  const hasExplicitFollow = Boolean(options && typeof options === 'object' && Object.prototype.hasOwnProperty.call(options, 'followVip'));
  const followVip = hasExplicitFollow ? Boolean(options.followVip) : isVipFollowStory(data);

  if (!data.newLevelData || typeof data.newLevelData !== 'object') {
    data.newLevelData = {
      levelPack: 'p1',
      p1: { levelsMax: P1_LEVEL_COUNT, lockNum: 1 },
      p2: { levelsMax: P2_LEVEL_COUNT, lockNum: 0 },
      scoreObj: {},
    };
  }
  const nld = data.newLevelData;
  if (!nld.p1 || typeof nld.p1 !== 'object') nld.p1 = { levelsMax: P1_LEVEL_COUNT, lockNum: 1 };
  if (!nld.p2 || typeof nld.p2 !== 'object') nld.p2 = { levelsMax: P2_LEVEL_COUNT, lockNum: 0 };
  nld.p1.levelsMax = P1_LEVEL_COUNT;
  nld.p2.levelsMax = P2_LEVEL_COUNT;
  if (!nld.scoreObj || typeof nld.scoreObj !== 'object') nld.scoreObj = {};

  const keptOther = {};
  const byDiff = [new Map(), new Map(), new Map(), new Map()];
  for (const [key, rawV] of Object.entries(nld.scoreObj)) {
    const score = Number(rawV);
    let m = /^p1_(\d+)_(\d+)$/.exec(key);
    if (m) {
      const d = Number(m[1]);
      const lv = Number(m[2]);
      if (d >= 0 && d <= 3 && lv >= 0 && lv < P1_LEVEL_COUNT && Number.isFinite(score) && score >= 0) {
        byDiff[d].set(lv, score);
      }
      continue;
    }
    m = /^p2_(\d+)_(\d+)$/.exec(key);
    if (m) {
      const d = Number(m[1]);
      const rawLv = Number(m[2]);
      if (
        d >= 0 &&
        d <= 3 &&
        rawLv >= P2_SCORE_OFFSET &&
        rawLv < P2_SCORE_OFFSET + P2_LEVEL_COUNT &&
        Number.isFinite(score) &&
        score >= 0
      ) {
        byDiff[d].set(P1_LEVEL_COUNT + (rawLv - P2_SCORE_OFFSET), score);
      }
      continue;
    }
    keptOther[key] = rawV;
  }

  // 四难度共用同一解锁线：普通难度写入 0..idx，同时四难度一律裁掉 > idx 的记录（<= idx 高难度星级原样保留）。
  for (let d = 0; d <= 3; d++) {
    const map = byDiff[d];
    for (const u of [...map.keys()]) {
      if (u > idx) map.delete(u);
    }
  }
  const normalMap = byDiff[0];
  for (let u = 0; u <= idx; u++) {
    if (!normalMap.has(u)) normalMap.set(u, u === 0 ? 1 : 10050);
  }

  const scoreObj = { ...keptOther };
  for (let d = 0; d <= 3; d++) {
    for (const [u, score] of byDiff[d]) {
      scoreObj[storyLevelScoreKey(u, d)] = score;
    }
  }
  nld.scoreObj = scoreObj;

  if (idx < 0) {
    nld.p1.lockNum = 1;
    nld.p2.lockNum = 0;
    nld.levelPack = 'p1';
  } else if (idx < P1_LEVEL_COUNT) {
    nld.p1.lockNum = Math.min(P1_LEVEL_COUNT, idx + 2);
    nld.p2.lockNum = nld.p1.lockNum >= 67 ? 1 : 0;
    nld.levelPack = 'p1';
  } else {
    const p2Cleared = idx - P1_LEVEL_COUNT;
    nld.p1.lockNum = P1_LEVEL_COUNT;
    nld.p2.lockNum = Math.min(P2_LEVEL_COUNT, p2Cleared + 2);
    nld.levelPack = 'p2';
  }

  if (Array.isArray(data.levelsLock)) data.levelsLock = [1, 0, 0, 0, 0];
  data.modUnlockAll = false;
  data.modAllLevelsPassed = false;

  if (followVip) {
    applyVipRank(data, -1);
  } else if (hasExplicitFollow) {
    data.modVipFollowStory = false;
  }

  const label = idx >= 0 && STORY_LEVELS[idx] ? freeHeartLabel(STORY_LEVELS[idx]) : '未开始（仅解锁第一关）';
  return {
    label,
    index: idx,
    p1LockNum: nld.p1.lockNum,
    p2LockNum: nld.p2.lockNum,
    vipFollow: Boolean(data.modVipFollowStory),
    vipRank: getVipRank(data),
  };
}

function countSpecialCard(data, cardName) {
  const arr = repairDenseArray(data?.propsItems?.arr);
  const found = arr.find(x => x && x.name === cardName);
  return found ? Number(found.nowNum || 0) : 0;
}

function adjustSpecialCard(data, cardName, delta) {
  const props = data?.propsItems;
  if (!props || typeof props !== 'object') throw new Error('该存档的道具背包数据不完整');
  props.arr = repairDenseArray(props.arr);
  const idx = props.arr.findIndex(x => x && x.name === cardName);
  const meta =
    cardName === 'research_upgrade_card'
      ? { cnName: '研发升级卡', imgLabel: 'itemsUI/achieve_card_3' }
      : { cnName: '精英副本挑战卡', imgLabel: 'itemsUI/turntable_14' };

  if (delta < 0) {
    if (idx < 0) throw new Error(`该存档目前没有${meta.cnName}`);
    props.arr[idx].nowNum = Number(props.arr[idx].nowNum || 0) + delta;
    if (props.arr[idx].nowNum <= 0) props.arr.splice(idx, 1);
    return countSpecialCard(data, cardName);
  }

  if (idx >= 0) {
    props.arr[idx].nowNum = Number(props.arr[idx].nowNum || 0) + delta;
  } else {
    const max = Number(props.bagMaxNum || 100);
    if (props.arr.length >= max) throw new Error('道具背包已满，请先腾出一个格子');
    const used = new Set(props.arr.map(x => Number(x && x.site)));
    let site = 0;
    while (site < max && used.has(site)) site++;
    props.lastID = Number(props.lastID || 0) + 1;
    props.arr.push({
      addArr: [],
      affixLevel: 0,
      buyDate: '',
      cnName: meta.cnName,
      define: {},
      exploreIndex: -1,
      id: String(props.lastID),
      imgLabel: meta.imgLabel,
      name: cardName,
      newB: true,
      nowNum: delta,
      site,
      type: 'card',
    });
  }
  return countSpecialCard(data, cardName);
}

function findFreeBagSite(group) {
  if (!group || typeof group !== 'object') throw new Error('对应装备背包数据不完整');
  group.arr = repairDenseArray(group.arr);
  const max = Number(group.bagMaxNum || 0);
  if (max > 0 && group.arr.length >= max) throw new Error('对应装备背包已满，请先在游戏内腾出一个格子');
  const used = new Set(group.arr.map(x => Number(x && x.site)));
  const limit = max > 0 ? max : group.arr.length + 10;
  for (let i = 0; i < limit; i++) {
    if (!used.has(i)) return i;
  }
  return group.arr.length;
}

function addCustomCarToSlot(data, carId) {
  const entry = CUSTOM_CARS.find(([id]) => id === carId);
  if (!entry) throw new Error('未知定制战车');
  const [id, name] = entry;
  const group = data.carItems;
  if (!group) throw new Error('车身背包数据不完整');
  const existing = [...repairDenseArray(group.arr), ...repairDenseArray(group.equArr)];
  if (existing.some(x => x && x.baseLabel === id)) {
    throw new Error(`「${name}」已经在该角色存档中，不能重复加入`);
  }
  const site = findFreeBagSite(group);
  group.lastID = Number(group.lastID || 0) + 1;
  group.arr.push({
    affixLevel: 0,
    baseLabel: id,
    buyDate: '',
    cnName: name,
    color: 'white',
    defenceType: 'mixed',
    exploreIndex: -1,
    extraObj: {},
    id: String(group.lastID),
    imgLabel: `car/${id}_items`,
    name: id,
    newB: true,
    site,
    strengthenNum: 0,
    type: 'car',
    upgradeNum: 0,
  });
  return name;
}

function addCustomWeaponToSlot(data, weaponIndex) {
  const entry = CUSTOM_WEAPONS[Number(weaponIndex)];
  if (!entry) throw new Error('未知定制武器');
  const [bag, id, rawName] = entry;
  const name = rawName.replace('（副武器）', '');
  const group = data[bag];
  if (!group) throw new Error('对应武器背包数据不完整');
  const base = `${id}_lv1`;
  const existing = [...repairDenseArray(group.arr), ...repairDenseArray(group.equArr)];
  if (existing.some(x => x && x.baseLabel === base)) {
    throw new Error(`「${name}」已经在该角色存档中，不能重复加入`);
  }
  const site = findFreeBagSite(group);
  group.lastID = Number(group.lastID || 0) + 1;
  group.arr.push({
    add: {},
    addSelf: {},
    baseEnergy: 0,
    baseEnergyRate: 0,
    baseLabel: base,
    buyDate: '',
    chipHole: {},
    cnName: name,
    color: 0,
    define: null,
    dpsHurt: 0,
    exploreIndex: -1,
    holeArr: [],
    id: String(group.lastID),
    imgLabel: `${bag === 'subItems' ? 'sub/' : 'arms/'}${id}_lv1`,
    maxEnergy: 0,
    maxEnergyRate: 0,
    maxHoleNum: 4,
    name,
    newB: true,
    nowEnergy: 0,
    nowHoleNum: 0,
    site,
    strengLevel: 0,
    type: 'arms',
    type2: 'arms',
  });
  return { name, bagLabel: bag === 'subItems' ? '副武器背包' : '主武器背包' };
}

function listEditableCars(data) {
  const g = data?.carItems || {};
  return [...repairDenseArray(g.equArr), ...repairDenseArray(g.arr)].filter(x => x && x.type === 'car' && !x.skinB);
}

function carAffixRange(name, level) {
  const lv = Math.max(1, Math.min(210, Math.trunc(Number(level) || 1)));
  const band = Math.min(20, Math.floor(Math.min(lv, 209) / 10));
  if (name === 'allAdd') return [Number((0.01 + 0.02 * band).toFixed(3)), Number((0.05 + 0.02 * band).toFixed(3))];
  if (['attackAdd', 'subAdd', 'lifeAdd', 'defence_mul', 'life_max'].includes(name)) {
    return [Number((0.06 + 0.04 * band).toFixed(3)), Number((0.1 + 0.04 * band).toFixed(3))];
  }
  const defence = [
    [15, 128], [143, 271], [286, 414], [428, 557], [571, 700], [714, 843], [857, 986],
    [1000, 1128], [1143, 1281], [1286, 1414], [1428, 1557], [1571, 1700], [1714, 1843],
    ...CAR_LATE_DEFENCE,
  ];
  const life = [
    [40, 573], [700, 2440], [2700, 5640], [6033, 10173], [10700, 16040], [16700, 23240],
    [24033, 31773], [32700, 41640], [42700, 52840], [54033, 65373], [66700, 79240],
    [80700, 94440], [96033, 110973],
    ...CAR_LATE_LIFE,
  ];
  return (name === 'defence_max' ? defence : name === 'life_value' ? life : null)?.[band] || null;
}

function applyCarForge(car, { vehicleLevel, quality, armor, affixes }) {
  const vLv = Number(vehicleLevel);
  if (!Number.isInteger(vLv) || vLv < 1 || vLv > 210) throw new Error('战车等级必须是 1～210 的整数');
  const q = CAR_QUALITIES[quality];
  if (!q) throw new Error('战车品质无效');
  if (!CAR_ARMORS[armor]) throw new Error('装甲元素无效');
  if (affixes.length < q[2] || affixes.length > q[3]) {
    throw new Error(`${q[0]}品质必须拥有 ${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`} 条词条`);
  }
  const extra = {};
  const seen = new Set();
  for (const row of affixes) {
    const name = row.name;
    const val = Number(row.value);
    const range = carAffixRange(name, vLv);
    if (!CAR_AFFIXES.some(x => x[0] === name) || seen.has(name)) {
      throw new Error(`战车词条无效或重复：${name}`);
    }
    if (!Number.isFinite(val) || !range || val < range[0] - 1e-9 || val > range[1] + 1e-9) {
      const cn = (CAR_AFFIXES.find(x => x[0] === name) || [name, name])[1];
      throw new Error(`词条「${cn}」必须在 ${range ? `${range[0]} ～ ${range[1]}` : '合法范围'} 之间`);
    }
    seen.add(name);
    extra[name] = Math.round(val * 1000) / 1000;
  }
  car.levelOverride = vLv;
  car.affixLevel = vLv;
  car.color = quality;
  car.defenceType = armor;
  car.extraObj = extra;
  return `${String(car.cnName || car.name || car.baseLabel)}（战车 ${vLv} 级 · ${q[0]}品质 · ${affixes.length} 词条）`;
}

function listEditableChips(data) {
  return repairDenseArray(data?.materialsItems?.arr).filter(x => x && x.type === 'chip');
}

function isPurpleChip(chip) {
  return Boolean(chip && String(chip.name || '').includes('purple_chip'));
}

function chipAffixCap(chip) {
  return isPurpleChip(chip) ? 7 : (CHIP_CAPS[String(chip?.name || '')] || Math.max(1, repairDenseArray(chip?.addArr).length));
}

function purpleGrowthLevel(level) {
  return Math.max(10, Math.min(50, 10 + Math.floor(((level - 90) * 2) / 3)));
}

function chipAllowedNames(chip, level) {
  return isPurpleChip(chip)
    ? PURPLE_COMBAT_AFFIXES
    : CHIP_AFFIXES.map(x => x[0]).filter(n => level >= 50 || !n.endsWith('Add'));
}

function chipConfiguredRange(name, actualLevel) {
  if (['energy_max', 'energy_rate'].includes(name)) {
    if (actualLevel <= 11) return [0.06, 0.1];
    if (actualLevel <= 21) return [0.11, 0.15];
    if (actualLevel <= 31) return [0.16, 0.2];
    if (actualLevel <= 41) return [0.21, 0.25];
    if (actualLevel <= 51) return [0.26, 0.3];
    if (actualLevel <= 61) return [0.31, 0.35];
    if (actualLevel <= 71) return [0.36, 0.4];
    if (actualLevel <= 81) return [0.41, 0.45];
    if (actualLevel <= 91) return [0.46, 0.5];
    if (actualLevel <= 101) return [0.51, 0.55];
    if (actualLevel <= 111) return [0.56, 0.6];
    if (actualLevel <= 121) return [0.61, 0.65];
    if (actualLevel <= 131) return [0.66, 0.7];
    if (actualLevel <= 141) return [0.71, 0.75];
    return [0.71, 0.8];
  }
  if (['allAdd', 'lifeAdd', 'attackAdd', 'subAdd', 'defenceAdd'].includes(name)) {
    if (actualLevel <= 71) return [0.01, 0.03];
    if (actualLevel <= 81) return [0.04, 0.06];
    if (actualLevel <= 91) return [0.07, 0.08];
    if (actualLevel <= 101) return [0.09, 0.1];
    if (actualLevel <= 111) return [0.11, 0.12];
    if (actualLevel <= 131) return [0.13, 0.14];
    if (actualLevel <= 141) return [0.15, 0.16];
    return [0.15, 0.18];
  }
  const rows = CHIP_RANGE_TABLES[name];
  if (!rows) return null;
  const row = rows.find(r => actualLevel < r[0]) || rows[rows.length - 1];
  return [row[1], row[2]];
}

function chipTruncate(value, digits) {
  const scale = 10 ** digits;
  return Math.floor((value + 1e-12) * scale) / scale;
}

function chipStoredEndpoint(value, mode, upper = false) {
  const v = upper ? value - 1e-9 : value;
  if (mode === 'int') return Math.floor(v);
  if (mode === 'per2') return chipTruncate(v, 2);
  if (mode === 'per3') return v >= 100 ? Math.floor(v) : v >= 1 ? chipTruncate(v, 1) : chipTruncate(v, 3);
  return chipTruncate(v, 3);
}

function chipValueRange(name, level) {
  const zeroBased = Math.max(0, Math.trunc(Number(level) || 1) - 1);
  const energy = ['energy_max', 'energy_rate'].includes(name);
  const randomLow = zeroBased <= 1 ? zeroBased + 1 : Math.max(1, zeroBased - 4) + 1;
  const randomHigh = zeroBased <= 1 ? zeroBased + 1 : zeroBased;
  const low = randomLow + (energy ? 0 : 1);
  const high = randomHigh + (energy ? 0 : 1);
  const lowRange = chipConfiguredRange(name, low);
  const highRange = chipConfiguredRange(name, high);
  if (!lowRange || !highRange) return null;
  const mode = CHIP_RANGE_MODES[name] || (energy ? 'per3' : 'raw3');
  return [chipStoredEndpoint(lowRange[0], mode), chipStoredEndpoint(highRange[1], mode, true)];
}

const PLAYER_MAX_LEVEL = 150;
const CHIP_MAX_LEVEL = 156;

const PLAYER_SKILLS = [
  { index: 0, key: 'jump', name: '反重力装置', max: 20 },
  { index: 1, key: 'rocket', name: '火箭推进器', max: 20 },
  { index: 2, key: 'plasma', name: '等离子护盾', max: 20 },
  { index: 3, key: 'change', name: '机甲变形', max: 20 },
  { index: 4, key: 'lighting', name: '卫星闪电炮', max: 20 },
];
const PLAYER_TRAINS = [
  { key: 'attackAdd', name: '射击训练', max: 150 },
  { key: 'subAdd', name: '控制训练', max: 150 },
  { key: 'lifeAdd', name: '耐久（体能）训练', max: 150 },
  { key: 'defenceAdd', name: '防御训练', max: 150 },
  { key: 'allAdd', name: '全能训练', max: 10000000 },
];

// TextWay 5 位字符编码（对齐 decompiled/gamefile/scripts/data/TextWay.as）。
function encodeTextWayCode(str) {
  const s = String(str ?? '');
  let out = '';
  for (const ch of s) {
    out += String(ch.charCodeAt(0)).padStart(5, '0');
  }
  return out;
}

function decodeTextWayCode(code) {
  if (code === null || code === undefined) return '';
  if (typeof code === 'number') return Number.isFinite(code) ? String(Math.trunc(code)) : '';
  const raw = String(code);
  if (!raw) return '';
  // 兼容未编码的纯数字（例如旧数据或外部直接写入的 "5"）。
  if (!/^\d+$/.test(raw) || raw.length % 5 !== 0) return raw;
  let out = '';
  for (let i = 0; i < raw.length; i += 5) {
    const n = parseInt(raw.slice(i, i + 5), 10);
    if (!Number.isFinite(n)) return raw;
    out += String.fromCharCode(n);
  }
  return out;
}

function readPlayerSkillsAndTrains(data) {
  const player =
    data && typeof data === 'object' && data.playerData && typeof data.playerData === 'object'
      ? data.playerData
      : {};
  const skillArr = repairDenseArray(player.skillArr);
  const skills = {};
  for (const meta of PLAYER_SKILLS) {
    const lv = Number(decodeTextWayCode(skillArr[meta.index]));
    skills[meta.key] = Number.isFinite(lv) ? Math.max(0, Math.min(meta.max, Math.trunc(lv))) : 0;
  }
  const trains = {};
  for (const meta of PLAYER_TRAINS) {
    const lv = Number(player[meta.key]?.level);
    trains[meta.key] = Number.isFinite(lv) ? Math.max(0, Math.min(meta.max, Math.trunc(lv))) : 0;
  }
  return { skills, trains };
}

function resolveSkillOrTrainLevel(raw, label, max) {
  if (raw === '' || raw === null || raw === undefined || typeof raw === 'boolean') {
    throw new Error(`${label}等级必须是 0～${max} 的整数`);
  }
  const lv = Number(raw);
  if (!Number.isInteger(lv) || lv < 0 || lv > max) {
    throw new Error(`${label}等级必须是 0～${max} 的整数`);
  }
  return lv;
}

function pickSkillOrTrainInput(source, meta, index) {
  if (Array.isArray(source)) return source[index];
  if (source && typeof source === 'object') {
    if (Object.prototype.hasOwnProperty.call(source, meta.key)) return source[meta.key];
    if (Object.prototype.hasOwnProperty.call(source, meta.index)) return source[meta.index];
  }
  return undefined;
}

function applyPlayerSkillsAndTrains(data, { skills, trains } = {}) {
  if (!data || typeof data !== 'object') throw new Error('存档数据无效');
  const skillLevels = new Map();
  for (const meta of PLAYER_SKILLS) {
    const raw = pickSkillOrTrainInput(skills, meta, meta.index);
    skillLevels.set(meta.key, resolveSkillOrTrainLevel(raw, `技能「${meta.name}」`, meta.max));
  }
  const trainLevels = new Map();
  PLAYER_TRAINS.forEach((meta, index) => {
    const raw = pickSkillOrTrainInput(trains, meta, index);
    trainLevels.set(meta.key, resolveSkillOrTrainLevel(raw, `训练「${meta.name}」`, meta.max));
  });

  if (!data.playerData || typeof data.playerData !== 'object') data.playerData = {};
  const player = data.playerData;
  const existing = repairDenseArray(player.skillArr);
  const skillArr = [];
  for (let i = 0; i < 5; i++) skillArr[i] = existing[i];
  for (const meta of PLAYER_SKILLS) {
    skillArr[meta.index] = encodeTextWayCode(String(skillLevels.get(meta.key)));
  }
  player.skillArr = skillArr;

  for (const meta of PLAYER_TRAINS) {
    const lv = trainLevels.get(meta.key);
    if (!player[meta.key] || typeof player[meta.key] !== 'object') player[meta.key] = {};
    player[meta.key].level = lv;
    player[meta.key]._value = 74 * lv;
  }
  return {
    skills: { ...Object.fromEntries(skillLevels) },
    trains: { ...Object.fromEntries(trainLevels) },
  };
}

function applyChipForge(chip, { level, affixes }) {
  const lv = Number(level);
  if (!Number.isInteger(lv) || lv < 1 || lv > CHIP_MAX_LEVEL) {
    throw new Error(`芯片等级必须是 1～${CHIP_MAX_LEVEL} 的整数（原版满级人物自然产出上限为 156 级）`);
  }
  const cap = chipAffixCap(chip);
  if (affixes.length > cap) throw new Error(`词条数量超过上限（最多 ${cap} 条）`);
  if (isPurpleChip(chip) && affixes.length !== PURPLE_COMBAT_AFFIXES.length) {
    throw new Error('紫色芯片必须保留完整的 7 个固定战斗词条槽位');
  }
  const allowed = chipAllowedNames(chip, lv);
  const seen = new Set();
  const addArr = [];
  for (const row of affixes) {
    const name = row.name;
    const val = Number(row.value);
    if (!allowed.includes(name)) throw new Error(`词条「${name}」在当前芯片或等级下不可用`);
    if (seen.has(name)) throw new Error(`同一芯片不能出现重复词条：${name}`);
    seen.add(name);
    const range = chipValueRange(name, lv);
    if (!Number.isFinite(val) || !range || val < range[0] - 1e-9 || val > range[1] + 1e-9) {
      const cn = (CHIP_AFFIXES.find(x => x[0] === name) || [name, name])[1];
      throw new Error(`词条「${cn}」必须在 ${range ? `${range[0]} ～ ${range[1]}` : '合法范围'} 之间`);
    }
    addArr.push(`${name}:${Math.round(val * 1000) / 1000}`);
  }
  if (isPurpleChip(chip) && PURPLE_COMBAT_AFFIXES.some(n => !seen.has(n))) {
    throw new Error('紫色芯片的 7 个战斗词条类型固定，不允许替换或删除');
  }
  chip.affixLevel = lv - 1;
  chip.addArr = addArr;
  return `${String(chip.cnName || chip.name)}（${lv} 级 · ${addArr.length} 条词条）`;
}

// 战车属性为 0 重 roll + 长小数四舍五入清理（对齐 server/car_affix.go）
function fixZeroCarAffixesInRoot(root) {
  const percentKeys = ['allAdd', 'attackAdd', 'subAdd', 'lifeAdd', 'defence_mul', 'defence_max', 'life_max'];
  const countMap = { white: [0, 0], blue: [2, 4], yellow: [3, 5], orange: [5, 7], green: [7, 7], purple: [7, 7] };
  let rerolled = 0;
  let rounded = 0;

  const roundPct = v => {
    if (v <= 0) return 0;
    const pct = Math.max(1, Math.round(v * 100));
    return pct / 100;
  };
  const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

  for (const slot of root.localSlots || []) {
    if (!slot?.data?.carItems) continue;
    for (const car of listEditableCars(slot.data)) {
      const color = String(car.color || 'white');
      const [minC, maxC] = countMap[color] || [2, 4];
      const extra = car.extraObj && typeof car.extraObj === 'object' ? car.extraObj : null;
      const entries = extra ? Object.entries(extra) : [];
      const allZero = entries.length === 0 || entries.every(([, v]) => !Number(v));

      if (allZero && (entries.length > 0 || minC > 0)) {
        const lv = Math.max(1, Number(car.affixLevel) || (1 + Math.max(0, Number(car.upgradeNum) || 0) * 5));
        car.affixLevel = lv;
        let keys = entries.map(([k]) => k);
        if (!keys.length) {
          const pool = [...percentKeys, 'life_value'].sort(() => Math.random() - 0.5);
          keys = pool.slice(0, Math.min(pool.length, randInt(minC, maxC)));
        }
        const out = {};
        for (const k of keys) {
          if (k === 'life_value') {
            out[k] = randInt(80 * lv, 900 * lv);
          } else {
            const minP = 2 + Math.floor(lv / 2);
            const maxP = Math.max(minP, Math.min(55, 8 + lv * 2));
            out[k] = randInt(minP, maxP) / 100;
          }
        }
        car.extraObj = out;
        rerolled++;
      } else if (extra && entries.length > 0) {
        let changed = false;
        const out = {};
        for (const [k, rawV] of entries) {
          const n = Number(rawV) || 0;
          const nv = percentKeys.includes(k)
            ? roundPct(n)
            : k === 'life_value'
              ? Math.max(0, Math.round(n))
              : Math.round(n * 100) / 100;
          if (Math.abs(n - nv) > 1e-9) changed = true;
          out[k] = nv;
        }
        if (changed) {
          car.extraObj = out;
          rounded++;
        }
      }
    }
  }
  return { rerolled, rounded };
}

function prepareLivenessForSlot(data) {
  if (!data.livenessData || typeof data.livenessData !== 'object') data.livenessData = {};
  const lv = data.livenessData;
  lv.value = 100;
  lv.taskNumArr = [-1, -1, -1, -1, -1, -1, -1];
  lv.giftGetB = [false, false, false, false, false];
  if (!Object.prototype.hasOwnProperty.call(lv, 'firstGetB')) lv.firstGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'newGiftGetB')) lv.newGiftGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'upgradeGiftGetB')) lv.upgradeGiftGetB = false;
  if (!Object.prototype.hasOwnProperty.call(lv, 'boughtArr')) lv.boughtArr = [];
}

function completeActiveTasksForSlot(data) {
  let n = 0;
  const mark = o => {
    if (!o || typeof o !== 'object') return;
    if (String(o.state || '') === 'ing') {
      o.state = 'complete';
      n++;
      if (Object.prototype.hasOwnProperty.call(o, 'completeNum') && Object.prototype.hasOwnProperty.call(o, 'maxNum')) {
        const mx = Number(o.maxNum || o.getAllNum || 0);
        if (Number.isFinite(mx) && mx > 0) o.completeNum = mx;
      }
      if (Object.prototype.hasOwnProperty.call(o, 'targetNum') && Object.prototype.hasOwnProperty.call(o, 'nowNum')) {
        const tn = Number(o.targetNum || 0);
        if (Number.isFinite(tn) && tn > 0) o.nowNum = tn;
      }
    }
  };
  const walk = arr => {
    for (const x of repairDenseArray(arr)) mark(x);
  };
  if (data.taskData) {
    mark(data.taskData.nowTask);
    walk(data.taskData.task5);
  }
  if (data.challengeTaskData) {
    mark(data.challengeTaskData.nowTask);
    walk(data.challengeTaskData.arr);
    if (data.challengeTaskData.challengeFail) data.challengeTaskData.challengeFail = 'no';
  }
  if (data.collectTaskData) {
    mark(data.collectTaskData.nowTask);
    walk(data.collectTaskData.arr);
    if (data.collectTaskData.nowTask?.state === 'complete' && data.collectTaskData.nowTask.targetNum != null) {
      data.collectTaskData.nowNum = Number(data.collectTaskData.nowTask.targetNum || data.collectTaskData.nowNum || 0);
    }
  }
  if (data.weekTaskData) {
    mark(data.weekTaskData.nowTask);
    walk(data.weekTaskData.arr);
    if (data.weekTaskData.nowTask?.state === 'complete' && data.weekTaskData.nowTask.targetNum != null) {
      data.weekTaskData.nowNum = Number(data.weekTaskData.nowTask.targetNum || data.weekTaskData.nowNum || 0);
    }
  }
  return n;
}

function getSortedEditableSlots(root) {
  const out = [];
  for (let displayNo = 1; displayNo <= 8; displayNo++) {
    const rawIdx = displaySlotToRawIndex(displayNo);
    const slot = root?.localSlots?.[rawIdx];
    if (slot && typeof slot === 'object' && slot.data) {
      const lv = Number.isFinite(Number(slot.data.level)) ? Math.floor(Number(slot.data.level)) + 1 : 1;
      out.push({
        rawIndex: rawIdx,
        displaySlot: displayNo,
        playerName: String(slot.data.playerName || '未命名角色').trim() || '未命名角色',
        displayLevel: lv,
        slot,
      });
    }
  }
  return out;
}
// ---- modifier-ui.mjs ----
// M3 官方浏览器版修改器内嵌弹窗 UI（6 标签页简洁深色设计，无 iframe、无 alert/confirm）
// 包含：游玩中强制弹窗退回标题界面护栏 + 每次写入前自动备份保护。


const MOD_STYLE_ID = 'mwt-modifier-ui-styles';

const QUICK_GROUPS = [
  {
    title: '角色基础',
    fields: [
      ['玩家名称', 'playerName', 'text'],
      ['人物等级（1～150 封顶）', 'level', 'level'],
      ['当前经验', 'nowExp', 'number'],
    ],
  },
  {
    title: '军衔与功勋',
    fields: [
      ['军衔（自动联动总功勋）', 'rankLevel', 'rank'],
      ['当前军衔功勋', 'achieve', 'merit'],
    ],
  },
  {
    title: '货币（自动同步防回档字段）',
    fields: [
      ['G 币', 'GCoin', 'number'],
      ['M 币', 'MCoin', 'number'],
    ],
  },
  {
    title: '耐久属性',
    fields: [
      ['基础耐久（进游戏按等级重算）', 'baseLife', 'number'],
      ['车身耐久（进游戏按战车重算）', 'carLife', 'number'],
      ['永久耐久（持久生效）', 'foreverLife', 'number'],
      ['当前耐久', 'nowLife', 'number'],
    ],
  },
  {
    title: '五项训练等级',
    fields: [
      ['全能训练', 'playerData.allAdd.level', 'number'],
      ['射击训练', 'playerData.attackAdd.level', 'number'],
      ['控制训练', 'playerData.subAdd.level', 'number'],
      ['体能训练', 'playerData.lifeAdd.level', 'number'],
      ['防御训练', 'playerData.defenceAdd.level', 'number'],
    ],
  },
  {
    title: '基础进度',
    fields: [
      ['当前难度', 'nowDifficult', 'number'],
      ['当前关卡', 'nowGameLevel', 'number'],
      ['教程状态', 'tutorial', 'number'],
    ],
  },
];

const SKILL_UI_ORDER = ['jump', 'rocket', 'plasma', 'lighting', 'change'];

function renderSkillTrainCard(d) {
  const { skills, trains } = readPlayerSkillsAndTrains(d);
  const skillMetaByKey = new Map(PLAYER_SKILLS.map(meta => [meta.key, meta]));
  const skillInputs = SKILL_UI_ORDER.map(key => {
    const meta = skillMetaByKey.get(key);
    if (!meta) return '';
    return `<label class="mwt-mod-field"><span>${modEscapeHtml(meta.name)}</span><input class="mwt-mod-input" type="number" min="0" max="${meta.max}" step="1" data-skill-level data-skill-key="${meta.key}" data-skill-index="${meta.index}" value="${Number(skills[meta.key] ?? 0)}"></label>`;
  }).join('');
  const trainInputs = PLAYER_TRAINS.map(meta => (
    `<label class="mwt-mod-field"><span>${modEscapeHtml(meta.name)}</span><input class="mwt-mod-input" type="number" min="0" max="${meta.max}" step="1" data-train-level data-train-key="${meta.key}" value="${Number(trains[meta.key] ?? 0)}"></label>`
  )).join('');
  return `
    <div class="mwt-mod-card" id="mwt-mod-skill-train-card">
      <h3>自定义技能等级与人物训练（测试用）</h3>
      <div class="mwt-mod-muted">技能等级 0～20；射击/控制/耐久/防御训练 0～150；全能训练 0～10000000。保存时会同步写入训练等级与 _value = 74 × 等级。</div>
      <div class="mwt-mod-grid">
        <div>
          <div class="mwt-mod-muted">人物技能（输入框与存档 skillArr 索引严格对应）</div>
          <div class="mwt-mod-grid">${skillInputs}</div>
        </div>
        <div>
          <div class="mwt-mod-muted">人物训练（等级与加成值联动）</div>
          <div class="mwt-mod-grid">${trainInputs}</div>
        </div>
      </div>
      <div class="mwt-mod-row">
        <button type="button" class="mwt-mod-btn" data-mod-action="skill-train-fill-max">一键满级（5技能20级 + 4常规训练150级）</button>
        <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-skill-train">保存技能与训练（自动备份）</button>
      </div>
    </div>
  `;
}

function modEscapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function modPathParts(path) {
  return String(path || '').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
}

function modGetPath(obj, path) {
  let cur = obj;
  for (const part of modPathParts(path)) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

function modSetPath(obj, path, value) {
  const parts = modPathParts(path);
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function modFlattenFields(value, prefix = '', out = []) {
  if (out.length >= 2000) return out;
  if (value === null || value === undefined || typeof value !== 'object') {
    out.push({ path: prefix, type: value === null ? 'null' : typeof value, value });
    return out;
  }
  if (value instanceof Uint8Array) {
    out.push({ path: prefix, type: 'bytes', value: `[${value.byteLength} bytes]` });
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length && out.length < 2000; i++) {
      modFlattenFields(value[i], `${prefix}[${i}]`, out);
    }
    return out;
  }
  for (const k of Object.keys(value).sort()) {
    if (out.length >= 2000) break;
    modFlattenFields(value[k], prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

function injectModifierStyles() {
  if (document.getElementById(MOD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MOD_STYLE_ID;
  style.textContent = `
    .mwt-mod-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10050;
      background: rgba(6, 10, 16, 0.8);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 14px;
      font: 14px/1.5 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      color: #d6e2ec;
    }
    .mwt-mod-backdrop[hidden] { display: none; }
    .mwt-mod-dialog {
      width: min(980px, 100%);
      max-height: min(90dvh, 860px);
      display: flex;
      flex-direction: column;
      background: #101924;
      border: 1px solid #30465e;
      border-radius: 10px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.7);
      overflow: hidden;
    }
    .mwt-mod-gate {
      width: min(500px, 100%);
      background: #121c29;
      border: 1px solid #ff9d50;
      border-radius: 10px;
      padding: 20px 22px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .mwt-mod-gate h2 { margin: 0; font-size: 17px; color: #ffbe85; }
    .mwt-mod-gate p { margin: 0; font-size: 13.5px; color: #c7d6e3; }
    .mwt-mod-header {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 12px 16px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-mod-header h2 {
      margin: 0;
      font-size: 16px;
      color: #fff;
      white-space: nowrap;
    }
    .mwt-mod-header h2 b { color: #ff9d50; }
    .mwt-mod-slot-select {
      flex: 1 1 240px;
      min-width: 190px;
      max-width: 380px;
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid #3c5670;
      background: #0b131d;
      color: #fff;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-header-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-left: auto;
    }
    .mwt-mod-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      padding: 10px 16px;
      background: #0d1620;
      border-bottom: 1px solid #223447;
    }
    .mwt-mod-tab {
      background: #192534;
      color: #a9bfd2;
      border: 1px solid #2c4157;
      border-radius: 6px;
      padding: 6px 12px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-tab:hover { border-color: #ff9d50; color: #fff; }
    .mwt-mod-tab.is-active {
      background: #2b3f54;
      border-color: #ff9d50;
      color: #ffbd85;
      font-weight: 700;
    }
    .mwt-mod-body {
      padding: 14px 16px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .mwt-mod-toast {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      border: 1px solid #35526f;
      background: #162434;
      color: #cde3f7;
    }
    .mwt-mod-toast[hidden] { display: none; }
    .mwt-mod-toast[data-tone="ok"] {
      background: rgba(34, 153, 84, 0.16);
      border-color: #2ecc71;
      color: #b7f5cf;
    }
    .mwt-mod-toast[data-tone="warn"] {
      background: rgba(243, 156, 18, 0.16);
      border-color: #f39c12;
      color: #ffe2ad;
    }
    .mwt-mod-toast[data-tone="error"] {
      background: rgba(231, 76, 60, 0.18);
      border-color: #e74c3c;
      color: #ffc5bf;
    }
    .mwt-mod-panel[hidden] { display: none; }
    .mwt-mod-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 12px;
    }
    .mwt-mod-card {
      background: #141f2d;
      border: 1px solid #26384c;
      border-radius: 8px;
      padding: 13px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mwt-mod-card[hidden] { display: none; }
    .mwt-mod-card h3 {
      margin: 0;
      font-size: 14px;
      color: #ffbe85;
    }
    .mwt-mod-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
      color: #9bb1c4;
    }
    .mwt-mod-input, .mwt-mod-select, .mwt-mod-textarea {
      width: 100%;
      padding: 7px 9px;
      border-radius: 6px;
      border: 1px solid #324a62;
      background: #0b131d;
      color: #eef5fb;
      font: inherit;
      font-size: 13px;
    }
    .mwt-mod-input:focus, .mwt-mod-select:focus, .mwt-mod-textarea:focus {
      outline: none;
      border-color: #ff9d50;
    }
    .mwt-mod-textarea {
      min-height: 360px;
      font: 12px/1.45 Consolas, ui-monospace, monospace;
      resize: vertical;
    }
    .mwt-mod-btn {
      background: #243242;
      color: #fff;
      border: 1px solid #425a74;
      padding: 7px 13px;
      border-radius: 6px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      white-space: nowrap;
    }
    .mwt-mod-btn:hover:not(:disabled) { border-color: #ff9d50; background: #2c3d50; }
    .mwt-mod-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mwt-mod-btn.is-primary {
      background: #d9752b;
      border-color: #ff9d50;
      font-weight: 700;
    }
    .mwt-mod-btn.is-primary:hover:not(:disabled) { background: #e88337; }
    .mwt-mod-btn.is-danger {
      background: #3b2024;
      border-color: #8c3d44;
      color: #ffb8bd;
    }
    .mwt-mod-btn.is-sm { padding: 4px 9px; font-size: 12px; }
    .mwt-mod-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mwt-mod-checks {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 8px;
    }
    .mwt-mod-check {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 11px;
      border-radius: 7px;
      background: #0e1620;
      border: 1px solid #26394d;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-mod-check input { width: 16px; height: 16px; accent-color: #ff9d50; margin: 0; }
    .mwt-mod-radios {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }
    .mwt-mod-radio {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #26394d;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-mod-radio input { accent-color: #ff9d50; margin: 0; }
    .mwt-mod-affix-row {
      display: grid;
      grid-template-columns: minmax(180px, 1.2fr) 120px minmax(150px, 1fr) 68px;
      gap: 8px;
      align-items: center;
      padding: 6px 8px;
      border-radius: 6px;
      background: #0e1620;
      border: 1px solid #24364a;
    }
    @media (max-width: 680px) {
      .mwt-mod-affix-row { grid-template-columns: 1fr 1fr; }
    }
    .mwt-mod-purple-box {
      padding: 9px 12px;
      border-radius: 7px;
      background: rgba(139, 92, 246, 0.14);
      border: 1px solid #8b5cf6;
      color: #ddd6fe;
      font-size: 12.5px;
    }
    .mwt-mod-table-wrap {
      max-height: 360px;
      overflow: auto;
      border: 1px solid #26384c;
      border-radius: 7px;
    }
    .mwt-mod-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
      background: #0d1520;
    }
    .mwt-mod-table th, .mwt-mod-table td {
      padding: 7px 9px;
      border-bottom: 1px solid #1d2d3f;
      text-align: left;
    }
    .mwt-mod-table th {
      position: sticky;
      top: 0;
      background: #152232;
      color: #ffbe85;
    }
    .mwt-mod-muted { font-size: 12px; color: #8fa3b4; }
    .mwt-mod-tip {
      padding: 9px 11px;
      border-radius: 6px;
      background: rgba(255, 157, 80, 0.12);
      border-left: 3px solid #ff9d50;
      color: #ffd7b5;
      font-size: 12.5px;
    }
  `;
  document.head.append(style);
}

function mountModifierUI({ button, saveManager, isInGameSession, resetToTitleScreen } = {}) {
  injectModifierStyles();

  if (button) {
    button.disabled = false;
    button.title = '打开浏览器版官方存档修改器（修改前自动备份）';
  }

  // 1. 进入过存档后再点修改器时的重置画面提醒弹窗
  const gateBackdrop = document.createElement('div');
  gateBackdrop.id = 'mwt-modifier-gate';
  gateBackdrop.className = 'mwt-mod-backdrop';
  gateBackdrop.hidden = true;
  gateBackdrop.innerHTML = `
    <div class="mwt-mod-gate" role="alertdialog" aria-modal="true" aria-label="修改器安全提示">
      <h2>打开修改器前需要重新载入主题界面</h2>
      <p>检测到本轮游戏已经进入过存档。为彻底清理游戏内存残留、防止大厅或关卡里的旧数据覆盖你的修改结果，打开修改器前需要先<strong>重新载入主题界面</strong>（约 1 秒，不刷新整个网页）。</p>
      <div class="mwt-mod-tip">提醒：如果你当前还停在大厅界面或刚打完关卡尚未保存，请先点「取消」回游戏点一次保存；如果你已经退回到了主题界面，直接点下方按钮重新载入即可。</div>
      <div class="mwt-mod-row">
        <button type="button" class="mwt-mod-btn is-primary" data-gate-action="confirm">重新载入主题界面并打开修改器</button>
        <button type="button" class="mwt-mod-btn" data-gate-action="cancel">取消</button>
      </div>
    </div>
  `;
  document.body.append(gateBackdrop);

  // 2. 正式修改器 6 标签页弹窗
  const backdrop = document.createElement('div');
  backdrop.id = 'mwt-modifier-modal';
  backdrop.className = 'mwt-mod-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="mwt-mod-dialog" role="dialog" aria-modal="true" aria-label="官方存档修改器">
      <div class="mwt-mod-header">
        <h2>官方修改器 <b>· 免后台直改</b></h2>
        <select id="mwt-mod-slot" class="mwt-mod-slot-select"></select>
        <div class="mwt-mod-header-actions">
          <button type="button" class="mwt-mod-btn" data-mod-action="backup-now">立即备份</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-all">保存修改（自动备份）</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="close">关闭 (Esc)</button>
        </div>
      </div>
      <div class="mwt-mod-tabs" role="tablist">
        <button type="button" class="mwt-mod-tab is-active" data-mod-tab="basic">常用基础</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="features">开关与剧情</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="items">道具与定制</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="carForge">战车改造</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="chipForge">芯片洗练</button>
        <button type="button" class="mwt-mod-tab" data-mod-tab="advanced">高阶与测试</button>
      </div>
      <div class="mwt-mod-body">
        <div id="mwt-mod-toast" class="mwt-mod-toast" hidden></div>
        <div id="mwt-mod-empty" class="mwt-mod-card" hidden></div>

        <section id="mwt-mod-tab-basic" class="mwt-mod-panel"></section>
        <section id="mwt-mod-tab-features" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-items" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-carForge" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-chipForge" class="mwt-mod-panel" hidden></section>
        <section id="mwt-mod-tab-advanced" class="mwt-mod-panel" hidden></section>
      </div>
    </div>
  `;
  document.body.append(backdrop);

  const slotSelectEl = backdrop.querySelector('#mwt-mod-slot');
  const toastEl = backdrop.querySelector('#mwt-mod-toast');
  const emptyEl = backdrop.querySelector('#mwt-mod-empty');
  const panels = {
    basic: backdrop.querySelector('#mwt-mod-tab-basic'),
    features: backdrop.querySelector('#mwt-mod-tab-features'),
    items: backdrop.querySelector('#mwt-mod-tab-items'),
    carForge: backdrop.querySelector('#mwt-mod-tab-carForge'),
    chipForge: backdrop.querySelector('#mwt-mod-tab-chipForge'),
    advanced: backdrop.querySelector('#mwt-mod-tab-advanced'),
  };

  let activeTab = 'basic';
  let rootData = null;
  let loadedSha = null;
  let selectedRawIndex = -1;
  let selectedCarIdx = 0;
  let selectedChipIdx = 0;
  let itemQuery = '';
  let fieldQuery = '';
  let dirty = false;
  let featuresDirty = false;
  let carForgeDirty = false;
  let chipForgeDirty = false;
  let jsonDirty = false;

  function showToast(msg, tone = 'ok') {
    toastEl.dataset.tone = tone;
    toastEl.textContent = msg;
    toastEl.hidden = false;
  }

  function clearToast() {
    toastEl.hidden = true;
    toastEl.textContent = '';
  }

  function currentSlotData() {
    if (!rootData || selectedRawIndex < 0) return null;
    return rootData.localSlots?.[selectedRawIndex]?.data || null;
  }

  function switchTab(name) {
    activeTab = name;
    for (const btn of backdrop.querySelectorAll('.mwt-mod-tab')) {
      btn.classList.toggle('is-active', btn.dataset.modTab === name);
    }
    for (const [k, el] of Object.entries(panels)) {
      el.hidden = !rootData || k !== name;
    }
  }

  function renderSlotSelector() {
    const slots = getSortedEditableSlots(rootData);
    slotSelectEl.innerHTML = slots
      .map(s => {
        const no = String(s.displaySlot).padStart(2, '0');
        return `<option value="${s.rawIndex}">槽位 ${no} · ${modEscapeHtml(s.playerName)} · Lv.${s.displayLevel}</option>`;
      })
      .join('');
    if (!slots.some(s => s.rawIndex === selectedRawIndex)) {
      selectedRawIndex = slots[0]?.rawIndex ?? -1;
    }
    if (selectedRawIndex >= 0) slotSelectEl.value = String(selectedRawIndex);
  }

  function renderBasicTab() {
    const d = currentSlotData();
    if (!d) return;
    const cards = QUICK_GROUPS.map(group => {
      const fieldsHtml = group.fields
        .map(([label, path, type]) => {
          if (type === 'rank') {
            const curRank = Math.max(0, Math.min(RANK_NAMES.length - 1, Number(modGetPath(d, path)) || 0));
            const opts = RANK_NAMES.map(
              (n, i) => `<option value="${i}"${i === curRank ? ' selected' : ''}>${i + 1}. ${modEscapeHtml(n)}</option>`,
            ).join('');
            return `<label class="mwt-mod-field"><span>${modEscapeHtml(label)}</span><select class="mwt-mod-select" data-basic-path="${path}" data-basic-type="rank">${opts}</select></label>`;
          }
          const rawVal = modGetPath(d, path);
          const dispVal = type === 'level' ? Math.max(1, Math.min(PLAYER_MAX_LEVEL, (Number(rawVal) || 0) + 1)) : rawVal ?? '';
          const inputType = type === 'text' ? 'text' : 'number';
          const step = type === 'level' || type === 'merit' ? '1' : 'any';
          const trainMatch = /^playerData\.(allAdd|attackAdd|subAdd|lifeAdd|defenceAdd)\.level$/.exec(path);
          const trainMeta = trainMatch ? PLAYER_TRAINS.find(meta => meta.key === trainMatch[1]) : null;
          const extraAttrs = type === 'level'
            ? ` min="1" max="${PLAYER_MAX_LEVEL}"`
            : trainMeta
              ? ` min="0" max="${trainMeta.max}"`
              : '';
          return `<label class="mwt-mod-field"><span>${modEscapeHtml(label)}</span><input class="mwt-mod-input" type="${inputType}" step="${step}"${extraAttrs} data-basic-path="${path}" data-basic-type="${type}" value="${modEscapeHtml(dispVal)}"></label>`;
        })
        .join('');
      return `<div class="mwt-mod-card"><h3>${modEscapeHtml(group.title)}</h3>${fieldsHtml}</div>`;
    });
    panels.basic.innerHTML = `<div class="mwt-mod-grid">${cards.join('')}</div>${renderSkillTrainCard(d)}`;
  }

  function renderFeaturesTab() {
    const d = currentSlotData();
    if (!d) return;
    const checksHtml = SPECIAL_FEATURE_FLAGS.map(([key, label]) => {
      const checked =
        key === 'disableAutoCollectLifePer' || key === 'autoCollectLifePerInAuto'
          ? d[key] !== false
          : Boolean(d[key]);
      return `<label class="mwt-mod-check"><input type="checkbox" data-flag-key="${key}"${checked ? ' checked' : ''}><span>${modEscapeHtml(label)}</span></label>`;
    }).join('');

    const vipFollow = isVipFollowStory(d);
    const curVip = getVipRank(d);
    const storyVip = computeStoryVipRank(d);
    const vipLabels = ['无 VIP', '青铜', '白银', '黄金', '钻石'];
    const vipHtml =
      `<label class="mwt-mod-radio"><input type="radio" name="mwtModVip" value="-1"${vipFollow ? ' checked' : ''}><span>跟随关卡（当前：${vipLabels[storyVip]}）</span></label>` +
      vipLabels
        .map(
          (lb, i) =>
            `<label class="mwt-mod-radio"><input type="radio" name="mwtModVip" value="${i}"${!vipFollow && curVip === i ? ' checked' : ''}><span>${lb}</span></label>`,
        )
        .join('');

    const cleared = detectClearedLevelIndex(d);
    let storyOpts = `<option value="-1"${cleared < 0 ? ' selected' : ''}>未开始（仅解锁第一关）</option>`;
    let curGroup = null;
    for (const lv of STORY_LEVELS) {
      const groupLabel = `${lv.packName} · ${lv.chapter}`;
      if (groupLabel !== curGroup) {
        if (curGroup !== null) storyOpts += '</optgroup>';
        curGroup = groupLabel;
        storyOpts += `<optgroup label="${modEscapeHtml(groupLabel)}">`;
      }
      storyOpts += `<option value="${lv.index}"${cleared === lv.index ? ' selected' : ''}>${modEscapeHtml(freeHeartLabel(lv))}</option>`;
    }
    if (curGroup !== null) storyOpts += '</optgroup>';

    panels.features.innerHTML = `
      <div class="mwt-mod-card">
        <h3>战斗与功能开关（仅作用于当前选中槽位）</h3>
        <div class="mwt-mod-checks">${checksHtml}</div>
      </div>
      <div class="mwt-mod-card">
        <h3>VIP 等级（永久离线生效）</h3>
        <div class="mwt-mod-radios">${vipHtml}</div>
        <div class="mwt-mod-muted">「跟随关卡」按游戏原版剧情节点自动解锁 VIP（自由之心 2-7 青铜 / 4-9 白银 / 5-7 黄金 / 7-10 钻石；「所有关卡通关」自动钻石）；选择右侧 5 项则固定为指定 VIP。</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-features">保存开关与 VIP（自动备份）</button>
        </div>
      </div>
      <div id="mwt-mod-story-card" class="mwt-mod-card">
        <h3>剧情进度精准跳关（自由之心 70 关 + 月球危机 101 关）</h3>
        <div id="mwt-mod-story-override" class="mwt-mod-tip" hidden>⚠️ 当前已勾选「关卡全解锁 / 所有关卡通关」，保存开关后将直接覆盖下方精准剧情进度（并一并解锁序章）。如需精准跳关，请先取消勾选这两项。</div>
        <div class="mwt-mod-muted">本游戏 4 个难度共用同一条解锁线：选择普通难度已通关到哪一关后，该关及之前记为通关、下一关解锁、后续四难度同步锁定（高难度星级请进游戏挑战或直接勾选上方「所有关卡通关」）。</div>
        <div class="mwt-mod-row">
          <select id="mwt-mod-story" class="mwt-mod-select" style="flex:1 1 320px">${storyOpts}</select>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="save-story">应用剧情进度（自动备份）</button>
        </div>
      </div>
    `;
    syncFeaturesOverrideState();
  }

  function syncFeaturesOverrideState() {
    const container = panels.features;
    if (!container) return;
    const unlockAllCb = container.querySelector('[data-flag-key="modUnlockAll"]');
    const passAllCb = container.querySelector('[data-flag-key="modAllLevelsPassed"]');
    const overridden = Boolean(unlockAllCb?.checked || passAllCb?.checked);
    const banner = container.querySelector('#mwt-mod-story-override');
    const storySel = container.querySelector('#mwt-mod-story');
    const saveBtn = container.querySelector('[data-mod-action="save-story"]');
    const storyCard = container.querySelector('#mwt-mod-story-card');
    const prologueCb = container.querySelector('[data-flag-key="modUnlockPrologue"]');
    if (banner) banner.hidden = !overridden;
    if (storySel) storySel.disabled = overridden;
    if (saveBtn) saveBtn.disabled = overridden;
    if (storyCard) storyCard.style.opacity = overridden ? '0.58' : '1';
    if (prologueCb) {
      if (overridden) {
        prologueCb.checked = true;
        prologueCb.disabled = true;
      } else {
        prologueCb.disabled = false;
      }
    }
  }

  function renderItemsTab() {
    const d = currentSlotData();
    if (!d) return;
    const researchCnt = countSpecialCard(d, 'research_upgrade_card');
    const eliteCnt = countSpecialCard(d, 'elite_challenge_card');
    const carOpts = CUSTOM_CARS.map(([id, name]) => `<option value="${id}">${modEscapeHtml(name)}</option>`).join('');
    const weaponOpts = CUSTOM_WEAPONS.map(([, , name], i) => `<option value="${i}">${modEscapeHtml(name)}</option>`).join('');

    const rows = [];
    for (const group of ['materialsItems', 'propsItems']) {
      const arr = repairDenseArray(d[group]?.arr);
      arr.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const hay = `${item.cnName || ''} ${item.name || ''} ${item.type || ''}`.toLowerCase();
        if (itemQuery && !hay.includes(itemQuery.toLowerCase())) return;
        rows.push(`
          <tr>
            <td>${modEscapeHtml(item.cnName || '')}</td>
            <td><code>${modEscapeHtml(item.name || '')}</code></td>
            <td>${modEscapeHtml(item.type || '')}</td>
            <td><input class="mwt-mod-input" style="width:110px;padding:4px 7px" type="number" step="1" data-item-group="${group}" data-item-idx="${idx}" value="${Number(item.nowNum ?? 0)}"></td>
            <td>${item.affixLevel != null ? Number(item.affixLevel) + 1 : '—'}</td>
          </tr>
        `);
      });
    }

    panels.items.innerHTML = `
      <div class="mwt-mod-grid">
        <div class="mwt-mod-card">
          <h3>特殊卡快捷增减（立即自动备份保存）</h3>
          <div class="mwt-mod-row">
            <span>研发升级卡：<strong>${researchCnt}</strong> 张</span>
            <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="card-delta" data-card="research_upgrade_card" data-delta="1">+1 张</button>
            <button type="button" class="mwt-mod-btn is-sm" data-mod-action="card-delta" data-card="research_upgrade_card" data-delta="-1">-1 张</button>
          </div>
          <div class="mwt-mod-row">
            <span>精英副本挑战卡：<strong>${eliteCnt}</strong> 张</span>
            <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="card-delta" data-card="elite_challenge_card" data-delta="1">+1 张</button>
            <button type="button" class="mwt-mod-btn is-sm" data-mod-action="card-delta" data-card="elite_challenge_card" data-delta="-1">-1 张</button>
          </div>
        </div>
        <div class="mwt-mod-card">
          <h3>定制战车 & 定制武器发放（自动备份）</h3>
          <div class="mwt-mod-row">
            <select id="mwt-mod-custom-car" class="mwt-mod-select" style="flex:1 1 180px">${carOpts}</select>
            <button type="button" class="mwt-mod-btn is-primary" data-mod-action="add-custom-car">发进车身背包</button>
          </div>
          <div class="mwt-mod-row">
            <select id="mwt-mod-custom-weapon" class="mwt-mod-select" style="flex:1 1 180px">${weaponOpts}</select>
            <button type="button" class="mwt-mod-btn is-primary" data-mod-action="add-custom-weapon">发进武器背包</button>
          </div>
        </div>
      </div>
      <div class="mwt-mod-card">
        <h3>材料与道具背包数量编辑</h3>
        <div class="mwt-mod-row">
          <input id="mwt-mod-item-filter" class="mwt-mod-input" style="max-width:340px" placeholder="搜索中文名、内部名或类型…" value="${modEscapeHtml(itemQuery)}">
          <span class="mwt-mod-muted">修改下方数量后，点右上角「保存修改（自动备份）」生效</span>
        </div>
        <div class="mwt-mod-table-wrap">
          <table class="mwt-mod-table">
            <thead><tr><th>中文名</th><th>内部名</th><th>类型</th><th>数量</th><th>等级</th></tr></thead>
            <tbody>${rows.length ? rows.join('') : '<tr><td colspan="5" style="text-align:center;color:#7f95a9">没有匹配的材料或道具</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderCarForgeRowHtml(name, value, equipLevel) {
    const range = carAffixRange(name, equipLevel) || [0, 0];
    const opts = CAR_AFFIXES.map(
      ([k, cn]) => `<option value="${k}"${k === name ? ' selected' : ''}>${modEscapeHtml(cn)}</option>`,
    ).join('');
    return `
      <div class="mwt-mod-affix-row" data-car-affix-row>
        <select class="mwt-mod-select" data-car-affix-name>${opts}</select>
        <input class="mwt-mod-input" type="number" min="${range[0]}" max="${range[1]}" step="0.001" data-car-affix-val value="${Number(value)}">
        <span class="mwt-mod-muted" data-car-affix-range>允许 ${range[0]} ～ ${range[1]}</span>
        <button type="button" class="mwt-mod-btn is-sm is-danger" data-mod-action="car-del-affix">删除</button>
      </div>
    `;
  }

  function syncCarForgeUiState() {
    const levelInput = panels.carForge.querySelector('#mwt-car-vehicle-lv');
    const qualitySel = panels.carForge.querySelector('#mwt-car-quality');
    const countEl = panels.carForge.querySelector('#mwt-car-affix-count');
    const addBtn = panels.carForge.querySelector('[data-mod-action="car-add-affix"]');
    if (!levelInput || !qualitySel) return;
    const lv = Number(levelInput.value) || 1;
    const q = CAR_QUALITIES[qualitySel.value] || CAR_QUALITIES.white;
    const rows = [...panels.carForge.querySelectorAll('[data-car-affix-row]')];
    const selects = rows.map(r => r.querySelector('[data-car-affix-name]'));
    selects.forEach(sel => {
      const used = new Set(selects.filter(x => x !== sel).map(x => x.value));
      [...sel.options].forEach(o => { o.disabled = used.has(o.value); });
    });
    rows.forEach(row => {
      const n = row.querySelector('[data-car-affix-name]').value;
      const valInput = row.querySelector('[data-car-affix-val]');
      const r = carAffixRange(n, lv);
      row.querySelector('[data-car-affix-range]').textContent = r ? `允许 ${r[0]} ～ ${r[1]}` : '不可用';
      if (valInput && r) {
        valInput.min = String(r[0]);
        valInput.max = String(r[1]);
      }
    });
    if (countEl) {
      countEl.textContent = `当前词条 ${rows.length} 条（${q[0]}品质合法范围：${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`} 条，基础倍率 ×${q[1]}）`;
    }
    if (addBtn) addBtn.disabled = rows.length >= q[3];
  }

  function renderCarForgeTab() {
    const d = currentSlotData();
    if (!d) return;
    const cars = listEditableCars(d);
    if (!cars.length) {
      panels.carForge.innerHTML = '<div class="mwt-mod-card"><h3>战车改造</h3><div class="mwt-mod-muted">当前槽位没有可编辑的战车。</div></div>';
      return;
    }
    if (selectedCarIdx >= cars.length) selectedCarIdx = 0;
    const car = cars[selectedCarIdx];
    const carOpts = cars
      .map((c, i) => {
        const qName = CAR_QUALITIES[c.color]?.[0] || c.color || '未知';
        const showLv = Math.max(1, Math.min(210, Number(c.levelOverride || c.affixLevel || 1)));
        return `<option value="${i}"${i === selectedCarIdx ? ' selected' : ''}>${modEscapeHtml(c.cnName || c.name || c.baseLabel || '战车')} · ${qName} · 战车 ${showLv} 级</option>`;
      })
      .join('');
    const vehicleLv = Math.max(1, Math.min(210, Number(car.levelOverride || car.affixLevel || 1)));
    const qOpts = Object.entries(CAR_QUALITIES)
      .map(([k, q]) => `<option value="${k}"${k === String(car.color || 'white') ? ' selected' : ''}>${q[0]}（倍率 ×${q[1]}，词条 ${q[2] === q[3] ? q[2] : `${q[2]}～${q[3]}`}）</option>`)
      .join('');
    const armorOpts = Object.entries(CAR_ARMORS)
      .map(([k, n]) => `<option value="${k}"${k === String(car.defenceType || 'mixed') ? ' selected' : ''}>${n}</option>`)
      .join('');
    const entries = Object.entries(car.extraObj || {}).filter(
      ([n, v]) => CAR_AFFIXES.some(x => x[0] === n) && Number.isFinite(Number(v)),
    );

    panels.carForge.innerHTML = `
      <div class="mwt-mod-card">
        <h3>战车改造（战车等级上限 210，词条档位与战车等级同步绑定）</h3>
        <div class="mwt-mod-row">
          <label class="mwt-mod-field" style="flex:1 1 320px"><span>选择战车（含已装备与背包）</span><select id="mwt-car-select" class="mwt-mod-select">${carOpts}</select></label>
        </div>
        <div class="mwt-mod-grid">
          <label class="mwt-mod-field"><span>战车等级（1～210，同步绑定词条等级）</span><input id="mwt-car-vehicle-lv" class="mwt-mod-input" type="number" min="1" max="210" step="1" value="${vehicleLv}"></label>
          <label class="mwt-mod-field"><span>品质</span><select id="mwt-car-quality" class="mwt-mod-select">${qOpts}</select></label>
          <label class="mwt-mod-field"><span>装甲元素</span><select id="mwt-car-armor" class="mwt-mod-select">${armorOpts}</select></label>
        </div>
        <div id="mwt-car-affix-count" class="mwt-mod-muted"></div>
        <div id="mwt-car-affix-list" style="display:flex;flex-direction:column;gap:6px">${entries.map(([n, v]) => renderCarForgeRowHtml(n, v, vehicleLv)).join('')}</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="car-add-affix">增加词条</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="car-fill-max">一键填充当前等级最大值</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="car-save">保存战车改造（自动备份）</button>
        </div>
      </div>
    `;
    syncCarForgeUiState();
  }

  function renderChipForgeRowHtml(chip, name, value, level) {
    const allowed = chipAllowedNames(chip, level);
    const range = chipValueRange(name, level) || [0, 0];
    const opts = allowed
      .map(n => {
        const cn = (CHIP_AFFIXES.find(x => x[0] === n) || [n, n])[1];
        return `<option value="${n}"${n === name ? ' selected' : ''}>${modEscapeHtml(cn)}</option>`;
      })
      .join('');
    const purple = isPurpleChip(chip);
    return `
      <div class="mwt-mod-affix-row" data-chip-affix-row>
        <select class="mwt-mod-select" data-chip-affix-name${purple ? ' disabled' : ''}>${opts}</select>
        <input class="mwt-mod-input" type="number" min="${range[0]}" max="${range[1]}" step="0.001" data-chip-affix-val value="${Number(value)}">
        <span class="mwt-mod-muted" data-chip-affix-range>允许 ${range[0]} ～ ${range[1]}</span>
        <button type="button" class="mwt-mod-btn is-sm is-danger" data-mod-action="chip-del-affix"${purple ? ' disabled' : ''}>删除</button>
      </div>
    `;
  }

  function syncChipForgeUiState() {
    const d = currentSlotData();
    const chips = d ? listEditableChips(d) : [];
    const chip = chips[selectedChipIdx];
    const lvInput = panels.chipForge.querySelector('#mwt-chip-lv');
    if (!chip || !lvInput) return;
    const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Number(lvInput.value) || 1));
    const cap = chipAffixCap(chip);
    const rows = [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')];
    const selects = rows.map(r => r.querySelector('[data-chip-affix-name]'));
    selects.forEach(sel => {
      const used = new Set(selects.filter(x => x !== sel).map(x => x.value));
      [...sel.options].forEach(o => { o.disabled = used.has(o.value); });
    });
    rows.forEach(row => {
      const n = row.querySelector('[data-chip-affix-name]').value;
      const valInput = row.querySelector('[data-chip-affix-val]');
      const r = chipValueRange(n, lv);
      row.querySelector('[data-chip-affix-range]').textContent = r ? `允许 ${r[0]} ～ ${r[1]}` : '当前等级不可用';
      if (valInput && r) {
        valInput.min = String(r[0]);
        valInput.max = String(r[1]);
      }
    });
    const growthEl = panels.chipForge.querySelector('#mwt-chip-growth');
    if (growthEl) growthEl.textContent = `紫色芯片成长共鸣（固定）：成长等级 ${purpleGrowthLevel(lv)}（随芯片等级自动计算，不可更改）`;
    const countEl = panels.chipForge.querySelector('#mwt-chip-count');
    if (countEl) countEl.textContent = `当前词条 ${rows.length} / ${cap} 条（上限由芯片颜色决定，不可重复）`;
    const addBtn = panels.chipForge.querySelector('[data-mod-action="chip-add-affix"]');
    if (addBtn) addBtn.disabled = isPurpleChip(chip) || rows.length >= cap;
  }

  function renderChipForgeTab() {
    const d = currentSlotData();
    if (!d) return;
    const chips = listEditableChips(d);
    if (!chips.length) {
      panels.chipForge.innerHTML = '<div class="mwt-mod-card"><h3>芯片洗练</h3><div class="mwt-mod-muted">当前材料背包中没有芯片。</div></div>';
      return;
    }
    if (selectedChipIdx >= chips.length) selectedChipIdx = 0;
    const chip = chips[selectedChipIdx];
    const chipOpts = chips
      .map((c, i) => `<option value="${i}"${i === selectedChipIdx ? ' selected' : ''}>${modEscapeHtml(c.cnName || c.name || '芯片')} · ${Number(c.affixLevel || 0) + 1} 级 · ${repairDenseArray(c.addArr).length} 词条</option>`)
      .join('');
    const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Number(chip.affixLevel || 0) + 1));
    const cap = chipAffixCap(chip);
    const entries = repairDenseArray(chip.addArr)
      .map(s => {
        const parts = String(s).split(':');
        return { name: parts[0], value: Number(parts.slice(1).join(':')) };
      })
      .filter(x => x.name && Number.isFinite(x.value))
      .slice(0, cap);

    panels.chipForge.innerHTML = `
      <div class="mwt-mod-card">
        <h3>芯片洗练（严格按原版 AdditionalDefine.as 校验；146 级起词条满档，150 级紫芯片共鸣满级）</h3>
        <div class="mwt-mod-grid">
          <label class="mwt-mod-field"><span>选择材料背包中的芯片</span><select id="mwt-chip-select" class="mwt-mod-select">${chipOpts}</select></label>
          <label class="mwt-mod-field"><span>芯片等级（1～${CHIP_MAX_LEVEL}）</span><input id="mwt-chip-lv" class="mwt-mod-input" type="number" min="1" max="${CHIP_MAX_LEVEL}" step="1" value="${lv}"></label>
        </div>
        <div id="mwt-chip-count" class="mwt-mod-muted"></div>
        ${isPurpleChip(chip) ? `<div id="mwt-chip-growth" class="mwt-mod-purple-box"></div>` : ''}
        <div id="mwt-chip-affix-list" style="display:flex;flex-direction:column;gap:6px">${entries.map(e => renderChipForgeRowHtml(chip, e.name, e.value, lv)).join('')}</div>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="chip-add-affix">增加词条</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="chip-fill-max">一键填充当前等级最大值</button>
          <button type="button" class="mwt-mod-btn is-primary" data-mod-action="chip-save">保存芯片洗练（自动备份）</button>
        </div>
      </div>
    `;
    syncChipForgeUiState();
  }

  function renderAdvancedTab() {
    const d = currentSlotData();
    if (!d) return;
    const allFields = modFlattenFields(d);
    const filtered = allFields
      .filter(r => !fieldQuery || r.path.toLowerCase().includes(fieldQuery.toLowerCase()) || String(r.value).toLowerCase().includes(fieldQuery.toLowerCase()))
      .slice(0, 300);

    const rowsHtml = filtered
      .map(r => {
        const disabled = r.type === 'bytes' ? ' disabled' : '';
        return `
          <tr>
            <td><code>${modEscapeHtml(r.path)}</code></td>
            <td>${r.type}</td>
            <td><input class="mwt-mod-input" style="padding:4px 7px" data-field-path="${modEscapeHtml(r.path)}" data-field-type="${r.type}" value="${modEscapeHtml(r.value ?? '')}"${disabled}></td>
          </tr>
        `;
      })
      .join('');

    panels.advanced.innerHTML = `
      <div class="mwt-mod-card">
        <h3>修复与开发者测试工具（每次执行前均自动备份）</h3>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn" data-mod-action="fix-zero-cars">修复战车 0 属性 / 清理长小数</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="prep-liveness">测试：生成 100 活跃度未领奖状态</button>
          <button type="button" class="mwt-mod-btn" data-mod-action="complete-tasks">测试：将进行中任务标为完成</button>
        </div>
        <div class="mwt-mod-muted">提示：后两项用于开发者测试任务与活跃奖励领取后的刷新逻辑；普通游玩一般不需要点击。</div>
      </div>
      <div class="mwt-mod-card">
        <h3>全部字段搜索（显示前 ${filtered.length} / ${allFields.length} 项）</h3>
        <input id="mwt-mod-field-filter" class="mwt-mod-input" style="max-width:360px" placeholder="搜索字段路径或值，如 MCoin、level、green_chip…" value="${modEscapeHtml(fieldQuery)}">
        <div class="mwt-mod-table-wrap">
          <table class="mwt-mod-table">
            <thead><tr><th>字段路径</th><th>类型</th><th>当前值</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
      <div class="mwt-mod-card">
        <h3>原始 JSON 编辑（高阶）</h3>
        <div class="mwt-mod-row">
          <button type="button" class="mwt-mod-btn is-sm" data-mod-action="format-json">格式化 JSON</button>
          <button type="button" class="mwt-mod-btn is-sm is-primary" data-mod-action="apply-json">应用并保存 JSON（自动备份）</button>
        </div>
        <textarea id="mwt-mod-json" class="mwt-mod-textarea" spellcheck="false">${modEscapeHtml(JSON.stringify(d, null, 2))}</textarea>
      </div>
    `;
  }

  function renderAllTabs() {
    if (!rootData) {
      emptyEl.hidden = false;
      for (const el of Object.values(panels)) el.hidden = true;
      return;
    }
    renderSlotSelector();
    if (selectedRawIndex < 0) {
      emptyEl.hidden = false;
      for (const el of Object.values(panels)) el.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    renderBasicTab();
    renderFeaturesTab();
    renderItemsTab();
    renderCarForgeTab();
    renderChipForgeTab();
    renderAdvancedTab();
    switchTab(activeTab);
  }

  async function reloadData(keepRawIndex = -1) {
    dirty = false;
    featuresDirty = false;
    carForgeDirty = false;
    chipForgeDirty = false;
    jsonDirty = false;
    const res = await loadEditableSave(saveManager);
    if (!res.ok) {
      rootData = null;
      loadedSha = null;
      selectedRawIndex = -1;
      slotSelectEl.innerHTML = '<option>暂无可编辑角色</option>';
      emptyEl.innerHTML = `<h3>当前暂无可编辑存档</h3><div class="mwt-mod-muted">${modEscapeHtml(res.error)}</div>`;
      renderAllTabs();
      return false;
    }
    rootData = res.root;
    loadedSha = res.sha256;
    if (keepRawIndex >= 0) selectedRawIndex = keepRawIndex;
    dirty = false;
    renderAllTabs();
    return true;
  }

  async function persistCurrentRoot(label, okMsg) {
    const res = await commitEditableSave(saveManager, rootData, {
      expectedSha256: loadedSha,
      label,
    });
    if (!res.ok) {
      showToast(`保存失败：${res.error}`, 'error');
      return false;
    }
    loadedSha = res.sha256;
    dirty = false;
    const bkNote = res.backupCreated ? '（已自动存入「修改前自动保护」备份）' : '';
    showToast(`${okMsg}${bkNote} — 关掉本弹窗后，直接点主题界面的「读取存档」即可载入新进度。`, 'ok');
    await reloadData(selectedRawIndex);
    return true;
  }

  async function openModifierDirectly() {
    clearToast();
    backdrop.hidden = false;
    await reloadData(selectedRawIndex);
  }

  async function requestOpen() {
    const inGame = typeof isInGameSession === 'function' ? Boolean(isInGameSession()) : false;
    if (inGame) {
      gateBackdrop.hidden = false;
      return;
    }
    await openModifierDirectly();
  }

  function close() {
    backdrop.hidden = true;
  }

  if (button) {
    button.addEventListener('click', () => {
      requestOpen();
    });
  }

  gateBackdrop.addEventListener('click', async event => {
    const btn = event.target.closest('[data-gate-action]');
    if (!btn) {
      if (event.target === gateBackdrop) gateBackdrop.hidden = true;
      return;
    }
    if (btn.dataset.gateAction === 'cancel') {
      gateBackdrop.hidden = true;
      return;
    }
    if (btn.dataset.gateAction === 'confirm') {
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = '正在重新载入主题界面…';
      try {
        if (typeof resetToTitleScreen === 'function') {
          await resetToTitleScreen();
        }
        gateBackdrop.hidden = true;
        await openModifierDirectly();
      } catch (err) {
        gateBackdrop.hidden = true;
        await openModifierDirectly();
        showToast(`重新载入主题界面时遇到提示：${err?.message || err}`, 'warn');
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    }
  });

  slotSelectEl.addEventListener('change', () => {
    selectedRawIndex = Number(slotSelectEl.value);
    selectedCarIdx = 0;
    selectedChipIdx = 0;
    featuresDirty = false;
    carForgeDirty = false;
    chipForgeDirty = false;
    jsonDirty = false;
    renderAllTabs();
  });

  backdrop.addEventListener('change', event => {
    const t = event.target;
    if (!(t instanceof HTMLElement)) return;
    const d = currentSlotData();
    if (!d) return;

    if (t.matches('[data-flag-key="modUnlockAll"], [data-flag-key="modAllLevelsPassed"]')) {
      syncFeaturesOverrideState();
      featuresDirty = true;
      dirty = true;
      return;
    }

    if (t.matches('[data-flag-key]') || t.matches('input[name="mwtModVip"]')) {
      featuresDirty = true;
      dirty = true;
      return;
    }

    if (t.id === 'mwt-mod-json') {
      jsonDirty = true;
      dirty = true;
      return;
    }

    if (t.matches('[data-basic-path]')) {
      const path = t.dataset.basicPath;
      const type = t.dataset.basicType;
      try {
        if (type === 'rank') {
          applyRankToSlotData(d, Number(t.value), d.achieve);
          dirty = true;
          renderBasicTab();
        } else if (type === 'merit') {
          applyRankToSlotData(d, d.rankLevel, Number(t.value));
          dirty = true;
          renderBasicTab();
        } else if (type === 'level') {
          const lv = Number(t.value);
          if (!Number.isInteger(lv) || lv < 1 || lv > PLAYER_MAX_LEVEL) {
            t.value = String(Math.max(1, Math.min(PLAYER_MAX_LEVEL, (Number(d.level) || 0) + 1)));
            throw new Error(`人物等级必须在 1～${PLAYER_MAX_LEVEL} 级之间（已封顶防坏档）`);
          }
          d.level = lv - 1;
          dirty = true;
        } else if (type === 'number') {
          const trainMatch = /^playerData\.(allAdd|attackAdd|subAdd|lifeAdd|defenceAdd)\.level$/.exec(path);
          if (trainMatch) {
            const meta = PLAYER_TRAINS.find(item => item.key === trainMatch[1]);
            const raw = String(t.value).trim();
            if (raw === '') throw new Error(`请填写「${meta.name}」等级`);
            const parsed = Number(raw);
            if (!Number.isFinite(parsed)) throw new Error('请输入有效数字');
            const lv = Math.max(0, Math.min(meta.max, Math.trunc(parsed)));
            if (lv !== parsed) {
              t.value = String(lv);
              showToast(`${meta.name}等级已限制在 0～${meta.max} 级范围内。`, 'warn');
            }
            if (!d.playerData || typeof d.playerData !== 'object') d.playerData = {};
            if (!d.playerData[trainMatch[1]] || typeof d.playerData[trainMatch[1]] !== 'object') {
              d.playerData[trainMatch[1]] = {};
            }
            d.playerData[trainMatch[1]].level = lv;
            d.playerData[trainMatch[1]]._value = 74 * lv;
            dirty = true;
          } else {
            const n = Number(t.value);
            if (!Number.isFinite(n)) throw new Error('请输入有效数字');
            modSetPath(d, path, n);
            dirty = true;
          }
        } else {
          modSetPath(d, path, String(t.value));
          dirty = true;
        }
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        if (jsonEl) jsonEl.value = JSON.stringify(d, null, 2);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    if (t.matches('[data-item-group]')) {
      const group = t.dataset.itemGroup;
      const idx = Number(t.dataset.itemIdx);
      const n = Number(t.value);
      if (Number.isFinite(n) && d[group]?.arr?.[idx]) {
        d[group].arr[idx].nowNum = Math.max(0, Math.trunc(n));
        dirty = true;
      }
      return;
    }

    if (t.id === 'mwt-car-select') {
      selectedCarIdx = Number(t.value) || 0;
      renderCarForgeTab();
      return;
    }
    if (
      t.id === 'mwt-car-vehicle-lv' ||
      t.id === 'mwt-car-quality' ||
      t.id === 'mwt-car-armor' ||
      t.matches('[data-car-affix-name]') ||
      t.matches('[data-car-affix-val]')
    ) {
      carForgeDirty = true;
      dirty = true;
      const lvInput = panels.carForge.querySelector('#mwt-car-vehicle-lv');
      if (t.id === 'mwt-car-vehicle-lv' && lvInput) {
        const rawLv = Number(lvInput.value);
        const clampedLv = Number.isFinite(rawLv) ? Math.max(1, Math.min(210, Math.trunc(rawLv))) : 1;
        if (String(clampedLv) !== String(lvInput.value)) {
          lvInput.value = String(clampedLv);
          showToast('战车等级已限制在 1～210 级范围内。', 'warn');
        }
      }
      if (t.id === 'mwt-car-vehicle-lv' || t.id === 'mwt-car-quality' || t.matches('[data-car-affix-name]')) {
        syncCarForgeUiState();
      }
      const curLv = Math.max(1, Math.min(210, Math.trunc(Number(lvInput?.value) || 1)));
      const targetRows = t.matches('[data-car-affix-val]')
        ? [t.closest('[data-car-affix-row]')].filter(Boolean)
        : (t.id === 'mwt-car-vehicle-lv' || t.matches('[data-car-affix-name]')
          ? [...panels.carForge.querySelectorAll('[data-car-affix-row]')]
          : []);
      let clampedCount = 0;
      for (const row of targetRows) {
        const name = row.querySelector('[data-car-affix-name]')?.value;
        const valInput = row.querySelector('[data-car-affix-val]');
        const r = name ? carAffixRange(name, curLv) : null;
        if (!valInput || !r) continue;
        const rawVal = Number(valInput.value);
        const clamped = !Number.isFinite(rawVal) || valInput.value === ''
          ? r[0]
          : Math.max(r[0], Math.min(r[1], Math.round(rawVal * 1000) / 1000));
        if (!Number.isFinite(rawVal) || valInput.value === '' || Math.abs(clamped - rawVal) > 1e-9) {
          valInput.value = String(clamped);
          clampedCount++;
        }
      }
      if (clampedCount > 0) {
        showToast(`已有 ${clampedCount} 条战车词条超出当前等级合法范围，已自动修正到允许上下限内。`, 'warn');
      }
      return;
    }

    if (t.id === 'mwt-chip-select') {
      selectedChipIdx = Number(t.value) || 0;
      renderChipForgeTab();
      return;
    }
    if (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]') || t.matches('[data-chip-affix-val]')) {
      chipForgeDirty = true;
      dirty = true;
      const lvInput = panels.chipForge.querySelector('#mwt-chip-lv');
      if (t.id === 'mwt-chip-lv' && lvInput) {
        const rawLv = Number(lvInput.value);
        const clampedLv = Number.isFinite(rawLv) ? Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(rawLv))) : 1;
        if (String(clampedLv) !== String(lvInput.value)) {
          lvInput.value = String(clampedLv);
          showToast(`芯片等级已限制在 1～${CHIP_MAX_LEVEL} 级范围内。`, 'warn');
        }
      }
      if (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]')) {
        syncChipForgeUiState();
      }
      const curLv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(Number(lvInput?.value) || 1)));
      const targetRows = t.matches('[data-chip-affix-val]')
        ? [t.closest('[data-chip-affix-row]')].filter(Boolean)
        : (t.id === 'mwt-chip-lv' || t.matches('[data-chip-affix-name]')
          ? [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')]
          : []);
      let clampedCount = 0;
      for (const row of targetRows) {
        const name = row.querySelector('[data-chip-affix-name]')?.value;
        const valInput = row.querySelector('[data-chip-affix-val]');
        const r = name ? chipValueRange(name, curLv) : null;
        if (!valInput || !r) continue;
        const rawVal = Number(valInput.value);
        const clamped = !Number.isFinite(rawVal) || valInput.value === ''
          ? r[0]
          : Math.max(r[0], Math.min(r[1], Math.round(rawVal * 1000) / 1000));
        if (!Number.isFinite(rawVal) || valInput.value === '' || Math.abs(clamped - rawVal) > 1e-9) {
          valInput.value = String(clamped);
          clampedCount++;
        }
      }
      if (clampedCount > 0) {
        showToast(`已有 ${clampedCount} 条芯片词条超出当前等级合法范围，已自动修正到允许上下限内。`, 'warn');
      }
      return;
    }

    if (t.matches('[data-field-path]')) {
      const path = t.dataset.fieldPath;
      const ftype = t.dataset.fieldType;
      try {
        let val = t.value;
        if (ftype === 'number') {
          val = Number(t.value);
          if (!Number.isFinite(val)) throw new Error('请输入有效数字');
        } else if (ftype === 'boolean') {
          val = t.value === 'true';
        }
        modSetPath(d, path, val);
        dirty = true;
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        if (jsonEl) jsonEl.value = JSON.stringify(d, null, 2);
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  backdrop.addEventListener('input', event => {
    const t = event.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.id === 'mwt-mod-item-filter') {
      itemQuery = t.value;
      renderItemsTab();
      const input = panels.items.querySelector('#mwt-mod-item-filter');
      if (input) { input.focus(); input.setSelectionRange(itemQuery.length, itemQuery.length); }
    } else if (t.id === 'mwt-mod-field-filter') {
      fieldQuery = t.value;
      renderAdvancedTab();
      const input = panels.advanced.querySelector('#mwt-mod-field-filter');
      if (input) { input.focus(); input.setSelectionRange(fieldQuery.length, fieldQuery.length); }
    } else if (t.id === 'mwt-mod-json') {
      jsonDirty = true;
      dirty = true;
    } else if (t.matches('[data-basic-path][data-basic-type="level"]')) {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > PLAYER_MAX_LEVEL) t.value = String(PLAYER_MAX_LEVEL);
    } else if (t.id === 'mwt-car-vehicle-lv') {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > 210) {
        t.value = '210';
        syncCarForgeUiState();
      }
    } else if (t.matches('[data-car-affix-val]')) {
      const row = t.closest('[data-car-affix-row]');
      const name = row?.querySelector('[data-car-affix-name]')?.value;
      const lv = Math.max(1, Math.min(210, Math.trunc(Number(panels.carForge.querySelector('#mwt-car-vehicle-lv')?.value) || 1)));
      const r = name ? carAffixRange(name, lv) : null;
      const v = Number(t.value);
      if (r && Number.isFinite(v) && v > r[1]) t.value = String(r[1]);
    } else if (t.id === 'mwt-chip-lv') {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > CHIP_MAX_LEVEL) {
        t.value = String(CHIP_MAX_LEVEL);
        syncChipForgeUiState();
      }
    } else if (t.matches('[data-skill-level]')) {
      const v = Number(t.value);
      const meta = PLAYER_SKILLS.find(item => item.index === Number(t.dataset.skillIndex));
      if (meta && Number.isFinite(v) && v > meta.max) {
        t.value = String(meta.max);
        showToast(`${meta.name}等级上限为 ${meta.max} 级，已自动封顶。`, 'warn');
      }
    } else if (t.matches('[data-train-level]')) {
      const v = Number(t.value);
      const meta = PLAYER_TRAINS.find(item => item.key === t.dataset.trainKey);
      if (meta && Number.isFinite(v) && v > meta.max) {
        t.value = String(meta.max);
        showToast(`${meta.name}等级上限为 ${meta.max} 级，已自动封顶。`, 'warn');
      }
    } else if (t.matches('[data-chip-affix-val]')) {
      const row = t.closest('[data-chip-affix-row]');
      const name = row?.querySelector('[data-chip-affix-name]')?.value;
      const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(Number(panels.chipForge.querySelector('#mwt-chip-lv')?.value) || 1)));
      const r = name ? chipValueRange(name, lv) : null;
      const v = Number(t.value);
      if (r && Number.isFinite(v) && v > r[1]) t.value = String(r[1]);
    }
  });

  backdrop.addEventListener('click', async event => {
    if (event.target === backdrop) {
      close();
      return;
    }
    const tabBtn = event.target.closest('[data-mod-tab]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.modTab);
      return;
    }
    const btn = event.target.closest('[data-mod-action]');
    if (!btn) return;
    const action = btn.dataset.modAction;

    if (action === 'close') {
      close();
      return;
    }
    if (action === 'backup-now') {
      const res = await saveManager.createBackup('manual');
      if (res.ok) showToast('已立刻创建一份手动备份到备份保险箱。', 'ok');
      else showToast(res.error || '备份失败', 'warn');
      return;
    }

    const d = currentSlotData();
    if (!d) {
      showToast('当前没有可编辑的有效角色存档。', 'warn');
      return;
    }

    const syncFeaturesFormToData = (slotData, { excludeStoryOverrides = false } = {}) => {
      const cbs = panels.features.querySelectorAll('[data-flag-key]');
      if (!cbs.length) return;
      const flags = {};
      for (const cb of cbs) {
        const key = cb.dataset.flagKey;
        if (excludeStoryOverrides && (key === 'modUnlockAll' || key === 'modAllLevelsPassed')) continue;
        flags[key] = Boolean(cb.checked);
      }
      const vipChecked = panels.features.querySelector('input[name="mwtModVip"]:checked');
      const vipVal = vipChecked ? Number(vipChecked.value) : 0;
      if (excludeStoryOverrides) {
        // 应用剧情进度会主动清除 modUnlockAll / modAllLevelsPassed，避免旧覆盖标记反向强制解锁序章。
        const prevUnlockAll = slotData.modUnlockAll;
        const prevPassAll = slotData.modAllLevelsPassed;
        slotData.modUnlockAll = false;
        slotData.modAllLevelsPassed = false;
        applySpecialFeatureFlags(slotData, flags, vipVal);
        slotData.modUnlockAll = prevUnlockAll;
        slotData.modAllLevelsPassed = prevPassAll;
      } else {
        applySpecialFeatureFlags(slotData, flags, vipVal);
      }
    };

    const applyCarForgeFormToData = slotData => {
      const cars = listEditableCars(slotData);
      const car = cars[selectedCarIdx];
      if (!car) throw new Error('所选战车不存在');
      const affixes = [...panels.carForge.querySelectorAll('[data-car-affix-row]')].map(r => ({
        name: r.querySelector('[data-car-affix-name]').value,
        value: Number(r.querySelector('[data-car-affix-val]').value),
      }));
      return applyCarForge(car, {
        vehicleLevel: Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value),
        quality: panels.carForge.querySelector('#mwt-car-quality').value,
        armor: panels.carForge.querySelector('#mwt-car-armor').value,
        affixes,
      });
    };

    const applyChipForgeFormToData = slotData => {
      const chips = listEditableChips(slotData);
      const chip = chips[selectedChipIdx];
      if (!chip) throw new Error('所选芯片不存在');
      const affixes = [...panels.chipForge.querySelectorAll('[data-chip-affix-row]')].map(r => ({
        name: r.querySelector('[data-chip-affix-name]').value,
        value: Number(r.querySelector('[data-chip-affix-val]').value),
      }));
      return applyChipForge(chip, {
        level: Number(panels.chipForge.querySelector('#mwt-chip-lv').value),
        affixes,
      });
    };

    const applyRawJsonFormToData = () => {
      const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
      const parsed = JSON.parse(jsonEl.value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('角色数据根节点必须是 JSON 对象');
      }
      rootData.localSlots[selectedRawIndex].data = parsed;
      return parsed;
    };

    try {
      if (action === 'save-all') {
        if (activeTab === 'advanced' && jsonDirty) {
          applyRawJsonFormToData();
          await persistCurrentRoot('raw-json', '已应用并保存原始 JSON 修改');
        } else {
          if (featuresDirty) syncFeaturesFormToData(d);
          if (carForgeDirty) {
            const cars = listEditableCars(d);
            if (cars[selectedCarIdx]) applyCarForgeFormToData(d);
          }
          if (chipForgeDirty) {
            const chips = listEditableChips(d);
            if (chips[selectedChipIdx]) applyChipForgeFormToData(d);
          }
          await persistCurrentRoot('basic', '已保存当前修改（含基础数值、开关与 VIP 及已改动项）');
        }
      } else if (action === 'save-features') {
        syncFeaturesFormToData(d);
        await persistCurrentRoot('features', '已保存功能开关与 VIP 设置');
      } else if (action === 'save-story') {
        if (featuresDirty) syncFeaturesFormToData(d, { excludeStoryOverrides: true });
        const levelIdx = Number(panels.features.querySelector('#mwt-mod-story')?.value);
        const vipChecked = panels.features.querySelector('input[name="mwtModVip"]:checked');
        const followVip = vipChecked ? Number(vipChecked.value) < 0 : isVipFollowStory(d);
        const res = applyStoryProgressToLevel(d, levelIdx, { followVip });
        if (!followVip && vipChecked) applyVipRank(d, Number(vipChecked.value));
        const vipNames = ['无 VIP', '青铜', '白银', '黄金', '钻石'];
        const vipSuffix = res.vipFollow ? `，VIP 已随关卡同步为「${vipNames[res.vipRank] || '无 VIP'}」` : '';
        await persistCurrentRoot('story', `剧情进度已设为「${res.label}」${vipSuffix}`);
      } else if (action === 'skill-train-fill-max') {
        for (const meta of PLAYER_SKILLS) {
          const input = panels.basic.querySelector(`[data-skill-index="${meta.index}"]`);
          if (input) input.value = String(meta.max);
        }
        for (const meta of PLAYER_TRAINS) {
          const input = panels.basic.querySelector(`[data-train-key="${meta.key}"]`);
          if (!input) continue;
          if (meta.key === 'allAdd') {
            const cur = String(input.value ?? '').trim();
            if (cur === '' || !Number.isFinite(Number(cur))) input.value = '150';
          } else {
            input.value = String(meta.max);
          }
        }
        showToast('已填入 5 项技能 20 级 + 4 项常规训练 150 级（全能训练保持原值，为空时填 150），请点击「保存技能与训练（自动备份）」生效。', 'ok');
      } else if (action === 'save-skill-train') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const skills = {};
        for (const meta of PLAYER_SKILLS) {
          const input = panels.basic.querySelector(`[data-skill-index="${meta.index}"]`);
          const raw = String(input?.value ?? '').trim();
          if (raw === '') throw new Error(`请填写「${meta.name}」等级（0～${meta.max}）`);
          skills[meta.key] = Number(raw);
        }
        const trains = {};
        for (const meta of PLAYER_TRAINS) {
          const input = panels.basic.querySelector(`[data-train-key="${meta.key}"]`);
          const raw = String(input?.value ?? '').trim();
          if (raw === '') throw new Error(`请填写「${meta.name}」等级（0～${meta.max}）`);
          trains[meta.key] = Number(raw);
        }
        applyPlayerSkillsAndTrains(d, { skills, trains });
        await persistCurrentRoot('skill-train', '已保存技能等级与人物训练（训练加成 _value = 74 × 等级已同步）');
      } else if (action === 'card-delta') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const cardName = btn.dataset.card;
        const delta = Number(btn.dataset.delta);
        const now = adjustSpecialCard(d, cardName, delta);
        const label = cardName === 'research_upgrade_card' ? '研发升级卡' : '精英副本挑战卡';
        await persistCurrentRoot('special-card', `${delta > 0 ? '已发放' : '已移除'} 1 张${label}（当前 ${now} 张）`);
      } else if (action === 'add-custom-car') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const sel = panels.items.querySelector('#mwt-mod-custom-car');
        const name = addCustomCarToSlot(d, sel.value);
        await persistCurrentRoot('custom-car', `已将定制战车「${name}」加入车身背包`);
      } else if (action === 'add-custom-weapon') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const sel = panels.items.querySelector('#mwt-mod-custom-weapon');
        const info = addCustomWeaponToSlot(d, sel.value);
        await persistCurrentRoot('custom-weapon', `已将定制武器「${info.name}」加入${info.bagLabel}`);
      } else if (action === 'car-del-affix') {
        carForgeDirty = true;
        dirty = true;
        btn.closest('[data-car-affix-row]')?.remove();
        syncCarForgeUiState();
      } else if (action === 'car-add-affix') {
        const list = panels.carForge.querySelector('#mwt-car-affix-list');
        const rows = [...list.querySelectorAll('[data-car-affix-row]')];
        const q = CAR_QUALITIES[panels.carForge.querySelector('#mwt-car-quality').value] || CAR_QUALITIES.white;
        if (rows.length >= q[3]) return;
        const used = new Set(rows.map(r => r.querySelector('[data-car-affix-name]').value));
        const nextName = CAR_AFFIXES.map(x => x[0]).find(n => !used.has(n));
        if (!nextName) return;
        const lv = Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value) || 1;
        const range = carAffixRange(nextName, lv) || [0, 0];
        list.insertAdjacentHTML('beforeend', renderCarForgeRowHtml(nextName, range[0], lv));
        carForgeDirty = true;
        dirty = true;
        syncCarForgeUiState();
      } else if (action === 'car-fill-max') {
        const lv = Number(panels.carForge.querySelector('#mwt-car-vehicle-lv').value);
        if (!Number.isInteger(lv) || lv < 1 || lv > 210) throw new Error('战车等级必须是 1～210 的整数');
        let cnt = 0;
        for (const row of panels.carForge.querySelectorAll('[data-car-affix-row]')) {
          const n = row.querySelector('[data-car-affix-name]').value;
          const r = carAffixRange(n, lv);
          if (r) {
            row.querySelector('[data-car-affix-val]').value = String(r[1]);
            cnt++;
          }
        }
        carForgeDirty = true;
        dirty = true;
        showToast(`已按战车 ${lv} 级上限填充 ${cnt} 条词条，请确认后点击「保存战车改造」。`, 'ok');
      } else if (action === 'car-save') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const desc = applyCarForgeFormToData(d);
        await persistCurrentRoot('car-forge', `战车改造已保存：${desc}`);
      } else if (action === 'chip-del-affix') {
        chipForgeDirty = true;
        dirty = true;
        btn.closest('[data-chip-affix-row]')?.remove();
        syncChipForgeUiState();
      } else if (action === 'chip-add-affix') {
        const chips = listEditableChips(d);
        const chip = chips[selectedChipIdx];
        if (!chip || isPurpleChip(chip)) return;
        const list = panels.chipForge.querySelector('#mwt-chip-affix-list');
        const rows = [...list.querySelectorAll('[data-chip-affix-row]')];
        if (rows.length >= chipAffixCap(chip)) return;
        const lv = Number(panels.chipForge.querySelector('#mwt-chip-lv').value) || 1;
        const used = new Set(rows.map(r => r.querySelector('[data-chip-affix-name]').value));
        const nextName = chipAllowedNames(chip, lv).find(n => !used.has(n));
        if (!nextName) throw new Error('没有更多可用且不重复的芯片词条');
        const r = chipValueRange(nextName, lv) || [0, 0];
        list.insertAdjacentHTML('beforeend', renderChipForgeRowHtml(chip, nextName, r[0], lv));
        chipForgeDirty = true;
        dirty = true;
        syncChipForgeUiState();
      } else if (action === 'chip-fill-max') {
        const lv = Number(panels.chipForge.querySelector('#mwt-chip-lv').value);
        if (!Number.isInteger(lv) || lv < 1 || lv > CHIP_MAX_LEVEL) {
          throw new Error(`芯片等级必须是 1～${CHIP_MAX_LEVEL} 的整数`);
        }
        let cnt = 0;
        for (const row of panels.chipForge.querySelectorAll('[data-chip-affix-row]')) {
          const n = row.querySelector('[data-chip-affix-name]').value;
          const r = chipValueRange(n, lv);
          if (r) {
            row.querySelector('[data-chip-affix-val]').value = String(Math.round(r[1] * 1000) / 1000);
            cnt++;
          }
        }
        chipForgeDirty = true;
        dirty = true;
        showToast(`已按 ${lv} 级上限填充 ${cnt} 条芯片词条，请确认后点击「保存芯片洗练」。`, 'ok');
      } else if (action === 'chip-save') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const desc = applyChipForgeFormToData(d);
        await persistCurrentRoot('chip-forge', `芯片洗练已保存：${desc}`);
      } else if (action === 'fix-zero-cars') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const { rerolled, rounded } = fixZeroCarAffixesInRoot(rootData);
        if (rerolled === 0 && rounded === 0) {
          showToast('已检查所有槽位战车：未发现全 0 属性或长小数异常，无需改动。', 'ok');
        } else {
          await persistCurrentRoot('fix-zero-cars', `已修复 ${rerolled} 辆全 0 属性战车、清理 ${rounded} 辆长小数词条`);
        }
      } else if (action === 'prep-liveness') {
        if (featuresDirty) syncFeaturesFormToData(d);
        prepareLivenessForSlot(d);
        await persistCurrentRoot('prep-liveness', '已生成 100 活跃度且五档奖励未领取的测试状态');
      } else if (action === 'complete-tasks') {
        if (featuresDirty) syncFeaturesFormToData(d);
        const n = completeActiveTasksForSlot(d);
        if (n === 0) showToast('当前槽位没有处于进行中的任务。', 'warn');
        else await persistCurrentRoot('complete-tasks', `已将 ${n} 个进行中任务标为完成`);
      } else if (action === 'format-json') {
        const jsonEl = panels.advanced.querySelector('#mwt-mod-json');
        const parsed = JSON.parse(jsonEl.value);
        jsonEl.value = JSON.stringify(parsed, null, 2);
        showToast('JSON 格式校验通过并已格式化。', 'ok');
      } else if (action === 'apply-json') {
        applyRawJsonFormToData();
        await persistCurrentRoot('raw-json', '已应用并保存原始 JSON 修改');
      }
    } catch (err) {
      showToast(String(err?.message || err), 'error');
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!gateBackdrop.hidden) gateBackdrop.hidden = true;
      else if (!backdrop.hidden) close();
    }
  });

  return {
    open: requestOpen,
    openDirectly: openModifierDirectly,
    close,
    modalEl: backdrop,
    gateEl: gateBackdrop,
  };
}
// ---- stability-guard.mjs ----
// M4 稳定性护栏：音频上下文追踪、失焦松键、后台返回唤醒、WebGL 上下文丢失恢复与卡顿看门狗。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，顶层名称统一带 MWT_STABILITY / mwtStability 前缀避免冲突。

const MWT_STABILITY_TRACKED_AUDIO_CONTEXTS = new Set();
const MWT_STABILITY_WRAPPED_AUDIO_CTORS = new WeakSet();
const MWT_STABILITY_MASTER_GAINS = new WeakMap();
const MWT_STABILITY_MEDIA_MUTED_STATES = new WeakMap();
let mwtStabilityAudioTrackerInstalled = false;
let mwtStabilityConnectPatched = false;
let mwtStabilityNativeConnect = null;
let mwtStabilityMasterMuted = false;

// 图形渲染兼容控制 + 非侵入式贴图异常提醒。
const MWT_STABILITY_GFX_STORAGE_KEY = 'mwt3:gfx-compat-v1';
const MWT_STABILITY_GFX_MODES = ['standard', 'compat', 'high-compat'];
let mwtStabilityGfxCompatInited = false;
let mwtStabilityTexWarnShown = false;

function mwtStabilityNormalizeGfxMode(mode) {
  return MWT_STABILITY_GFX_MODES.includes(mode) ? mode : 'standard';
}

function mwtStabilityBuildGfxCompat(mode) {
  const safe = mwtStabilityNormalizeGfxMode(mode);
  if (safe === 'high-compat') {
    return { mode: 'high-compat', disableMultiDraw: true, disableProvokingVertex: true, forceRebind: true };
  }
  if (safe === 'compat') {
    return { mode: 'compat', disableMultiDraw: true, disableProvokingVertex: false, forceRebind: true };
  }
  return { mode: 'standard', disableMultiDraw: false, disableProvokingVertex: false, forceRebind: false };
}

function mwtStabilityReadGfxMode() {
  try {
    const raw = window.localStorage.getItem(MWT_STABILITY_GFX_STORAGE_KEY);
    return mwtStabilityNormalizeGfxMode(raw);
  } catch {
    return 'standard';
  }
}

function mwtStabilityWriteGfxMode(mode) {
  const safe = mwtStabilityNormalizeGfxMode(mode);
  try {
    window.localStorage.setItem(MWT_STABILITY_GFX_STORAGE_KEY, safe);
  } catch {}
  return safe;
}

function mwtStabilityFormatGfxDiagCode() {
  const d = window.__mwtGfxDiag || {};
  const mode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || d.mode);
  const mTag = mode === 'high-compat' ? 'HCM' : mode === 'compat' ? 'CMP' : 'STD';
  return `GL2-${mTag}-M${d.multiDraw ? 1 : 0}-P${d.provokingVertex ? 1 : 0}-T${d.maxTextureSize || 0}-E${d.uploadErrors || 0}-R${d.uploadRecovered || 0}-F${d.fallbackTransparent || 0}-O${Number(d.oversizeCount || 0)}`;
}

function mwtStabilityFormatGfxDiagText() {
  const d = window.__mwtGfxDiag || {};
  let ua = '';
  try { ua = navigator.userAgent || ''; } catch {}
  const errCode = `0x${(Number(d.lastErrorCode) || 0).toString(16).toUpperCase()}`;
  const staleCode = `0x${(Number(d.lastStaleGlError) || 0).toString(16).toUpperCase()}`;
  const staleSize = d.lastStaleGlSize ? ` @ ${d.lastStaleGlSize}` : '';
  const errLine = d.staleGlErrors > 0 && d.lastStaleGlError
    ? `最近错误码：${errCode}（前置旧错误：${d.staleGlErrors || 0}，最近旧错误：${staleCode}${staleSize}）`
    : `最近错误码：${errCode}（前置旧错误：${d.staleGlErrors || 0}）`;
  const recent = Array.isArray(d.recentErrors) && d.recentErrors.length ? d.recentErrors.join(', ') : '无';
  return [
    `诊断码：${mwtStabilityFormatGfxDiagCode()}`,
    `GPU 型号：${d.renderer || '未知'}`,
    `最近失败尺寸：${d.lastFailedSize || '无'}`,
    `尺寸超限次数：${Number(d.oversizeCount || 0)}`,
    errLine,
    `最近记录：${recent}`,
    `UA：${ua}`,
  ].join('\n');
}

function mwtStabilityLegacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text == null ? '' : text);
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body?.append(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

function mwtStabilityCopyText(text) {
  const value = String(text == null ? '' : text);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      const p = navigator.clipboard.writeText(value);
      if (p && typeof p.then === 'function') {
        return p.then(() => true).catch(() => mwtStabilityLegacyCopy(value));
      }
      return Promise.resolve(true);
    }
  } catch {}
  return Promise.resolve(mwtStabilityLegacyCopy(value));
}

function mwtStabilityShowTextureWarning() {
  if (mwtStabilityTexWarnShown) return null;
  if (typeof document === 'undefined' || !document.body) return null;
  let existing = null;
  try { existing = document.getElementById('mwt-stability-tex-warning'); } catch {}
  if (existing) {
    mwtStabilityTexWarnShown = true;
    return existing;
  }
  mwtStabilityTexWarnShown = true;

  const activeMode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
  const nextMode = activeMode === 'standard' ? 'compat' : activeMode === 'compat' ? 'high-compat' : null;

  const bar = document.createElement('div');
  bar.id = 'mwt-stability-tex-warning';
  bar.setAttribute('role', 'status');
  bar.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:16px',
    'transform:translateX(-50%)',
    'z-index:2147483000',
    'display:flex',
    'flex-wrap:wrap',
    'align-items:center',
    'justify-content:center',
    'gap:8px',
    'box-sizing:border-box',
    'max-width:min(94vw,760px)',
    'padding:10px 14px',
    'border-radius:8px',
    'background:rgba(16,24,34,.9)',
    'border:1px solid #445970',
    'box-shadow:0 8px 28px rgba(0,0,0,.45)',
    'color:#e6eef5',
    'font:13px/1.45 "Noto Sans CJK SC","MWTFont",system-ui,sans-serif',
    'pointer-events:auto',
  ].join(';');

  const msg = document.createElement('span');
  msg.textContent = '检测到部分背景贴图加载异常，已自动改用透明兜底避免黑墙。你可以直接继续游玩，或切换兼容模式重试。';
  msg.style.cssText = 'flex:1 1 260px;min-width:0;word-break:break-word;';
  bar.append(msg);

  const btnStyle =
    'border-radius:5px;padding:6px 10px;font:inherit;font-size:12px;line-height:1.3;cursor:pointer;white-space:nowrap;';

  const switchBtn = document.createElement('button');
  switchBtn.type = 'button';
  switchBtn.textContent = nextMode ? '切到兼容模式并刷新' : '刷新重试';
  switchBtn.style.cssText =
    `${btnStyle}background:#ff9d50;color:#101820;border:0;font-weight:700;`;
  switchBtn.addEventListener('click', () => {
    try {
      if (nextMode) {
        if (typeof window.__mwtGfx?.setMode === 'function') window.__mwtGfx.setMode(nextMode);
        else mwtStabilityWriteGfxMode(nextMode);
      }
    } catch {}
    try { window.location.reload(); } catch {}
  });

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = '复制诊断码';
  copyBtn.style.cssText = `${btnStyle}background:#242f3c;color:#fff;border:1px solid #445970;`;
  copyBtn.addEventListener('click', () => {
    const markCopied = ok => {
      if (ok === false) return;
      copyBtn.textContent = '已复制 ✓';
      window.setTimeout(() => {
        try { copyBtn.textContent = '复制诊断码'; } catch {}
      }, 1600);
    };
    try {
      const res = window.__mwtGfx?.copyDiag?.();
      if (res && typeof res.then === 'function') res.then(markCopied).catch(() => {});
      else markCopied(res);
    } catch {}
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.textContent = '继续游玩';
  dismissBtn.style.cssText = `${btnStyle}background:#242f3c;color:#fff;border:1px solid #445970;`;
  dismissBtn.addEventListener('click', () => {
    try { bar.remove(); } catch {}
  });

  bar.append(switchBtn, copyBtn, dismissBtn);
  try { document.body.append(bar); } catch {}
  return bar;
}

function mwtStabilityInitGfxCompat() {
  if (mwtStabilityGfxCompatInited) return window.__mwtGfx;
  mwtStabilityGfxCompatInited = true;

  const mode = mwtStabilityReadGfxMode();
  window.__mwtGfxCompat = mwtStabilityBuildGfxCompat(mode);
  window.__mwtGfxDiag = {
    mode,
    renderer: '',
    maxTextureSize: 0,
    multiDraw: false,
    provokingVertex: false,
    uploadErrors: 0,
    uploadRetries: 0,
    uploadRecovered: 0,
    fallbackTransparent: 0,
    oversizeCount: 0,
    contextLostCount: 0,
    staleGlErrors: 0,
    lastErrorCode: 0,
    lastStaleGlError: 0,
    lastStaleGlSize: '',
    lastFailedSize: '',
    recentErrors: [],
    simulateFailMinWidth: 0,
    simulateAlwaysFail: false,
    simulateMaxTextureSize: 0,
  };

  const getMode = () => mwtStabilityReadGfxMode();
  const getActiveMode = () =>
    mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
  const getDiag = () => ({ ...(window.__mwtGfxDiag || {}) });
  const getDiagCode = () => mwtStabilityFormatGfxDiagCode();
  const getDiagText = () => mwtStabilityFormatGfxDiagText();
  const copyDiag = () => mwtStabilityCopyText(mwtStabilityFormatGfxDiagText());
  const setMode = next => {
    const saved = mwtStabilityWriteGfxMode(mwtStabilityNormalizeGfxMode(next));
    const activeMode = mwtStabilityNormalizeGfxMode(window.__mwtGfxCompat?.mode || mwtStabilityReadGfxMode());
    return { mode: saved, activeMode, needsReload: saved !== activeMode };
  };
  const resetDiag = () => {
    const d = window.__mwtGfxDiag;
    if (d) {
      d.uploadErrors = 0;
      d.uploadRetries = 0;
      d.uploadRecovered = 0;
      d.fallbackTransparent = 0;
      d.oversizeCount = 0;
      d.contextLostCount = 0;
      d.staleGlErrors = 0;
      d.lastErrorCode = 0;
      d.lastStaleGlError = 0;
      d.lastFailedSize = '';
      d.lastStaleGlSize = '';
      if (Array.isArray(d.recentErrors)) d.recentErrors.length = 0;
    }
    mwtStabilityTexWarnShown = false;
    return getDiagCode();
  };

  window.__mwtOnTextureWarning = () => mwtStabilityShowTextureWarning();
  window.__mwtGfx = {
    getMode,
    getActiveMode,
    setMode,
    getDiag,
    getDiagCode,
    getDiagText,
    copyDiag,
    resetDiag,
    triggerWarningToast: mwtStabilityShowTextureWarning,
    showTextureWarning: mwtStabilityShowTextureWarning,
  };
  return window.__mwtGfx;
}

function mwtStabilityTrackAudioContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return;
  if (MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)) return;
  MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.add(ctx);
  try {
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'closed') MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
    });
  } catch {}
}

function mwtStabilityApplyGainValue(ctx, gain, muted) {
  try {
    if (!gain || !gain.gain) return;
    const param = gain.gain;
    const value = muted ? 0 : 1;
    try { param.value = value; } catch {}
    if (typeof param.setValueAtTime === 'function') {
      const now = Number(ctx?.currentTime);
      param.setValueAtTime(value, Number.isFinite(now) ? now : 0);
    }
  } catch {}
}

function mwtStabilityEnsureMasterGain(ctx) {
  if (!ctx || typeof ctx !== 'object') return null;
  if (!MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)) return null;
  const existing = MWT_STABILITY_MASTER_GAINS.get(ctx);
  if (existing) return existing;
  try {
    if (typeof ctx.createGain !== 'function') return null;
    const masterGain = ctx.createGain();
    if (!masterGain || typeof masterGain.connect !== 'function') return null;
    const destination = ctx.destination;
    if (!destination) return null;
    if (typeof mwtStabilityNativeConnect === 'function') {
      mwtStabilityNativeConnect.call(masterGain, destination);
    } else if (typeof AudioNode !== 'undefined' && typeof AudioNode.prototype?.connect === 'function') {
      AudioNode.prototype.connect.call(masterGain, destination);
    } else {
      masterGain.connect(destination);
    }
    MWT_STABILITY_MASTER_GAINS.set(ctx, masterGain);
    mwtStabilityApplyGainValue(ctx, masterGain, mwtStabilityMasterMuted);
    return masterGain;
  } catch {
    return null;
  }
}

function mwtStabilityPatchedConnect(destinationNode) {
  const nativeConnect = mwtStabilityNativeConnect;
  if (typeof nativeConnect !== 'function') return undefined;
  try {
    const ctx = (this && this.context) || (destinationNode && destinationNode.context);
    if (
      ctx &&
      destinationNode &&
      destinationNode === ctx.destination &&
      MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.has(ctx)
    ) {
      const masterGain = mwtStabilityEnsureMasterGain(ctx);
      if (masterGain && this !== masterGain) {
        if (arguments.length <= 1) return nativeConnect.call(this, masterGain);
        const args = Array.prototype.slice.call(arguments);
        args[0] = masterGain;
        return nativeConnect.apply(this, args);
      }
    }
  } catch {}
  return nativeConnect.apply(this, arguments);
}

function mwtStabilityInstallConnectPatch() {
  if (mwtStabilityConnectPatched) return;
  try {
    const NodeCtor = typeof window.AudioNode === 'function' ? window.AudioNode : null;
    const proto = NodeCtor && NodeCtor.prototype;
    if (!proto || typeof proto.connect !== 'function') return;
    const nativeConnect = proto.connect;
    if (typeof nativeConnect !== 'function') return;
    mwtStabilityNativeConnect = nativeConnect;
    proto.connect = mwtStabilityPatchedConnect;
    mwtStabilityConnectPatched = true;
  } catch {
    mwtStabilityConnectPatched = false;
  }
}

function mwtStabilitySyncMediaElementsMuted(muted) {
  try {
    const mediaEls = document.querySelectorAll('audio, video');
    for (const el of mediaEls) {
      try {
        if (!el || !('muted' in el)) continue;
        if (muted) {
          if (!MWT_STABILITY_MEDIA_MUTED_STATES.has(el)) {
            MWT_STABILITY_MEDIA_MUTED_STATES.set(el, Boolean(el.muted));
          }
          el.muted = true;
        } else if (MWT_STABILITY_MEDIA_MUTED_STATES.has(el)) {
          el.muted = Boolean(MWT_STABILITY_MEDIA_MUTED_STATES.get(el));
          MWT_STABILITY_MEDIA_MUTED_STATES.delete(el);
        }
      } catch {}
    }
  } catch {}
}

// 零音量保活静音：只把主增益拉到 0，绝不 suspend AudioContext，避免浏览器把后台页砍成 1 帧。
function setMasterAudioMuted(muted) {
  const next = Boolean(muted);
  mwtStabilityMasterMuted = next;
  let applied = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      const masterGain = mwtStabilityEnsureMasterGain(ctx);
      if (masterGain) {
        mwtStabilityApplyGainValue(ctx, masterGain, next);
        applied++;
      }
    } catch {}
  }
  mwtStabilitySyncMediaElementsMuted(next);
  return applied;
}

function suspendAllAudioContexts() {
  let suspended = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      if (typeof ctx.suspend === 'function') {
        const p = ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        suspended++;
      }
    } catch {}
  }
  return suspended;
}

function resumeAllAudioContexts() {
  let resumed = 0;
  for (const ctx of Array.from(MWT_STABILITY_TRACKED_AUDIO_CONTEXTS)) {
    try {
      if (!ctx || ctx.state === 'closed') {
        MWT_STABILITY_TRACKED_AUDIO_CONTEXTS.delete(ctx);
        continue;
      }
      if ((ctx.state === 'suspended' || ctx.state === 'interrupted') && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        resumed++;
      }
    } catch {}
  }
  return resumed;
}

function installAudioContextTracker() {
  mwtStabilityInitGfxCompat();
  mwtStabilityInstallConnectPatch();
  if (mwtStabilityAudioTrackerInstalled) {
    return { resumeAllAudioContexts, setMasterAudioMuted, suspendAllAudioContexts };
  }
  mwtStabilityAudioTrackerInstalled = true;

  const wrapCtor = name => {
    try {
      const Native = window[name];
      if (typeof Native !== 'function') return;
      if (MWT_STABILITY_WRAPPED_AUDIO_CTORS.has(Native)) return;
      const Wrapped = new Proxy(Native, {
        construct(target, args, newTarget) {
          const ctx = Reflect.construct(target, args, newTarget === Wrapped ? target : newTarget);
          mwtStabilityTrackAudioContext(ctx);
          return ctx;
        },
        apply(target, thisArg, args) {
          const ctx = Reflect.apply(target, thisArg, args);
          mwtStabilityTrackAudioContext(ctx);
          return ctx;
        },
      });
      MWT_STABILITY_WRAPPED_AUDIO_CTORS.add(Native);
      MWT_STABILITY_WRAPPED_AUDIO_CTORS.add(Wrapped);
      window[name] = Wrapped;
    } catch {}
  };

  const originalAudioContext = window.AudioContext;
  wrapCtor('AudioContext');
  let webkitAudioContext = null;
  try { webkitAudioContext = window.webkitAudioContext; } catch {}
  if (webkitAudioContext) {
    if (webkitAudioContext === originalAudioContext) {
      try { window.webkitAudioContext = window.AudioContext; } catch {}
    } else if (webkitAudioContext !== window.AudioContext) {
      wrapCtor('webkitAudioContext');
    }
  }

  return { resumeAllAudioContexts, setMasterAudioMuted, suspendAllAudioContexts };
}

function mountStabilityGuard(options = {}) {
  const {
    getPlayer,
    getState,
    statusEl,
    isModalOpen,
    onSoftRecover,
    onHardRecover,
  } = options || {};

  const previous = window.__mwtStability;
  if (previous && typeof previous.destroy === 'function') {
    try { previous.destroy(); } catch {}
  }

  const stats = {
    pressedCount: 0,
    releasedKeysOnBlur: 0,
    wakeCount: 0,
    webglLostCount: 0,
    webglRestoredCount: 0,
    softRecoveries: 0,
    hardRecoveries: 0,
    audioResumes: 0,
    backgroundHiddenCount: 0,
    backgroundVisibleCount: 0,
  };

  let bgPolicy = { backgroundRun: true, backgroundMute: true };
  window.__mwtBackgroundRun = true;

  const pressedKeys = new Map();
  const attachedCanvases = new WeakSet();
  let canvasCleanups = [];
  let destroyed = false;
  let pendingGestureResume = false;
  let lastWebglLostAt = 0;
  let lastWebglRestoredAt = 0;
  let statusBeforeWebgl = '';
  let lastSeenFrames = -1;
  let lastProgressAt = performance.now();
  let softRetries = 0;
  let stallBar = null;
  let stallBarShown = false;
  let watchdogTimer = null;

  function keyIdOf(event) {
    return event.code || event.key || String(event.keyCode || event.which || 0);
  }

  function resumeAudioContexts() {
    const resumed = resumeAllAudioContexts();
    stats.audioResumes += resumed;
    return resumed;
  }

  function wakeHost() {
    let woke = false;
    try {
      if (typeof window.__mwtWakeHost === 'function') {
        woke = window.__mwtWakeHost() !== false;
      }
    } catch {}
    stats.wakeCount++;
    return woke;
  }

  function releaseAllKeys() {
    if (pressedKeys.size === 0) return 0;
    let player = null;
    try { player = typeof getPlayer === 'function' ? getPlayer() : null; } catch {}
    if (!player) {
      try { player = document.querySelector('swf2es-player'); } catch {}
    }
    const target = player || window;
    let released = 0;
    for (const info of pressedKeys.values()) {
      try {
        const ev = new KeyboardEvent('keyup', {
          key: info.key,
          code: info.code,
          keyCode: info.keyCode,
          which: info.keyCode,
          location: info.location,
          bubbles: true,
          cancelable: true,
        });
        try {
          if (ev.keyCode !== info.keyCode) {
            Object.defineProperty(ev, 'keyCode', { get: () => info.keyCode });
          }
          if (ev.which !== info.keyCode) {
            Object.defineProperty(ev, 'which', { get: () => info.keyCode });
          }
        } catch {}
        target.dispatchEvent(ev);
        released++;
      } catch {
        try {
          target.dispatchEvent(new Event('keyup', { bubbles: true, cancelable: true }));
          released++;
        } catch {}
      }
    }
    pressedKeys.clear();
    stats.pressedCount = 0;
    if (released > 0) stats.releasedKeysOnBlur += released;
    return released;
  }

  function applyBackgroundPolicy() {
    if (destroyed) return;
    window.__mwtBackgroundRun = bgPolicy.backgroundRun === true;
    if (document.visibilityState !== 'visible') {
      pendingGestureResume = true;
      releaseAllKeys();
      stats.backgroundHiddenCount++;
      if (bgPolicy.backgroundRun === true) {
        // 零音量保活：保持 AudioContext running 以维持 30Hz 后台托管，只把主增益压到 0。
        resumeAudioContexts();
        setMasterAudioMuted(Boolean(bgPolicy.backgroundMute));
        return;
      }
      setMasterAudioMuted(true);
      suspendAllAudioContexts();
      return;
    }
    stats.backgroundVisibleCount++;
    setMasterAudioMuted(false);
    resumeAudioContexts();
    wakeHost();
    attachCanvasFallbackListeners();
    resetStallTracking();
    hideStallBar();
  }

  function onKeyDown(event) {
    if (destroyed) return;
    const id = keyIdOf(event);
    pressedKeys.set(id, {
      key: event.key,
      code: event.code,
      keyCode: event.keyCode || event.which || 0,
      location: event.location || 0,
    });
    stats.pressedCount = pressedKeys.size;
    if (pendingGestureResume) {
      pendingGestureResume = false;
      resumeAudioContexts();
      wakeHost();
    }
  }

  function onKeyUp(event) {
    if (destroyed) return;
    pressedKeys.delete(keyIdOf(event));
    stats.pressedCount = pressedKeys.size;
  }

  function onBlur() {
    if (destroyed) return;
    pendingGestureResume = true;
    releaseAllKeys();
  }

  function onPageHide() {
    if (destroyed) return;
    pendingGestureResume = true;
    releaseAllKeys();
  }

  function onVisibilityChange() {
    if (destroyed) return;
    applyBackgroundPolicy();
  }

  function onFocus() {
    if (destroyed) return;
    if (document.visibilityState === 'hidden') return;
    setMasterAudioMuted(false);
    resumeAudioContexts();
    wakeHost();
    attachCanvasFallbackListeners();
  }

  function onPointerDown() {
    if (destroyed) return;
    if (pendingGestureResume) {
      pendingGestureResume = false;
      resumeAudioContexts();
      wakeHost();
    }
  }

  function resetStallTracking() {
    lastSeenFrames = -1;
    lastProgressAt = performance.now();
    softRetries = 0;
  }

  function ensureStallBar() {
    if (stallBar && stallBar.isConnected) return stallBar;
    const bar = document.createElement('div');
    bar.id = 'mwt-stability-stall-bar';
    bar.setAttribute('role', 'status');
    bar.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:18px',
      'transform:translateX(-50%)',
      'z-index:2147483000',
      'display:none',
      'align-items:center',
      'gap:10px',
      'padding:10px 14px',
      'border-radius:8px',
      'background:rgba(16,24,34,.96)',
      'border:1px solid #445970',
      'box-shadow:0 8px 28px rgba(0,0,0,.45)',
      'color:#e6eef5',
      'font:13px/1.4 "Noto Sans CJK SC","MWTFont",system-ui,sans-serif',
      'max-width:min(92vw,720px)',
    ].join(';');

    const recoverBtn = document.createElement('button');
    recoverBtn.type = 'button';
    recoverBtn.textContent = '画面疑似暂停 · 点此恢复（不丢已存进度）';
    recoverBtn.style.cssText =
      'background:#ff9d50;color:#101820;border:0;border-radius:5px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer;';
    recoverBtn.addEventListener('click', async () => {
      if (destroyed) return;
      stats.hardRecoveries++;
      hideStallBar();
      try {
        await onHardRecover?.();
      } catch (err) {
        console.error('[MWT] 稳定性恢复失败：', err);
      }
      resetStallTracking();
    });

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.textContent = '忽略';
    ignoreBtn.style.cssText =
      'background:#242f3c;color:#fff;border:1px solid #445970;border-radius:5px;padding:6px 12px;font:inherit;cursor:pointer;';
    ignoreBtn.addEventListener('click', () => {
      hideStallBar();
      resetStallTracking();
    });

    bar.append(recoverBtn, ignoreBtn);
    document.body?.append(bar);
    stallBar = bar;
    return bar;
  }

  function showStallBar() {
    if (stallBarShown) return;
    stallBarShown = true;
    const bar = ensureStallBar();
    bar.hidden = false;
    bar.style.display = 'flex';
  }

  function hideStallBar() {
    stallBarShown = false;
    if (stallBar) {
      stallBar.hidden = true;
      stallBar.style.display = 'none';
    }
  }

  function clearStallWarning() {
    resetStallTracking();
    hideStallBar();
  }

  function handleWebglLost(event) {
    if (destroyed) return;
    const now = performance.now();
    if (now - lastWebglLostAt < 100) return;
    lastWebglLostAt = now;
    stats.webglLostCount++;
    if (window.__mwtGfxDiag) window.__mwtGfxDiag.contextLostCount = (window.__mwtGfxDiag.contextLostCount || 0) + 1;
    clearStallWarning();
    if (statusEl) {
      if (!statusBeforeWebgl) statusBeforeWebgl = statusEl.textContent || '';
      statusEl.textContent = '检测到系统切屏/截屏导致画面暂离，正在自动恢复…';
    }
    try { event?.preventDefault?.(); } catch {}
  }

  function handleWebglRestored(event) {
    if (destroyed) return;
    const now = performance.now();
    if (now - lastWebglRestoredAt < 100) return;
    lastWebglRestoredAt = now;
    stats.webglRestoredCount++;
    clearStallWarning();
    wakeHost();
    resumeAudioContexts();
    if (statusEl) {
      statusEl.textContent = statusBeforeWebgl || '画面已恢复';
      statusBeforeWebgl = '';
    }
    try { event?.preventDefault?.(); } catch {}
    attachCanvasFallbackListeners();
  }

  function attachCanvasFallbackListeners() {
    if (destroyed) return;
    let player = null;
    try { player = typeof getPlayer === 'function' ? getPlayer() : null; } catch {}
    const root = player?.shadowRoot;
    if (!root) return;
    let canvases = [];
    try { canvases = Array.from(root.querySelectorAll('canvas')); } catch {}
    for (const canvas of canvases) {
      if (attachedCanvases.has(canvas)) continue;
      attachedCanvases.add(canvas);
      const onLost = ev => handleWebglLost(ev);
      const onRestored = ev => handleWebglRestored(ev);
      try {
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);
        canvasCleanups.push(() => {
          try { canvas.removeEventListener('webglcontextlost', onLost); } catch {}
          try { canvas.removeEventListener('webglcontextrestored', onRestored); } catch {}
        });
      } catch {}
    }
  }

  function runWatchdog() {
    if (destroyed) return;
    if (document.visibilityState !== 'visible') return;

    let state = null;
    try { state = typeof getState === 'function' ? getState() : null; } catch {}
    if (!state || state.started !== true) {
      resetStallTracking();
      hideStallBar();
      return;
    }

    let modalOpen = false;
    try { modalOpen = Boolean(typeof isModalOpen === 'function' ? isModalOpen() : false); } catch {}
    if (modalOpen) {
      resetStallTracking();
      hideStallBar();
      return;
    }

    attachCanvasFallbackListeners();

    const frames = Number(state.frames) || 0;
    const now = performance.now();
    if (lastSeenFrames < 0) {
      lastSeenFrames = frames;
      lastProgressAt = now;
      return;
    }
    if (frames !== lastSeenFrames) {
      lastSeenFrames = frames;
      lastProgressAt = now;
      softRetries = 0;
      hideStallBar();
      return;
    }

    const stuckMs = now - lastProgressAt;
    if (stuckMs >= 2500 && softRetries < 3) {
      softRetries++;
      stats.softRecoveries++;
      try { window.__mwtWakeHost?.(); } catch {}
      resumeAudioContexts();
      try { window.dispatchEvent(new Event('resize')); } catch {}
      try { onSoftRecover?.(); } catch {}
      return;
    }
    if (stuckMs >= 6000 && softRetries >= 3) {
      showStallBar();
    }
  }

  function getStats() {
    return {
      ...stats,
      pressedCount: pressedKeys.size,
      stallBarShown,
      destroyed,
      backgroundRun: bgPolicy.backgroundRun,
      backgroundMute: bgPolicy.backgroundMute,
      masterAudioMuted: mwtStabilityMasterMuted,
    };
  }

  function setBackgroundPolicy(partial) {
    if (partial && typeof partial === 'object') {
      if (typeof partial.backgroundRun === 'boolean') bgPolicy.backgroundRun = partial.backgroundRun;
      if (typeof partial.backgroundMute === 'boolean') bgPolicy.backgroundMute = partial.backgroundMute;
    }
    window.__mwtBackgroundRun = bgPolicy.backgroundRun === true;
    applyBackgroundPolicy();
    return { ...bgPolicy };
  }

  function getBackgroundPolicy() {
    return { ...bgPolicy };
  }

  function triggerWake() {
    resumeAudioContexts();
    return wakeHost();
  }

  function resumeAudio() {
    return resumeAudioContexts();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (watchdogTimer !== null) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const cleanup of canvasCleanups) {
      try { cleanup(); } catch {}
    }
    canvasCleanups = [];
    hideStallBar();
    try { stallBar?.remove(); } catch {}
    stallBar = null;
    if (window.__mwtOnWebglLost === handleWebglLost) window.__mwtOnWebglLost = null;
    if (window.__mwtOnWebglRestored === handleWebglRestored) window.__mwtOnWebglRestored = null;
    if (window.__mwtStability === diagnostics) window.__mwtStability = null;
    if (window.__mwtStabilityGuard === diagnostics) window.__mwtStabilityGuard = null;
  }

  const diagnostics = {
    getStats,
    setBackgroundPolicy,
    getBackgroundPolicy,
    releaseAllKeys,
    triggerWake,
    resumeAudio,
    destroy,
    stats,
  };

  window.__mwtOnWebglLost = handleWebglLost;
  window.__mwtOnWebglRestored = handleWebglRestored;
  window.__mwtStability = diagnostics;
  window.__mwtStabilityGuard = diagnostics;

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('focus', onFocus);
  window.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('visibilitychange', onVisibilityChange);

  attachCanvasFallbackListeners();
  watchdogTimer = setInterval(runWatchdog, 1500);

  return diagnostics;
}
// ---- bgm-manager.mjs ----
// 纯离线 /api/bgm/* 本地音乐后端 + 轻量「玩家曲库管理」导入弹窗。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_BGM_ / mwtBgm 前缀，仅导出工厂 createBgmManager。

const MWT_BGM_DB_NAME = 'mwt3-bgm-library-v1';
const MWT_BGM_DB_VERSION = 1;
const MWT_BGM_STORE_NAME = 'tracks';
const MWT_BGM_UI_STYLE_ID = 'mwt-bgm-ui-styles';
const MWT_BGM_MODAL_ID = 'mwt-bgm-modal';
const MWT_BGM_PERSIST_HINT = '当前环境不支持本地持久化，刷新后需重新导入';

function mwtBgmDefaultTrack(id, title, context, defaultMain, defaultBattle, mainOrder, battleOrder) {
  return {
    id,
    title,
    group: '默认推荐',
    context,
    default_main: defaultMain,
    default_battle: defaultBattle,
    main_order: mainOrder,
    battle_order: battleOrder,
    file: `${id}.mp3`,
    aliases: [`${id}.mp3`],
  };
}

const MWT_BGM_DEFAULT_TRACKS = [
  mwtBgmDefaultTrack('Finding_the_Balance', 'Finding the Balance', 'main', true, false, 1, 0),
  mwtBgmDefaultTrack('Decisions', 'Decisions', 'main', true, false, 2, 0),
  mwtBgmDefaultTrack('One_Sly_Move', 'One Sly Move', 'main', true, false, 3, 0),
  mwtBgmDefaultTrack('Presenterator', 'Presenterator', 'main', true, false, 4, 0),
  mwtBgmDefaultTrack('Shiny_Tech', 'Shiny Tech', 'both', true, true, 5, 1),
  mwtBgmDefaultTrack('Cut_and_Run', 'Cut and Run', 'battle', false, true, 0, 2),
  mwtBgmDefaultTrack('Junkyard_Tribe', 'Junkyard Tribe', 'battle', false, true, 0, 3),
  mwtBgmDefaultTrack('Latin_Industries', 'Latin Industries', 'battle', false, true, 0, 4),
  mwtBgmDefaultTrack('Rocket', 'Rocket', 'battle', false, true, 0, 5),
  mwtBgmDefaultTrack('Smash_Sketch', 'Smash Sketch', 'battle', false, true, 0, 6),
];

const MWT_BGM_UI_CSS = `
  .mwt-bgm-modal {
    position: fixed;
    inset: 0;
    z-index: 2147482650;
    background: rgba(4, 8, 14, 0.82);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 14px;
    color: #d6e2ec;
    font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
  }
  .mwt-bgm-modal[hidden] { display: none; }
  .mwt-bgm-dialog {
    width: min(680px, 100%);
    max-height: min(92dvh, 820px);
    display: flex;
    flex-direction: column;
    background: #0d1622;
    color: #d6e2ec;
    border: 1px solid #2f4a63;
    border-radius: 12px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(56, 242, 255, 0.08) inset;
    overflow: hidden;
  }
  .mwt-bgm-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 13px 18px;
    background: linear-gradient(90deg, #112132, #0f1a27);
    border-bottom: 1px solid #22384d;
  }
  .mwt-bgm-header h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #fff;
  }
  .mwt-bgm-header h2 b { color: #38f2ff; }
  .mwt-bgm-close {
    background: #202d3c;
    color: #c3d2de;
    border: 1px solid #3b5067;
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }
  .mwt-bgm-close:hover { border-color: #38f2ff; color: #fff; }
  .mwt-bgm-body {
    padding: 14px 18px 18px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .mwt-bgm-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .mwt-bgm-btn {
    background: #202d3c;
    color: #c3d2de;
    border: 1px solid #3b5067;
    border-radius: 6px;
    padding: 7px 12px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
  }
  .mwt-bgm-btn:hover:not(:disabled) { border-color: #38f2ff; color: #fff; }
  .mwt-bgm-btn:disabled { opacity: .45; cursor: not-allowed; }
  .mwt-bgm-btn.is-primary {
    background: #ff9d50;
    color: #101820;
    border-color: #ff9d50;
    font-weight: 700;
  }
  .mwt-bgm-btn.is-primary:hover:not(:disabled) { background: #ffb06c; border-color: #ffb06c; color: #101820; }
  .mwt-bgm-btn.is-danger { border-color: #6b3a3a; color: #ffb3b3; }
  .mwt-bgm-btn.is-danger:hover:not(:disabled) { border-color: #ff6b6b; color: #fff; }
  .mwt-bgm-hint {
    padding: 9px 11px;
    border-radius: 8px;
    background: #132334;
    border: 1px solid #2b455e;
    color: #8fa3b6;
    font-size: 12px;
  }
  .mwt-bgm-warning {
    padding: 9px 11px;
    border-radius: 8px;
    background: rgba(255, 157, 80, 0.14);
    border: 1px solid #ff9d50;
    color: #ffd7b5;
    font-size: 12px;
  }
  .mwt-bgm-warning[hidden] { display: none; }
  .mwt-bgm-status {
    padding: 8px 11px;
    border-radius: 7px;
    font-size: 12px;
    border: 1px solid #35526f;
    background: #162434;
    color: #b7f5cf;
  }
  .mwt-bgm-status[hidden] { display: none; }
  .mwt-bgm-status[data-tone="warn"] {
    background: rgba(243, 156, 18, 0.16);
    border-color: #f39c12;
    color: #ffe2ad;
  }
  .mwt-bgm-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 120px;
  }
  .mwt-bgm-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    background: #12202f;
    border: 1px solid #263d53;
    border-radius: 8px;
  }
  .mwt-bgm-row-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .mwt-bgm-row-title {
    color: #eaf4fc;
    font-size: 13.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mwt-bgm-row-meta {
    color: #8fa3b6;
    font-size: 11.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mwt-bgm-row-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
  .mwt-bgm-empty {
    padding: 26px 14px;
    text-align: center;
    color: #8fa3b6;
    font-size: 13px;
    background: #101c29;
    border: 1px dashed #2b455e;
    border-radius: 8px;
  }
`;

function mwtBgmMetaFromTrack(track) {
  const meta = {
    id: String(track.id),
    title: String(track.title || track.id),
    group: String(track.group || ''),
    context: String(track.context || ''),
    default_main: Boolean(track.default_main),
    default_battle: Boolean(track.default_battle),
    main_order: Number(track.main_order) || 0,
    battle_order: Number(track.battle_order) || 0,
    aliases: Array.isArray(track.aliases) ? track.aliases.map(String) : [],
  };
  if (track.file != null) meta.file = String(track.file);
  if (track.fileName != null) meta.fileName = String(track.fileName);
  if (track.mimeType != null) meta.mimeType = String(track.mimeType);
  if (track.size != null) meta.size = Number(track.size) || 0;
  if (track.createdAt != null) meta.createdAt = Number(track.createdAt) || 0;
  return meta;
}

function mwtBgmIndexedDbSupported() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB != null;
  } catch {
    return false;
  }
}

function mwtBgmOpenDb() {
  return new Promise((resolve, reject) => {
    if (!mwtBgmIndexedDbSupported()) {
      reject(new Error('indexeddb unavailable'));
      return;
    }
    let request = null;
    try {
      request = indexedDB.open(MWT_BGM_DB_NAME, MWT_BGM_DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { request.result?.close?.(); } catch {}
      reject(new Error('indexeddb open timeout'));
    }, 2000);
    request.onupgradeneeded = () => {
      try {
        const db = request.result;
        if (db && !db.objectStoreNames.contains(MWT_BGM_STORE_NAME)) {
          db.createObjectStore(MWT_BGM_STORE_NAME, { keyPath: 'id' });
        }
      } catch {}
    };
    request.onsuccess = () => {
      if (settled) {
        try { request.result?.close?.(); } catch {}
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(request.error || new Error('indexeddb open error'));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('indexeddb blocked'));
    };
  });
}

function mwtBgmIdbReadAll(db) {
  return new Promise((resolve, reject) => {
    let tx = null;
    try {
      tx = db.transaction(MWT_BGM_STORE_NAME, 'readonly');
    } catch (err) {
      reject(err);
      return;
    }
    const store = tx.objectStore(MWT_BGM_STORE_NAME);
    const out = [];
    let request = null;
    try {
      if (typeof store.getAll === 'function') {
        request = store.getAll();
        request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
        request.onerror = () => reject(request.error || new Error('indexeddb getAll failed'));
      } else {
        request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            out.push(cursor.value);
            cursor.continue();
          } else {
            resolve(out);
          }
        };
        request.onerror = () => reject(request.error || new Error('indexeddb cursor failed'));
      }
    } catch (err) {
      reject(err);
      return;
    }
    tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb transaction aborted'));
  });
}

function mwtBgmIdbRunTransaction(db, mode, action) {
  return new Promise((resolve, reject) => {
    let tx = null;
    try {
      tx = db.transaction(MWT_BGM_STORE_NAME, mode);
    } catch (err) {
      reject(err);
      return;
    }
    try {
      action(tx.objectStore(MWT_BGM_STORE_NAME));
    } catch (err) {
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb transaction aborted'));
  });
}

function mwtBgmNormalizePlayerRecord(record) {
  if (!record || !record.id) return null;
  return {
    id: String(record.id),
    title: String(record.title || record.fileName || record.id),
    group: '玩家导入',
    context: 'player',
    default_main: false,
    default_battle: false,
    main_order: 0,
    battle_order: 0,
    aliases: Array.isArray(record.aliases) ? record.aliases.map(String) : [],
    fileName: String(record.fileName || ''),
    mimeType: String(record.mimeType || (record.blob && record.blob.type) || 'audio/mpeg'),
    size: Number(record.size) || 0,
    createdAt: Number(record.createdAt) || 0,
    blob: record.blob || null,
  };
}

function mwtBgmGuessMimeType(fileName) {
  const name = String(fileName || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot) : '';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.ogg' || ext === '.oga') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a' || ext === '.mp4' || ext === '.aac') return 'audio/mp4';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.opus') return 'audio/ogg';
  return 'audio/mpeg';
}

function mwtBgmIsAudioFile(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('audio/')) return true;
  const name = String(file.name || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot) : '';
  return ['.mp3', '.ogg', '.oga', '.wav', '.m4a', '.mp4', '.flac', '.aac', '.opus'].includes(ext);
}

function mwtBgmTitleFromFileName(fileName) {
  const raw = String(fileName || '').trim();
  if (!raw) return '未命名歌曲';
  const dot = raw.lastIndexOf('.');
  const base = dot > 0 ? raw.slice(0, dot) : raw;
  return base.trim() || raw;
}

function mwtBgmFormatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0.00 MiB';
  return `${(n / 1024 / 1024).toFixed(2)} MiB`;
}

function mwtBgmEscapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mwtBgmEnsureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(MWT_BGM_UI_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_BGM_UI_STYLE_ID;
  style.textContent = MWT_BGM_UI_CSS;
  (document.head || document.documentElement)?.append(style);
}

function mwtBgmExtractQuery(requestUrl, apiPath) {
  const sources = [requestUrl, apiPath];
  for (const source of sources) {
    const text = String(source == null ? '' : source);
    const q = text.indexOf('?');
    if (q < 0) continue;
    try {
      return new URLSearchParams(text.slice(q + 1));
    } catch {}
  }
  try {
    return new URLSearchParams();
  } catch {
    return { get: () => null };
  }
}

function mwtBgmNormalizeMode(rawMode) {
  const mode = String(rawMode == null ? 'sequence' : rawMode).trim().toLowerCase();
  if (mode === 'random') return 'random';
  if (mode === 'single') return 'single';
  return 'sequence';
}

function mwtBgmParseTrackIds(raw, findTrack) {
  if (raw == null) return [];
  const out = [];
  for (const part of String(raw).split(',')) {
    const key = part.trim();
    if (!key) continue;
    const track = typeof findTrack === 'function' ? findTrack(key) : null;
    if (!track) continue;
    const id = String(track.id);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function createBgmManager(options = {}) {
  const readDefaultTrackBlob = typeof options.readDefaultTrackBlob === 'function'
    ? options.readDefaultTrackBlob
    : async rel => {
        const res = await fetch(rel);
        if (!res.ok) throw new Error('missing ' + rel);
        return res.blob();
      };

  const defaultTracks = MWT_BGM_DEFAULT_TRACKS.map(track => ({
    ...track,
    aliases: track.aliases.slice(),
  }));
  const playerTracks = new Map();
  const objectUrls = new Map();
  let dbPromise = null;
  let dbOpenFailed = false;
  let persistenceAvailable = mwtBgmIndexedDbSupported();
  let playerLoadPromise = null;
  let playerLoaded = false;
  let currentTrackId = '';
  let singleLoop = false;
  let playToken = 0;
  let lastOrderedSeq = 0;
  let pendingAutoplayRetry = false;
  const playlist = {
    context: '',
    mode: 'sequence',
    trackIds: [],
    index: -1,
  };

  mwtBgmEnsureStyles();

  // HTML5 音频播放器（挂在 document.body 下，stability-guard 会按 audio 标签联动后台静音）。
  const audio = document.createElement('audio');
  audio.setAttribute('data-mwt-bgm-audio', '');
  audio.preload = 'auto';
  audio.style.display = 'none';
  const mountAudio = () => {
    try {
      if (document.body && !audio.isConnected) document.body.append(audio);
    } catch {}
  };
  if (document.body) mountAudio();
  else window.addEventListener('DOMContentLoaded', mountAudio, { once: true });

  audio.addEventListener('ended', () => {
    handleEnded();
  });
  audio.addEventListener('error', () => {
    // 曲目损坏或缺失时静默失败，保持壳层稳定。
  });

  function allTracks() {
    return defaultTracks.concat(Array.from(playerTracks.values()));
  }

  function findTrack(rawKey) {
    const key = String(rawKey == null ? '' : rawKey).trim();
    if (!key) return null;
    for (const track of defaultTracks) {
      if (track.id === key) return track;
      if (Array.isArray(track.aliases) && track.aliases.includes(key)) return track;
    }
    const direct = playerTracks.get(key);
    if (direct) return direct;
    for (const track of playerTracks.values()) {
      if (Array.isArray(track.aliases) && track.aliases.includes(key)) return track;
    }
    return null;
  }

  function getDb() {
    if (!mwtBgmIndexedDbSupported() || dbOpenFailed) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = mwtBgmOpenDb().then(
        db => {
          persistenceAvailable = true;
          return db;
        },
        () => {
          dbOpenFailed = true;
          persistenceAvailable = false;
          return null;
        },
      );
    }
    return dbPromise;
  }

  function revokeObjectUrl(id) {
    const url = objectUrls.get(id);
    if (!url) return;
    try { URL.revokeObjectURL(url); } catch {}
    objectUrls.delete(id);
  }

  async function getTrackUrl(track) {
    if (!track) throw new Error('missing track');
    const id = String(track.id);
    const cached = objectUrls.get(id);
    if (cached) return cached;
    let blob = null;
    if (track.context === 'player' || id.startsWith('player:')) {
      const record = playerTracks.get(id) || track;
      blob = record && record.blob ? record.blob : null;
      if (!blob) throw new Error('missing player track blob: ' + id);
    } else {
      const rel = 'bgm/default/' + String(track.file || `${id}.mp3`);
      blob = await readDefaultTrackBlob(rel);
      if (!blob) throw new Error('missing ' + rel);
    }
    const url = URL.createObjectURL(blob);
    objectUrls.set(id, url);
    return url;
  }

  function isPlayingNow() {
    return !audio.paused && !audio.ended && Boolean(currentTrackId);
  }

  function bindGestureResume() {
    if (bindGestureResume.bound) return;
    bindGestureResume.bound = true;
    const retry = () => {
      if (!pendingAutoplayRetry || !currentTrackId) return;
      pendingAutoplayRetry = false;
      if (audio.paused && !audio.ended) safePlay(playToken);
    };
    window.addEventListener('pointerdown', retry, true);
    window.addEventListener('keydown', retry, true);
  }

  function safePlay(token) {
    if (token != null && token !== playToken) return Promise.resolve(false);
    let result = null;
    try {
      result = audio.play();
    } catch {
      if (token == null || token === playToken) {
        pendingAutoplayRetry = true;
        bindGestureResume();
      }
      return Promise.resolve(false);
    }
    if (!result || typeof result.then !== 'function') {
      pendingAutoplayRetry = false;
      return Promise.resolve(true);
    }
    return result.then(
      () => {
        if (token == null || token === playToken) pendingAutoplayRetry = false;
        return true;
      },
      err => {
        if (token != null && token !== playToken) return false;
        if (err && err.name === 'AbortError') return false;
        pendingAutoplayRetry = true;
        bindGestureResume();
        return false;
      },
    );
  }

  async function playTrack(track, playOptions = {}) {
    if (!track) return false;
    const token = playOptions.token != null ? playOptions.token : ++playToken;
    if (token !== playToken) return false;
    currentTrackId = String(track.id);
    singleLoop = Boolean(playOptions.single);
    pendingAutoplayRetry = false;
    let url = '';
    try {
      url = await getTrackUrl(track);
    } catch (err) {
      if (token === playToken) currentTrackId = '';
      try { console.warn('[MWT-BGM] 无法加载曲目：', track.id, err); } catch {}
      return false;
    }
    if (token !== playToken) return false;
    try {
      audio.src = url;
      audio.load();
    } catch {}
    return safePlay(token);
  }

  function playPlaylistIndex(index) {
    const ids = playlist.trackIds;
    if (!ids.length) return Promise.resolve(false);
    const len = ids.length;
    const safeIndex = ((Number(index) % len) + len) % len;
    const track = findTrack(ids[safeIndex]);
    if (!track) return Promise.resolve(false);
    playlist.index = safeIndex;
    singleLoop = false;
    const token = ++playToken;
    return playTrack(track, { single: false, token });
  }

  function pickRandomPlaylistIndex(avoidCurrent) {
    const ids = playlist.trackIds;
    const len = ids.length;
    if (len <= 0) return -1;
    if (len === 1) return 0;
    let current = playlist.index;
    if (current < 0 || current >= len) current = ids.indexOf(currentTrackId);
    if (!avoidCurrent || current < 0) return Math.floor(Math.random() * len);
    let next = Math.floor(Math.random() * (len - 1));
    if (next >= current) next += 1;
    return next;
  }

  function handleEnded() {
    if (!currentTrackId) return;
    if (singleLoop) {
      try { audio.currentTime = 0; } catch {}
      safePlay(playToken);
      return;
    }
    const ids = playlist.trackIds;
    if (!ids.length) {
      try { audio.currentTime = 0; } catch {}
      safePlay(playToken);
      return;
    }
    if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= ids.length) current = ids.indexOf(currentTrackId);
      playPlaylistIndex(current >= 0 ? current : 0);
      return;
    }
    let nextIndex = -1;
    if (playlist.mode === 'random') {
      nextIndex = pickRandomPlaylistIndex(true);
    } else {
      let current = playlist.index;
      if (current < 0 || current >= ids.length) current = ids.indexOf(currentTrackId);
      nextIndex = current < 0 ? 0 : (current + 1) % ids.length;
    }
    if (nextIndex >= 0) playPlaylistIndex(nextIndex);
  }

  function stopInternal(clearPlaylist = true) {
    playToken++;
    pendingAutoplayRetry = false;
    currentTrackId = '';
    singleLoop = false;
    if (clearPlaylist) {
      playlist.context = '';
      playlist.mode = 'sequence';
      playlist.trackIds = [];
      playlist.index = -1;
    }
    try { audio.pause(); } catch {}
    try {
      audio.removeAttribute('src');
      audio.load();
    } catch {}
  }

  async function restartCurrentIfAny() {
    if (!currentTrackId) return false;
    const track = findTrack(currentTrackId);
    if (!track) return false;
    const token = ++playToken;
    return playTrack(track, { single: singleLoop, token });
  }

  function tvGetStatus() {
    return {
      ready: true,
      playing: !audio.paused && !audio.ended && Boolean(currentTrackId),
      paused: Boolean(audio.paused),
      label: currentTrackId || '',
      position: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    };
  }

  function acceptOrderedSeq(parameters) {
    const raw = parameters && typeof parameters.get === 'function' ? parameters.get('seq') : null;
    if (raw == null || raw === '') return true;
    const seq = Number(raw);
    if (!Number.isFinite(seq)) return true;
    if (seq < lastOrderedSeq) return false;
    lastOrderedSeq = seq;
    return true;
  }

  async function startPlaylist(parameters) {
    const context = String(parameters.get('context') || 'main');
    const mode = mwtBgmNormalizeMode(parameters.get('mode'));
    const trackIds = mwtBgmParseTrackIds(parameters.get('tracks'), findTrack);
    const forceRaw = String(parameters.get('force') || '');
    const force = /^(1|true|yes)$/i.test(forceRaw);
    const wasPlaying = isPlayingNow();
    const previousCurrent = currentTrackId;
    playlist.context = context;
    playlist.mode = mode;
    playlist.trackIds = trackIds;
    if (!trackIds.length) {
      stopInternal(true);
      return;
    }
    const previousIndex = previousCurrent ? trackIds.indexOf(previousCurrent) : -1;
    const shouldSwitch = force || !wasPlaying || previousIndex < 0;
    if (!shouldSwitch) {
      playlist.index = previousIndex;
      singleLoop = false;
      return;
    }
    singleLoop = false;
    let startIndex = 0;
    if (mode === 'random') {
      startIndex = Math.floor(Math.random() * trackIds.length);
    } else if (!force && previousIndex >= 0) {
      startIndex = previousIndex;
    }
    await playPlaylistIndex(startIndex);
  }

  async function updatePlaylist(parameters) {
    const context = String(parameters.get('context') || playlist.context || 'main');
    const mode = mwtBgmNormalizeMode(parameters.get('mode'));
    const trackIds = mwtBgmParseTrackIds(parameters.get('tracks'), findTrack);
    if (!trackIds.length) {
      stopInternal(true);
      return;
    }
    playlist.context = context;
    playlist.mode = mode;
    playlist.trackIds = trackIds;
    const index = currentTrackId ? trackIds.indexOf(currentTrackId) : -1;
    if (index >= 0) {
      playlist.index = index;
      singleLoop = false;
    } else {
      playlist.index = -1;
    }
  }

  async function nextTrack() {
    if (!playlist.trackIds.length) {
      await restartCurrentIfAny();
      return;
    }
    let nextIndex = 0;
    if (playlist.mode === 'random') {
      nextIndex = pickRandomPlaylistIndex(true);
    } else if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      nextIndex = current >= 0 ? current : 0;
    } else {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      nextIndex = current < 0 ? 0 : (current + 1) % playlist.trackIds.length;
    }
    await playPlaylistIndex(nextIndex);
  }

  async function previousTrack() {
    if (!playlist.trackIds.length) {
      await restartCurrentIfAny();
      return;
    }
    let previousIndex = 0;
    if (playlist.mode === 'random') {
      previousIndex = pickRandomPlaylistIndex(true);
    } else if (playlist.mode === 'single') {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      previousIndex = current >= 0 ? current : 0;
    } else {
      let current = playlist.index;
      if (current < 0 || current >= playlist.trackIds.length) current = playlist.trackIds.indexOf(currentTrackId);
      previousIndex = current < 0 ? playlist.trackIds.length - 1 : (current - 1 + playlist.trackIds.length) % playlist.trackIds.length;
    }
    await playPlaylistIndex(previousIndex);
  }

  function getCatalogMetadata() {
    return allTracks().map(mwtBgmMetaFromTrack);
  }

  async function ensurePlayerLibraryLoaded() {
    if (!playerLoadPromise) playerLoadPromise = loadPlayerLibrary();
    return playerLoadPromise;
  }

  async function loadPlayerLibrary() {
    if (!mwtBgmIndexedDbSupported()) {
      persistenceAvailable = false;
      dbOpenFailed = true;
      playerLoaded = true;
      renderLibraryList();
      return;
    }
    const db = await getDb();
    if (!db) {
      persistenceAvailable = false;
      playerLoaded = true;
      renderLibraryList();
      return;
    }
    try {
      const records = await mwtBgmIdbReadAll(db);
      for (const raw of records) {
        const record = mwtBgmNormalizePlayerRecord(raw);
        if (record && !playerTracks.has(record.id)) playerTracks.set(record.id, record);
      }
      persistenceAvailable = true;
    } catch {
      persistenceAvailable = false;
    }
    playerLoaded = true;
    renderLibraryList();
  }

  // ---- 玩家曲库管理弹窗 ----
  const modalEl = document.createElement('div');
  modalEl.id = MWT_BGM_MODAL_ID;
  modalEl.className = 'mwt-bgm-modal';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-bgm-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-bgm-title">
      <div class="mwt-bgm-header">
        <h2 id="mwt-bgm-title">玩家曲库管理（<b>本地导入歌曲</b>）</h2>
        <button type="button" class="mwt-bgm-close" data-bgm-action="close">关闭</button>
      </div>
      <div class="mwt-bgm-body">
        <div class="mwt-bgm-toolbar">
          <button type="button" class="mwt-bgm-btn is-primary" data-bgm-action="import">+ 导入本地音频（支持多选 MP3/OGG/WAV/M4A）</button>
          <button type="button" class="mwt-bgm-btn is-danger" data-bgm-action="clear">清空全部导入歌曲</button>
          <input type="file" multiple accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac,.aac" data-bgm-file-input hidden>
        </div>
        <div class="mwt-bgm-hint">导入完成后关闭本窗口，在游戏内歌单界面点一次「刷新曲库」即可看到新歌并勾选加入歌单。</div>
        <div class="mwt-bgm-warning" data-bgm-persistence-warning hidden>${MWT_BGM_PERSIST_HINT}</div>
        <div class="mwt-bgm-status" data-bgm-status hidden></div>
        <div class="mwt-bgm-list" data-bgm-list></div>
      </div>
    </div>
  `;
  document.body?.append(modalEl);

  const modalListEl = modalEl.querySelector('[data-bgm-list]');
  const modalStatusEl = modalEl.querySelector('[data-bgm-status]');
  const fileInput = modalEl.querySelector('[data-bgm-file-input]');

  function showModalStatus(text, tone) {
    if (!modalStatusEl) return;
    modalStatusEl.textContent = text || '';
    modalStatusEl.hidden = !text;
    if (tone) modalStatusEl.dataset.tone = tone;
    else delete modalStatusEl.dataset.tone;
  }

  function renderLibraryList() {
    if (!modalListEl) return;
    const tracks = Array.from(playerTracks.values()).sort((a, b) => {
      const at = Number(a.createdAt) || 0;
      const bt = Number(b.createdAt) || 0;
      if (at !== bt) return at - bt;
      return String(a.id).localeCompare(String(b.id));
    });
    if (!tracks.length) {
      modalListEl.innerHTML = '<div class="mwt-bgm-empty">尚未导入本地歌曲。点击上方「+ 导入本地音频」添加你的 MP3 / OGG / WAV / M4A 文件，导入后可在此试听或删除。</div>';
    } else {
      modalListEl.innerHTML = tracks.map(record => {
        const idAttr = mwtBgmEscapeHtml(record.id);
        const title = mwtBgmEscapeHtml(record.title || record.fileName || record.id);
        const fileName = mwtBgmEscapeHtml(record.fileName || '');
        const metaParts = [];
        if (fileName && fileName !== title) metaParts.push(fileName);
        metaParts.push(mwtBgmFormatSize(record.size));
        if (record.mimeType) metaParts.push(mwtBgmEscapeHtml(record.mimeType));
        return `
          <div class="mwt-bgm-row" data-bgm-track-id="${idAttr}">
            <div class="mwt-bgm-row-main">
              <b class="mwt-bgm-row-title">${title}</b>
              <span class="mwt-bgm-row-meta">${metaParts.join(' · ')}</span>
            </div>
            <div class="mwt-bgm-row-actions">
              <button type="button" class="mwt-bgm-btn" data-bgm-preview="${idAttr}">试听</button>
              <button type="button" class="mwt-bgm-btn is-danger" data-bgm-delete="${idAttr}">删除</button>
            </div>
          </div>
        `;
      }).join('');
    }
    const warningEl = modalEl.querySelector('[data-bgm-persistence-warning]');
    if (warningEl) warningEl.hidden = persistenceAvailable;
  }

  function openLibraryModal() {
    try {
      if (document.body && !modalEl.isConnected) document.body.append(modalEl);
    } catch {}
    modalEl.hidden = false;
    renderLibraryList();
  }

  function closeLibraryModal() {
    modalEl.hidden = true;
  }

  function previewPlayerTrack(id) {
    const track = findTrack(id);
    if (!track) return;
    singleLoop = true;
    const token = ++playToken;
    playTrack(track, { single: true, token });
  }

  async function importFiles(fileList) {
    const incoming = [];
    if (fileList) {
      if (typeof fileList.length === 'number') {
        for (let i = 0; i < fileList.length; i++) incoming.push(fileList[i]);
      } else if (typeof fileList === 'object' && typeof fileList.name === 'string') {
        incoming.push(fileList);
      } else if (typeof fileList[Symbol.iterator] === 'function') {
        for (const file of fileList) incoming.push(file);
      }
    }
    const accepted = [];
    let skipped = 0;
    for (const file of incoming) {
      if (!file) continue;
      if (mwtBgmIsAudioFile(file)) accepted.push(file);
      else skipped++;
    }
    const now = Date.now();
    const added = [];
    for (let idx = 0; idx < accepted.length; idx++) {
      const file = accepted[idx];
      let suffix = idx;
      let id = 'player:' + now + '_' + suffix;
      while (playerTracks.has(id)) {
        suffix++;
        id = 'player:' + now + '_' + suffix;
      }
      const fileName = String(file.name || ('track_' + suffix + '.mp3'));
      const record = {
        id,
        title: mwtBgmTitleFromFileName(fileName),
        group: '玩家导入',
        context: 'player',
        default_main: false,
        default_battle: false,
        main_order: 0,
        battle_order: 0,
        aliases: [],
        fileName,
        mimeType: String(file.type || mwtBgmGuessMimeType(fileName)),
        size: Number(file.size) || 0,
        createdAt: now,
        blob: file,
      };
      playerTracks.set(id, record);
      added.push(record);
    }
    if (added.length) {
      const db = await getDb();
      if (db) {
        try {
          await mwtBgmIdbRunTransaction(db, 'readwrite', store => {
            for (const record of added) store.put(record);
          });
          persistenceAvailable = true;
        } catch {
          persistenceAvailable = false;
        }
      } else {
        persistenceAvailable = false;
      }
    }
    renderLibraryList();
    return {
      ok: true,
      added: added.length,
      skipped,
      tracks: added.map(mwtBgmMetaFromTrack),
    };
  }

  async function deleteTrack(id) {
    const key = String(id == null ? '' : id);
    if (!playerTracks.has(key)) return { ok: false, error: 'track not found' };
    if (currentTrackId === key) stopInternal(false);
    playerTracks.delete(key);
    playlist.trackIds = playlist.trackIds.filter(tid => tid !== key);
    if (currentTrackId) {
      const idx = playlist.trackIds.indexOf(currentTrackId);
      playlist.index = idx >= 0 ? idx : -1;
    } else if (playlist.index >= playlist.trackIds.length) {
      playlist.index = -1;
    }
    revokeObjectUrl(key);
    const db = await getDb();
    if (db) {
      try {
        await mwtBgmIdbRunTransaction(db, 'readwrite', store => store.delete(key));
        persistenceAvailable = true;
      } catch {
        persistenceAvailable = false;
      }
    } else {
      persistenceAvailable = false;
    }
    renderLibraryList();
    return { ok: true };
  }

  async function clearAllPlayerTracks() {
    const ids = Array.from(playerTracks.keys());
    if (currentTrackId && ids.includes(currentTrackId)) stopInternal(false);
    for (const id of ids) {
      playerTracks.delete(id);
      revokeObjectUrl(id);
    }
    playlist.trackIds = playlist.trackIds.filter(tid => !ids.includes(tid));
    if (playlist.index >= playlist.trackIds.length) playlist.index = -1;
    if (ids.length) {
      const db = await getDb();
      if (db) {
        try {
          await mwtBgmIdbRunTransaction(db, 'readwrite', store => store.clear());
          persistenceAvailable = true;
        } catch {
          persistenceAvailable = false;
        }
      } else {
        persistenceAvailable = false;
      }
    }
    renderLibraryList();
    return { ok: true, removed: ids.length };
  }

  modalEl.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    const actionEl = target ? target.closest('[data-bgm-action]') : null;
    if (actionEl) {
      const action = actionEl.getAttribute('data-bgm-action');
      if (action === 'close') {
        closeLibraryModal();
        return;
      }
      if (action === 'import') {
        try { fileInput?.click(); } catch {}
        return;
      }
      if (action === 'clear') {
        clearAllPlayerTracks().then(res => {
          showModalStatus(res.removed > 0 ? `已清空 ${res.removed} 首导入歌曲` : '当前没有导入歌曲', res.removed > 0 ? 'ok' : 'warn');
        }).catch(() => {});
        return;
      }
    }
    const previewEl = target ? target.closest('[data-bgm-preview]') : null;
    if (previewEl) {
      previewPlayerTrack(previewEl.getAttribute('data-bgm-preview'));
      return;
    }
    const deleteEl = target ? target.closest('[data-bgm-delete]') : null;
    if (deleteEl) {
      deleteTrack(deleteEl.getAttribute('data-bgm-delete')).then(res => {
        if (res && res.ok) showModalStatus('已删除该导入歌曲', 'ok');
      }).catch(() => {});
      return;
    }
    if (event.target === modalEl) closeLibraryModal();
  });

  fileInput?.addEventListener('change', () => {
    const files = fileInput.files ? Array.from(fileInput.files) : [];
    fileInput.value = '';
    if (!files.length) return;
    importFiles(files).then(res => {
      if (res.added > 0) {
        const skippedText = res.skipped > 0 ? `，跳过 ${res.skipped} 个非音频文件` : '';
        showModalStatus(`已导入 ${res.added} 首歌曲${skippedText}`, 'ok');
      } else {
        showModalStatus('未发现可导入的音频文件（支持 MP3 / OGG / WAV / M4A）', 'warn');
      }
    }).catch(() => {});
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) {
      event.preventDefault();
      closeLibraryModal();
    }
  });

  // ---- /api/bgm/* ----
  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }

  async function handleApi(apiPath, requestUrl, init) {
    const rawPath = String(apiPath == null ? '' : apiPath).replace(/^\/+/, '');
    const question = rawPath.indexOf('?');
    const endpoint = question >= 0 ? rawPath.slice(0, question) : rawPath;
    const parameters = mwtBgmExtractQuery(requestUrl, apiPath);

    if (endpoint === 'api/bgm/status') {
      return jsonResponse(tvGetStatus());
    }
    if (endpoint === 'api/bgm/catalog' || endpoint === 'api/bgm/catalog/rescan') {
      await ensurePlayerLibraryLoaded();
      return jsonResponse({ tracks: getCatalogMetadata() });
    }
    if (endpoint === 'api/bgm/player-library/open') {
      openLibraryModal();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/play') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      const track = findTrack(parameters.get('label'));
      if (!track) return jsonResponse({ ok: false }, 404);
      playlist.context = '';
      playlist.mode = 'sequence';
      playlist.trackIds = [];
      playlist.index = -1;
      singleLoop = true;
      const token = ++playToken;
      await playTrack(track, { single: true, token });
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/track/play') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      const track = findTrack(parameters.get('id'));
      if (!track) return jsonResponse({ ok: false }, 404);
      const playlistIndex = playlist.trackIds.indexOf(track.id);
      if (playlistIndex >= 0) {
        playlist.index = playlistIndex;
        singleLoop = false;
        const token = ++playToken;
        await playTrack(track, { single: false, token });
      } else {
        singleLoop = true;
        const token = ++playToken;
        await playTrack(track, { single: true, token });
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/playlist/start') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      await startPlaylist(parameters);
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/playlist/update') {
      await updatePlaylist(parameters);
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/volume') {
      const value = Number(parameters.get('value'));
      if (Number.isFinite(value)) audio.volume = Math.max(0, Math.min(1, value));
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/seek') {
      const seconds = Number(parameters.get('seconds'));
      if (Number.isFinite(seconds)) {
        try { audio.currentTime = Math.max(0, seconds); } catch {}
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/pause') {
      pendingAutoplayRetry = false;
      try { audio.pause(); } catch {}
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/resume') {
      if (currentTrackId) {
        if (audio.ended) {
          try { audio.currentTime = 0; } catch {}
        }
        safePlay(playToken);
      }
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/previous') {
      await previousTrack();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/next') {
      await nextTrack();
      return jsonResponse({ ok: true });
    }
    if (endpoint === 'api/bgm/stop') {
      if (!acceptOrderedSeq(parameters)) return jsonResponse({ ok: true });
      stopInternal(true);
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ ok: false, error: 'unknown endpoint' }, 404);
  }

  const controller = {
    modalEl,
    audio,
    handleApi,
    openLibraryModal,
    closeLibraryModal,
    importFiles,
    deleteTrack,
    getCatalog: async () => {
      await ensurePlayerLibraryLoaded();
      const tracks = getCatalogMetadata();
      // 兼容直接遍历数组与读取 .tracks 两种用法（非枚举，避免影响序列化/深比较）。
      try {
        Object.defineProperty(tracks, 'tracks', { value: tracks, enumerable: false, configurable: true });
      } catch {}
      return tracks;
    },
    getStatus: tvGetStatus,
    getDebugState: () => ({
      playerLoaded,
      persistenceAvailable,
      playerTrackCount: playerTracks.size,
      defaultTrackCount: defaultTracks.length,
      modalOpen: !modalEl.hidden,
      playlist: {
        context: playlist.context,
        mode: playlist.mode,
        index: playlist.index,
        trackIds: playlist.trackIds.slice(),
      },
      currentTrackId,
      singleLoop,
      lastOrderedSeq,
      pendingAutoplayRetry,
    }),
  };

  window.__mwtBgm = controller;
  // 启动时自动异步读取 IndexedDB 里的玩家曲库。
  ensurePlayerLibraryLoaded();
  return controller;
}
// ---- fps-control.mjs ----
// M5 高刷补帧与帧率控制：档位持久化、实时帧率统计、帧时间日志导出与深色弹窗 UI。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_FPS / mwtFps 前缀避免与 M2/M3/M4 模块冲突。

const MWT_FPS_STORAGE_KEY = 'mwt3:fps-mode';
const MWT_FPS_DEFAULT_MODE = '60';
const MWT_FPS_MAX_AUTO_FPS = 240;
const MWT_FPS_STYLE_ID = 'mwt-fps-ui-styles';
const MWT_FPS_MAX_LOG_ENTRIES = 3600;
const MWT_FPS_MODAL_ID = 'mwt-fps-modal';

const MWT_FPS_MODES = [
  {
    mode: '60',
    title: '60Hz 温和（默认起步）',
    desc: '每逻辑帧补 1 帧，省电稳妥，推荐作为起步基线',
    buttonText: '补帧 60Hz',
    enabled: true,
    targetFps: 60,
  },
  {
    mode: '120',
    title: '120Hz 流畅',
    desc: '连续补帧至 120Hz，适合 120/144Hz 显示器',
    buttonText: '补帧 120Hz',
    enabled: true,
    targetFps: 120,
  },
  {
    mode: '144',
    title: '144Hz 高刷',
    desc: '连续补帧至 144Hz，拉满主流电竞高刷屏',
    buttonText: '补帧 144Hz',
    enabled: true,
    targetFps: 144,
  },
  {
    mode: '240',
    title: '240Hz 极速',
    desc: '连续补帧至 240Hz，适合 240Hz 高刷显示器或旗舰高刷屏',
    buttonText: '补帧 240Hz',
    enabled: true,
    targetFps: 240,
  },
  {
    mode: 'auto',
    title: '自动（匹配显示器）',
    desc: '自动跟随当前屏幕刷新率（最高封顶 240Hz；iOS 浏览器受系统限制默认 60Hz）',
    buttonText: '补帧 自动',
    enabled: true,
    targetFps: 240,
  },
  {
    mode: 'off',
    title: '关闭（原版 30Hz）',
    desc: '关闭补帧，完全按原版 30Hz 输出，挂机最省电',
    buttonText: '补帧 关',
    enabled: false,
    targetFps: 30,
  },
];

function mwtFpsFindMode(mode) {
  return MWT_FPS_MODES.find(item => item.mode === mode) || null;
}

function mwtFpsBuildConfig(mode) {
  const def = mwtFpsFindMode(mode) || mwtFpsFindMode(MWT_FPS_DEFAULT_MODE);
  return {
    mode: def.mode,
    enabled: def.enabled,
    targetFps: def.targetFps,
    maxAutoFps: MWT_FPS_MAX_AUTO_FPS,
  };
}

function mwtFpsReadStoredMode() {
  try {
    const raw = window.localStorage.getItem(MWT_FPS_STORAGE_KEY);
    if (mwtFpsFindMode(raw)) return raw;
  } catch {}
  return MWT_FPS_DEFAULT_MODE;
}

function mwtFpsWriteStoredMode(mode) {
  try {
    window.localStorage.setItem(MWT_FPS_STORAGE_KEY, mode);
  } catch {}
}

function mwtFpsFormatMs(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

function mwtFpsInjectStyles() {
  if (document.getElementById(MWT_FPS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_FPS_STYLE_ID;
  style.textContent = `
    .mwt-fps-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147482600;
      background: rgba(6, 10, 16, 0.78);
      backdrop-filter: blur(3px);
      display: grid;
      place-items: center;
      padding: 16px;
    }
    .mwt-fps-backdrop[hidden] { display: none; }
    .mwt-fps-dialog {
      width: min(720px, 100%);
      max-height: min(90dvh, 840px);
      display: flex;
      flex-direction: column;
      background: #101924;
      color: #d6e2ec;
      border: 1px solid #30455c;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-fps-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-fps-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-fps-header h2 b { color: #ff9d50; }
    .mwt-fps-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-fps-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-fps-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .mwt-fps-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
    }
    .mwt-fps-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      text-align: left;
      background: #141f2d;
      color: #d6e2ec;
      border: 1px solid #2b3f55;
      border-radius: 8px;
      padding: 12px 13px;
      cursor: pointer;
      font: inherit;
    }
    .mwt-fps-card:hover { border-color: #4d6b89; }
    .mwt-fps-card.is-active {
      border-color: #ff9d50;
      background: rgba(255, 157, 80, 0.12);
      box-shadow: 0 0 0 1px rgba(255, 157, 80, 0.35) inset;
    }
    .mwt-fps-card-title {
      font-size: 14px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-fps-card.is-active .mwt-fps-card-title { color: #ffb27a; }
    .mwt-fps-card-desc {
      font-size: 12px;
      line-height: 1.45;
      color: #93a7ba;
    }
    .mwt-fps-tip {
      margin: 0;
      padding: 10px 12px;
      border-radius: 7px;
      background: #132132;
      border: 1px solid #29435e;
      color: #9fb7cd;
      font-size: 12px;
      line-height: 1.55;
    }
    .mwt-fps-metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 8px 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #141f2d;
      border: 1px solid #26384c;
      font-size: 13px;
    }
    .mwt-fps-metric {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-fps-metric span { color: #8fa3b6; }
    .mwt-fps-metric b {
      color: #e8f1f8;
      font: 600 13px/1.4 ui-monospace, Consolas, monospace;
      white-space: nowrap;
    }
    .mwt-fps-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-fps-btn {
      background: #242f3c;
      color: #fff;
      border: 1px solid #445970;
      padding: 6px 14px;
      border-radius: 5px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-fps-btn:hover { border-color: #ff9d50; }
    .mwt-fps-btn[data-fps-action="export"] {
      background: rgba(255, 157, 80, 0.16);
      border-color: #ff9d50;
      color: #ffd7b5;
    }
  `;
  document.head.append(style);
}

function mountFpsControl(options = {}) {
  const { button, statsEl, statusEl, state } = options || {};
  const targetState = state || window.__mwtState || (window.__mwtState = {});
  void statusEl;

  mwtFpsInjectStyles();

  const previous = window.__mwtFps;
  if (previous && previous.modalEl && previous.modalEl.parentNode) {
    try { previous.modalEl.remove(); } catch {}
  }

  const log = [];
  let currentMode = mwtFpsReadStoredMode();
  let currentConfig = mwtFpsBuildConfig(currentMode);
  let extraFrameCount = 0;
  let frameSeen = 0;
  let lastStatsPaintAt = 0;
  let lastModalPaintAt = 0;

  const modalEl = document.createElement('div');
  modalEl.id = MWT_FPS_MODAL_ID;
  modalEl.className = 'mwt-fps-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-fps-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-fps-title">
      <div class="mwt-fps-header">
        <h2 id="mwt-fps-title">高刷补帧与帧率控制（<b>M5</b>）</h2>
        <button type="button" class="mwt-fps-close" data-fps-action="close">关闭</button>
      </div>
      <div class="mwt-fps-body">
        <div class="mwt-fps-cards">
          ${MWT_FPS_MODES.map(item => `
            <button type="button" class="mwt-fps-card" data-fps-mode="${item.mode}" aria-pressed="false">
              <span class="mwt-fps-card-title">${item.title}</span>
              <span class="mwt-fps-card-desc">${item.desc}</span>
            </button>
          `).join('')}
        </div>
        <p class="mwt-fps-tip">温馨提示：游戏物理、伤害与冷却始终严格锁死原版 30Hz 不变；实际渲染帧率不会超过显示器物理刷新率（240Hz 档位预留给后续高刷设备实测）。</p>
        <div class="mwt-fps-metrics">
          <div class="mwt-fps-metric"><span>渲染帧率</span><b data-fps-metric="renderFps">0 fps</b></div>
          <div class="mwt-fps-metric"><span>逻辑帧率</span><b data-fps-metric="logicFps">0 Hz</b></div>
          <div class="mwt-fps-metric"><span>逻辑耗时</span><b data-fps-metric="playMs">均值 0.00 / 峰值 0.00 ms</b></div>
          <div class="mwt-fps-metric"><span>绘制耗时</span><b data-fps-metric="drawMs">均值 0.00 / 峰值 0.00 ms</b></div>
          <div class="mwt-fps-metric"><span>已记录帧数</span><b data-fps-metric="logged">0 帧</b></div>
        </div>
        <div class="mwt-fps-footer">
          <button type="button" class="mwt-fps-btn" data-fps-action="export">导出帧时间日志 (.json)</button>
          <button type="button" class="mwt-fps-btn" data-fps-action="reset">重置统计</button>
          <button type="button" class="mwt-fps-btn" data-fps-action="close">关闭</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  const metricEl = key => modalEl.querySelector(`[data-fps-metric="${key}"]`);

  function getStats(now = performance.now()) {
    let renderCount = 0;
    let logicSum = 0;
    let playSum = 0;
    let drawSum = 0;
    let playMax = 0;
    let drawMax = 0;
    let windowCount = 0;
    for (let i = log.length - 1; i >= 0; i--) {
      const entry = log[i];
      if (now - entry.t > 1000) break;
      windowCount++;
      if (entry.drew) renderCount++;
      logicSum += entry.logicFrames;
      playSum += entry.playMs;
      drawSum += entry.drawMs;
      if (entry.playMs > playMax) playMax = entry.playMs;
      if (entry.drawMs > drawMax) drawMax = entry.drawMs;
    }
    return {
      mode: currentMode,
      renderFps: Math.round(renderCount),
      logicFps: Math.round(logicSum),
      avgPlayMs: windowCount ? playSum / windowCount : 0,
      maxPlayMs: playMax,
      avgDrawMs: windowCount ? drawSum / windowCount : 0,
      maxDrawMs: drawMax,
      windowCount,
      count: log.length,
      extraFrames: extraFrameCount,
      interpEnabled: Boolean(currentConfig.enabled),
    };
  }

  function paintStats(stats) {
    if (!statsEl) return;
    const playMs = Number(targetState.playMs ?? stats.avgPlayMs) || stats.avgPlayMs;
    const drawMs = Number(targetState.drawMs ?? stats.avgDrawMs) || stats.avgDrawMs;
    if (currentConfig.enabled) {
      statsEl.textContent =
        `渲染 ${stats.renderFps} fps · 逻辑 ${stats.logicFps || targetState.fps || 30} Hz · ` +
        `逻辑 ${mwtFpsFormatMs(playMs)} ms · 绘制 ${mwtFpsFormatMs(drawMs)} ms`;
    } else {
      statsEl.textContent =
        `30 Hz（原版）· 逻辑 ${mwtFpsFormatMs(playMs)} ms · 绘制 ${mwtFpsFormatMs(drawMs)} ms · ` +
        `累计帧 ${Number(targetState.frames) || 0}`;
    }
  }

  function paintModalMetrics(stats = getStats()) {
    const renderEl = metricEl('renderFps');
    if (renderEl) renderEl.textContent = `${stats.renderFps} fps`;
    const logicEl = metricEl('logicFps');
    if (logicEl) logicEl.textContent = `${stats.logicFps || targetState.fps || 30} Hz`;
    const playEl = metricEl('playMs');
    if (playEl) {
      playEl.textContent = `均值 ${mwtFpsFormatMs(stats.avgPlayMs)} / 峰值 ${mwtFpsFormatMs(stats.maxPlayMs)} ms`;
    }
    const drawEl = metricEl('drawMs');
    if (drawEl) {
      drawEl.textContent = `均值 ${mwtFpsFormatMs(stats.avgDrawMs)} / 峰值 ${mwtFpsFormatMs(stats.maxDrawMs)} ms`;
    }
    const loggedEl = metricEl('logged');
    if (loggedEl) loggedEl.textContent = `${stats.count} 帧（补帧 ${stats.extraFrames} 帧）`;
  }

  function syncCards() {
    for (const card of modalEl.querySelectorAll('[data-fps-mode]')) {
      const active = card.dataset.fpsMode === currentMode;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  let modalOpenedAt = 0;

  function open() {
    modalOpenedAt = performance.now();
    modalEl.hidden = false;
    const stats = getStats();
    lastModalPaintAt = performance.now();
    paintModalMetrics(stats);
    syncCards();
  }

  function close() {
    modalEl.hidden = true;
  }

  function getMode() {
    return currentMode;
  }

  function setMode(mode) {
    const def = mwtFpsFindMode(mode);
    const nextMode = def ? def.mode : MWT_FPS_DEFAULT_MODE;
    currentMode = nextMode;
    currentConfig = mwtFpsBuildConfig(nextMode);
    window.__mwtFpsConfig = { ...currentConfig };
    mwtFpsWriteStoredMode(nextMode);

    if (button) {
      button.disabled = false;
      button.textContent = (mwtFpsFindMode(nextMode) || MWT_FPS_MODES[0]).buttonText;
      button.title = '切换高刷补帧档位与查看帧率监测';
    }
    targetState.fpsMode = nextMode;
    targetState.interpEnabled = Boolean(currentConfig.enabled);
    if (!Number.isFinite(Number(targetState.extraFrames))) targetState.extraFrames = extraFrameCount;
    syncCards();

    try { window.__mwtWakeHost?.(); } catch {}

    const stats = getStats();
    paintStats(stats);
    if (!modalEl.hidden) {
      lastModalPaintAt = performance.now();
      paintModalMetrics(stats);
    }
    return { ...currentConfig };
  }

  function onFrameSnapshot(snapshot) {
    if (!snapshot) return;
    const now = performance.now();
    const logicFrames = Number(snapshot.frames) || 0;
    const entry = {
      t: Math.round(now),
      logicFrames,
      drew: Boolean(snapshot.drew),
      extraFrame: Boolean(snapshot.extraFrame),
      playMs: Number(snapshot.play) || 0,
      drawMs: Number(snapshot.draw) || 0,
      mode: currentMode,
    };
    log.push(entry);
    if (log.length > MWT_FPS_MAX_LOG_ENTRIES) {
      log.splice(0, log.length - MWT_FPS_MAX_LOG_ENTRIES);
    }
    if (entry.extraFrame) extraFrameCount++;
    frameSeen++;

    if (logicFrames > 0) {
      targetState.frames = (Number(targetState.frames) || 0) + logicFrames;
      targetState.ready = true;
    }
    const rate = Number(snapshot.frameRate) || 0;
    if (rate > 0) targetState.fps = rate;
    const play = Number(snapshot.play) || 0;
    if (play > 0) targetState.playMs = play;
    const draw = Number(snapshot.draw) || 0;
    if (draw > 0) targetState.drawMs = draw;

    const stats = getStats(now);
    targetState.renderFps = stats.renderFps;
    targetState.logicFps = stats.logicFps;
    targetState.fpsMode = currentMode;
    targetState.interpEnabled = Boolean(currentConfig.enabled);
    targetState.extraFrames = extraFrameCount;
    targetState.maxPlayMs = stats.maxPlayMs;
    targetState.maxDrawMs = stats.maxDrawMs;

    if (frameSeen <= 5 || now - lastStatsPaintAt >= 200) {
      lastStatsPaintAt = now;
      paintStats(stats);
    }
    if (!modalEl.hidden && now - lastModalPaintAt >= 300) {
      lastModalPaintAt = now;
      paintModalMetrics(stats);
    }
  }

  function clearFrameLog() {
    log.length = 0;
    extraFrameCount = 0;
    frameSeen = 0;
    lastStatsPaintAt = 0;
    const stats = getStats();
    targetState.extraFrames = 0;
    targetState.renderFps = 0;
    targetState.logicFps = 0;
    targetState.maxPlayMs = 0;
    targetState.maxDrawMs = 0;
    paintStats(stats);
    if (!modalEl.hidden) {
      lastModalPaintAt = performance.now();
      paintModalMetrics(stats);
    }
    return stats;
  }

  function exportFrameLog() {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: currentMode,
      config: { ...currentConfig },
      summary: getStats(),
      count: log.length,
      samples: log.map(entry => ({ ...entry })),
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      link.href = url;
      link.download = `mwt3-frame-times-${stamp}.json`;
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch {}
      }, 1000);
    } catch {}
    return payload;
  }

  function getFrameLog() {
    return log.map(entry => ({ ...entry }));
  }

  if (button) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (modalEl.hidden) open();
      else close();
    });
  }

  modalEl.addEventListener('click', event => {
    const target = event.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;
    const modeBtn = target.closest('[data-fps-mode]');
    if (modeBtn) {
      setMode(modeBtn.dataset.fpsMode);
      return;
    }
    const actionBtn = target.closest('[data-fps-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.fpsAction;
    if (action === 'close') close();
    else if (action === 'export') exportFrameLog();
    else if (action === 'reset') clearFrameLog();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });

  const controller = {
    getMode,
    setMode,
    getStats,
    getFrameLog,
    clearFrameLog,
    exportFrameLog,
    onFrameSnapshot,
    open,
    close,
    modalEl,
  };

  setMode(currentMode);
  window.__mwtFps = controller;
  return controller;
}
// ---- touch-controls.mjs ----
// M7 手机端触控手柄：4 种操控模式、键鼠共存、自定义按键布局与左摇杆下拉 S 键修复。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_TOUCH_ / mwtTouch 前缀避免与其他模块冲突。

const MWT_TOUCH_STORAGE_KEY = 'mwt3:touch-config-v1';
const MWT_TOUCH_STYLE_ID = 'mwt-touch-ui-styles';
const MWT_TOUCH_MODAL_ID = 'mwt-touch-modal';
const MWT_TOUCH_ROOT_ATTR = 'data-mwt-touch-root';

const MWT_TOUCH_KEYS = {
  left: { key: 'a', code: 'KeyA', keyCode: 65 },
  right: { key: 'd', code: 'KeyD', keyCode: 68 },
  jump: { key: 'w', code: 'KeyW', keyCode: 87 },
  interact: { key: 's', code: 'KeyS', keyCode: 83 },
  rocket: { key: 'q', code: 'KeyQ', keyCode: 81 },
  plasma: { key: 'e', code: 'KeyE', keyCode: 69 },
  change: { key: 'f', code: 'KeyF', keyCode: 70 },
  lighting: { key: ' ', code: 'Space', keyCode: 32 },
  weapon1: { key: '1', code: 'Digit1', keyCode: 49 },
  weapon2: { key: '2', code: 'Digit2', keyCode: 50 },
  weapon3: { key: '3', code: 'Digit3', keyCode: 51 },
  weapon4: { key: '4', code: 'Digit4', keyCode: 52 },
  weapon5: { key: '5', code: 'Digit5', keyCode: 53 },
  weapon6: { key: '6', code: 'Digit6', keyCode: 54 },
  weapon7: { key: '7', code: 'Digit7', keyCode: 55 },
  weapon8: { key: '8', code: 'Digit8', keyCode: 56 },
  menu: { key: 'Escape', code: 'Escape', keyCode: 27 },
};

const MWT_TOUCH_MODES = [
  { mode: 'dual-fixed', title: '1. 经典固定左右摇杆', desc: '左下固定移动摇杆 + 右下固定瞄准射击摇杆' },
  { mode: 'left-float', title: '2. 左半屏浮动摇杆 + 右固定摇杆', desc: '左半屏滑动唤出移动摇杆，轻点可穿透点击界面' },
  { mode: 'right-float', title: '3. 左固定摇杆 + 右半屏浮动摇杆', desc: '左固定移动摇杆 + 右半屏滑动瞄准，轻点可穿透点击界面' },
  { mode: 'full-aim', title: '4. 左摇杆 + 全屏直触瞄准射击', desc: '左固定移动摇杆，其余画面任意位置直触瞄准射击' },
];

const MWT_TOUCH_DEFAULT_POSITIONS = {
  leftStick: { x: 10, y: 74 },
  rightStick: { x: 90, y: 74 },
  jump: { x: 73, y: 82 },
  interact: { x: 26, y: 84 },
  rocket: { x: 73, y: 63 },
  plasma: { x: 81, y: 53 },
  change: { x: 90, y: 50 },
  lighting: { x: 65, y: 73 },
  weapon1: { x: 34, y: 12 },
  weapon2: { x: 41, y: 12 },
  weapon3: { x: 48, y: 12 },
  weapon4: { x: 55, y: 12 },
  weapon5: { x: 62, y: 12 },
  weapon6: { x: 69, y: 12 },
  weapon7: { x: 76, y: 12 },
  weapon8: { x: 83, y: 12 },
  menu: { x: 93, y: 10 },
  pill: { x: 50, y: 4.5 },
};

function mwtTouchClamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function mwtTouchDetectEnabled() {
  try {
    return Boolean((navigator.maxTouchPoints > 0) || window.matchMedia?.('(pointer: coarse)').matches);
  } catch {
    return false;
  }
}

function mwtTouchDefaultConfig() {
  return {
    enabled: mwtTouchDetectEnabled(),
    mode: 'dual-fixed',
    downTriggerS: false,
    showJumpBtn: true,
    showInteractBtn: true,
    upTriggerW: false,
    mouseSimulateTouch: false,
    hoverMode: false,
    backgroundRun: true,
    backgroundMute: true,
    scale: 1,
    opacity: 0.68,
    collapsed: false,
    positions: JSON.parse(JSON.stringify(MWT_TOUCH_DEFAULT_POSITIONS)),
  };
}

function mwtTouchReadConfig() {
  const base = mwtTouchDefaultConfig();
  try {
    const raw = window.localStorage.getItem(MWT_TOUCH_STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return base;
    if (typeof saved.enabled === 'boolean') base.enabled = saved.enabled;
    if (MWT_TOUCH_MODES.some(item => item.mode === saved.mode)) base.mode = saved.mode;
    for (const key of ['showJumpBtn', 'showInteractBtn', 'mouseSimulateTouch', 'collapsed', 'backgroundRun', 'backgroundMute']) {
      if (typeof saved[key] === 'boolean') base[key] = saved[key];
    }
    // 摇杆方向触发为派生字段：仅在不显示对应独立按键时启用，兼容旧存档并避免状态矛盾。
    base.upTriggerW = !base.showJumpBtn;
    base.downTriggerS = !base.showInteractBtn;
    if (Number.isFinite(Number(saved.scale))) base.scale = mwtTouchClamp(saved.scale, 0.7, 1.4);
    if (Number.isFinite(Number(saved.opacity))) base.opacity = mwtTouchClamp(saved.opacity, 0.25, 0.95);
    if (saved.positions && typeof saved.positions === 'object') {
      for (const id of Object.keys(base.positions)) {
        const pos = saved.positions[id];
        if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
          base.positions[id] = {
            x: mwtTouchClamp(pos.x, 2, 98),
            y: mwtTouchClamp(pos.y, 2, 98),
          };
        }
      }
    }
  } catch {}
  return base;
}

function mwtTouchWriteConfig(config) {
  try {
    // hoverMode 不持久化为开启状态，避免重载后卡在查看模式无法点击。
    const safe = {
      ...config,
      showJumpBtn: Boolean(config.showJumpBtn),
      showInteractBtn: Boolean(config.showInteractBtn),
      upTriggerW: Boolean(config.upTriggerW),
      downTriggerS: Boolean(config.downTriggerS),
      hoverMode: false,
    };
    window.localStorage.setItem(MWT_TOUCH_STORAGE_KEY, JSON.stringify(safe));
  } catch {}
}

function mwtTouchInjectStyles() {
  if (document.getElementById(MWT_TOUCH_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_TOUCH_STYLE_ID;
  style.textContent = `
    .mwt-touch-root {
      position: fixed; inset: 0; z-index: 50;
      pointer-events: none; touch-action: none;
      user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none;
      font: 12px/1.2 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
      --mwt-touch-scale: 1; --mwt-touch-opacity: 0.68;
    }
    .mwt-touch-btn {
      position: absolute; transform: translate(-50%, -50%);
      width: calc(58px * var(--mwt-touch-scale));
      height: calc(58px * var(--mwt-touch-scale));
      display: flex; align-items: center; justify-content: center;
      text-align: center; border-radius: 50%;
      background: rgba(16, 25, 36, var(--mwt-touch-opacity));
      border: 1px solid rgba(255, 157, 80, 0.55);
      color: #fff; pointer-events: auto; touch-action: none;
      -webkit-touch-callout: none;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
      font-size: calc(11px * var(--mwt-touch-scale));
      line-height: 1.15; padding: 2px;
    }
    .mwt-touch-btn.is-compact {
      width: calc(38px * var(--mwt-touch-scale));
      height: calc(32px * var(--mwt-touch-scale));
      border-radius: 8px;
    }
    .mwt-touch-btn.is-active { background: rgba(255, 157, 80, 0.35); border-color: #ff9d50; }
    .mwt-touch-btn.is-editing { border-color: #7fd4ff; box-shadow: 0 0 0 2px rgba(127, 212, 255, 0.5); }
    .mwt-touch-stick {
      width: calc(112px * var(--mwt-touch-scale));
      height: calc(112px * var(--mwt-touch-scale));
      background: radial-gradient(circle, rgba(16, 25, 36, 0.55) 0%, rgba(16, 25, 36, var(--mwt-touch-opacity)) 70%);
      border-width: 2px;
    }
    .mwt-touch-knob {
      position: absolute; width: 42%; height: 42%; border-radius: 50%;
      background: rgba(255, 157, 80, 0.72); border: 1px solid rgba(255, 255, 255, 0.35);
      pointer-events: none;
    }
    .mwt-touch-cap {
      position: absolute; bottom: -16px; left: 50%; transform: translateX(-50%);
      white-space: nowrap; font-size: 10px; color: #d6e2ec;
      text-shadow: 0 1px 2px #000; pointer-events: none;
    }
    .mwt-touch-zone { position: absolute; top: 0; bottom: 0; pointer-events: auto; touch-action: none; }
    .mwt-touch-pill {
      position: absolute; transform: translate(-50%, -50%);
      display: flex; gap: 4px; pointer-events: auto; touch-action: none;
    }
    .mwt-touch-pill > div {
      padding: 4px 8px; border-radius: 999px;
      background: rgba(16, 25, 36, 0.82); border: 1px solid rgba(255, 157, 80, 0.55);
      color: #ffd7b5; font-size: 11px; white-space: nowrap; cursor: pointer;
    }
    .mwt-touch-pill > div.is-active {
      background: rgba(255, 157, 80, 0.42); border-color: #ff9d50;
      color: #fff; box-shadow: 0 0 8px rgba(255, 157, 80, 0.55);
    }
    .mwt-touch-banner {
      position: absolute; top: 6px; left: 50%; transform: translateX(-50%);
      display: flex; align-items: center; gap: 8px; padding: 5px 10px;
      border-radius: 8px; background: rgba(16, 25, 36, 0.92);
      border: 1px solid #ff9d50; color: #ffd7b5; font-size: 12px;
      pointer-events: auto; touch-action: none; z-index: 5;
    }
    .mwt-touch-banner[hidden] { display: none; }
    .mwt-touch-banner > div {
      padding: 3px 8px; border-radius: 5px; background: #242f3c;
      border: 1px solid #445970; color: #fff; cursor: pointer; white-space: nowrap;
    }
    .mwt-touch-backdrop {
      position: fixed; inset: 0; z-index: 2147482650;
      background: rgba(6, 10, 16, 0.78); backdrop-filter: blur(3px);
      display: grid; place-items: center; padding: 16px;
    }
    .mwt-touch-backdrop[hidden] { display: none; }
    .mwt-touch-dialog {
      width: min(760px, 100%); max-height: min(90dvh, 860px);
      display: flex; flex-direction: column;
      background: #101924; color: #d6e2ec;
      border: 1px solid #30455c; border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65); overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-touch-header {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; padding: 14px 18px; background: #152130;
      border-bottom: 1px solid #26384b;
    }
    .mwt-touch-header h2 { margin: 0; font-size: 16px; font-weight: 700; color: #fff; }
    .mwt-touch-header h2 b { color: #ff9d50; }
    .mwt-touch-close {
      background: #202d3c; color: #c3d2de; border: 1px solid #3b5067;
      border-radius: 6px; padding: 4px 10px; cursor: pointer; font-size: 13px;
    }
    .mwt-touch-close:hover { border-color: #ff9d50; color: #fff; }
    .mwt-touch-body {
      padding: 16px 18px 20px; overflow-y: auto;
      display: flex; flex-direction: column; gap: 10px;
    }
    .mwt-touch-section-title { margin-top: 4px; font-size: 12px; font-weight: 700; color: #ffb27a; letter-spacing: .5px; }
    .mwt-touch-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #d6e2ec; cursor: pointer; }
    .mwt-touch-row input { accent-color: #ff9d50; width: 16px; height: 16px; }
    .mwt-touch-row[hidden] { display: none; }
    .mwt-touch-select {
      width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 6px;
      background: #141f2d; color: #d6e2ec; border: 1px solid #2b3f55;
      font: inherit; font-size: 13px; cursor: pointer;
    }
    .mwt-touch-select:hover, .mwt-touch-select:focus { border-color: #4d6b89; outline: none; }
    .mwt-touch-gfx-diag { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .mwt-touch-gfx-diag code {
      flex: 1 1 260px; min-width: 0; padding: 7px 10px; border-radius: 6px;
      background: #0c141d; border: 1px solid #26384b; color: #9fd0f5;
      font: 11px/1.4 ui-monospace, Consolas, monospace; word-break: break-all;
      user-select: all; -webkit-user-select: all;
    }
    .mwt-touch-gfx-tip { flex: 1 1 220px; font-size: 12px; color: #ffcf9e; }
    .mwt-touch-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
    .mwt-touch-mode {
      display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
      text-align: left; background: #141f2d; color: #d6e2ec;
      border: 1px solid #2b3f55; border-radius: 8px; padding: 10px 12px;
      cursor: pointer; font: inherit;
    }
    .mwt-touch-mode:hover { border-color: #4d6b89; }
    .mwt-touch-mode.is-active {
      border-color: #ff9d50; background: rgba(255, 157, 80, 0.12);
      box-shadow: 0 0 0 1px rgba(255, 157, 80, 0.35) inset;
    }
    .mwt-touch-mode b { font-size: 13px; color: #fff; }
    .mwt-touch-mode.is-active b { color: #ffb27a; }
    .mwt-touch-mode span { font-size: 11px; color: #93a7ba; line-height: 1.4; }
    .mwt-touch-slider { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
    .mwt-touch-slider span { display: flex; justify-content: space-between; color: #c3d2de; }
    .mwt-touch-slider b { color: #ffb27a; font: 600 13px/1.4 ui-monospace, Consolas, monospace; }
    .mwt-touch-slider input { width: 100%; accent-color: #ff9d50; }
    .mwt-touch-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding-top: 4px; }
    .mwt-touch-btn2 {
      background: #242f3c; color: #fff; border: 1px solid #445970;
      padding: 6px 14px; border-radius: 5px; cursor: pointer; font: inherit; font-size: 13px;
    }
    .mwt-touch-btn2:hover { border-color: #ff9d50; }
  `;
  document.head.append(style);
}

function mwtTouchDispatchKey(player, type, info) {
  if (!info) return;
  const target = player || window;
  const ev = new KeyboardEvent(type, {
    key: info.key,
    code: info.code,
    keyCode: info.keyCode,
    which: info.keyCode,
    bubbles: true,
    cancelable: true,
  });
  try {
    Object.defineProperty(ev, 'keyCode', { get: () => info.keyCode });
    Object.defineProperty(ev, 'which', { get: () => info.keyCode });
  } catch {}
  target.dispatchEvent(ev);
}

function mwtTouchCanvasInfo(player) {
  const canvas = player?.shadowRoot?.querySelector('canvas') || null;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return { canvas, rect };
}

function mwtTouchDispatchCanvasPointer(player, type, clientX, clientY, buttons) {
  const info = mwtTouchCanvasInfo(player);
  if (!info) return false;
  const { canvas, rect } = info;
  const x = Math.min(Math.max(Number(clientX) || 0, rect.left + 2), rect.right - 2);
  const y = Math.min(Math.max(Number(clientY) || 0, rect.top + 2), rect.bottom - 2);
  const isMove = type === 'pointermove';
  const isDown = type === 'pointerdown';
  const ev = new PointerEvent(type, {
    pointerType: 'mouse',
    pointerId: 9901,
    isPrimary: true,
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: isMove ? -1 : 0,
    buttons: buttons ?? (isDown ? 1 : 0),
  });
  try {
    Object.defineProperty(ev, '__mwtSynth', { value: true });
  } catch {}
  canvas.dispatchEvent(ev);
  return true;
}

function mwtTouchDispatchCanvasNorm(player, type, normX, normY, buttons) {
  const info = mwtTouchCanvasInfo(player);
  if (!info) return false;
  const { rect } = info;
  const nx = mwtTouchClamp(normX, 0.03, 0.97);
  const ny = mwtTouchClamp(normY, 0.03, 0.97);
  return mwtTouchDispatchCanvasPointer(
    player,
    type,
    rect.left + nx * rect.width,
    rect.top + ny * rect.height,
    buttons,
  );
}

function mountTouchControls(options = {}) {
  const { button, stageEl, getPlayer, statusEl, state } = options || {};
  void statusEl;
  void state;
  if (!stageEl) return null;
  mwtTouchInjectStyles();

  const previous = window.__mwtTouch;
  if (previous?.rootEl?.parentNode) {
    try { previous.rootEl.remove(); } catch {}
  }
  if (previous?.modalEl?.parentNode) {
    try { previous.modalEl.remove(); } catch {}
  }

  let config = mwtTouchReadConfig();
  let editMode = false;
  let aiming = false;
  let aimPointerId = null;
  let aimNorm = { x: 0.5, y: 0.55 };
  let sPulseActive = false;
  let sPulseTimer = 0;
  let dragState = null;
  let modalOpenedAt = 0;
  let hoverPointerId = null;
  let hoverStartX = 0;
  let hoverStartY = 0;
  let hoverStartTime = 0;
  let hoverLastX = 0;
  let hoverLastY = 0;
  let hoverTriggered = false;
  let hoverTimer = 0;
  const keySources = new Map();
  const controls = {};
  const stickState = {
    left: { pointerId: null, cx: 0, cy: 0, radius: 40, nx: 0, ny: 0 },
    right: { pointerId: null, cx: 0, cy: 0, radius: 40, nx: 0, ny: 0 },
  };
  const floatState = { left: null, right: null };

  const getPlayerSafe = () => (typeof getPlayer === 'function' ? getPlayer() : null);
  const focusPlayer = () => {
    try { getPlayerSafe()?.focus?.({ preventScroll: true }); } catch {}
  };

  function pressKey(name, source) {
    const info = MWT_TOUCH_KEYS[name];
    if (!info) return;
    let set = keySources.get(name);
    if (!set) {
      set = new Set();
      keySources.set(name, set);
    }
    if (set.has(source)) return;
    const wasEmpty = set.size === 0;
    set.add(source);
    if (wasEmpty) mwtTouchDispatchKey(getPlayerSafe(), 'keydown', info);
  }

  function releaseKey(name, source) {
    const set = keySources.get(name);
    if (!set || !set.has(source)) return;
    set.delete(source);
    if (set.size === 0) {
      keySources.delete(name);
      mwtTouchDispatchKey(getPlayerSafe(), 'keyup', MWT_TOUCH_KEYS[name]);
    }
  }

  function pulseS() {
    pressKey('interact', 's-pulse');
    window.setTimeout(() => releaseKey('interact', 's-pulse'), 55);
  }

  function startSPulse() {
    if (sPulseActive) return;
    sPulseActive = true;
    pulseS();
    sPulseTimer = window.setInterval(pulseS, 400);
  }

  function stopSPulse() {
    if (!sPulseActive) return;
    sPulseActive = false;
    if (sPulseTimer) window.clearInterval(sPulseTimer);
    sPulseTimer = 0;
    releaseKey('interact', 's-pulse');
  }

  function releaseAim() {
    if (!aiming) return;
    aiming = false;
    mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointerup', aimNorm.x, aimNorm.y, 0);
  }

  function resetStickVisual(side) {
    const st = stickState[side];
    st.pointerId = null;
    st.nx = 0;
    st.ny = 0;
    const ctrl = controls[side === 'left' ? 'leftStick' : 'rightStick'];
    if (ctrl?.knob) ctrl.knob.style.transform = '';
    if (ctrl?.el) ctrl.el.classList.remove('is-active');
  }

  function releaseAll() {
    stopSPulse();
    releaseAim();
    for (const [name, set] of Array.from(keySources.entries())) {
      set.clear();
      mwtTouchDispatchKey(getPlayerSafe(), 'keyup', MWT_TOUCH_KEYS[name]);
    }
    keySources.clear();
    resetStickVisual('left');
    resetStickVisual('right');
    for (const side of ['left', 'right']) {
      const fs = floatState[side];
      if (fs?.timer) window.clearTimeout(fs.timer);
      floatState[side] = null;
    }
    if (dragState?.el) dragState.el.classList.remove('is-editing');
    dragState = null;
    aimPointerId = null;
    hoverPointerId = null;
    if (hoverTimer) window.clearTimeout(hoverTimer);
    hoverTimer = 0;
    hoverTriggered = false;
  }

  const rootEl = document.createElement('div');
  rootEl.setAttribute(MWT_TOUCH_ROOT_ATTR, '');
  rootEl.className = 'mwt-touch-root';

  const leftZone = document.createElement('div');
  leftZone.className = 'mwt-touch-zone';
  leftZone.dataset.mwtTouchZone = 'left';
  leftZone.style.left = '0';
  leftZone.style.width = '48%';
  rootEl.append(leftZone);

  const rightZone = document.createElement('div');
  rightZone.className = 'mwt-touch-zone';
  rightZone.dataset.mwtTouchZone = 'right';
  rightZone.style.left = '52%';
  rightZone.style.width = '48%';
  rootEl.append(rightZone);

  function createStick(id, label) {
    const el = document.createElement('div');
    el.className = 'mwt-touch-btn mwt-touch-stick';
    el.setAttribute('role', 'button');
    el.dataset.mwtTouchId = id;
    const knob = document.createElement('div');
    knob.className = 'mwt-touch-knob';
    const cap = document.createElement('span');
    cap.className = 'mwt-touch-cap';
    cap.textContent = label;
    el.append(knob, cap);
    rootEl.append(el);
    controls[id] = { el, knob, kind: 'stick' };
    return el;
  }

  function createButton(id, label) {
    const el = document.createElement('div');
    el.className = 'mwt-touch-btn';
    if (/^weapon[1-8]$/.test(id) || id === 'menu') el.classList.add('is-compact');
    el.setAttribute('role', 'button');
    el.dataset.mwtTouchId = id;
    el.textContent = label;
    rootEl.append(el);
    controls[id] = { el, kind: 'button' };
    return el;
  }

  createStick('leftStick', '移动');
  createStick('rightStick', '瞄准');
  const BUTTON_DEFS = [
    ['jump', '跳/反重力 W'],
    ['interact', '互动 S'],
    ['rocket', '推进 Q'],
    ['plasma', '护盾 E'],
    ['change', '机甲 F'],
    ['lighting', '闪电 空格'],
    ['weapon1', '武1'],
    ['weapon2', '武2'],
    ['weapon3', '武3'],
    ['weapon4', '武4'],
    ['weapon5', '武5'],
    ['weapon6', '武6'],
    ['weapon7', '武7'],
    ['weapon8', '武8'],
    ['menu', '暂停 Esc'],
  ];
  for (const [id, label] of BUTTON_DEFS) createButton(id, label);

  const pillEl = document.createElement('div');
  pillEl.className = 'mwt-touch-pill';
  pillEl.innerHTML =
    '<div data-mwt-touch-pill="toggle">收起</div>' +
    '<div data-mwt-touch-pill="hover">🔍 查看</div>' +
    '<div data-mwt-touch-pill="fullscreen">全屏</div>' +
    '<div data-mwt-touch-pill="fps">-- FPS</div>' +
    '<div data-mwt-touch-pill="crosshair">准星</div>' +
    '<div data-mwt-touch-pill="hud-layout" title="自定义战斗界面布局">布局</div>' +
    '<div data-mwt-touch-pill="settings">⚙</div>';
  rootEl.append(pillEl);
  const pillToggle = pillEl.querySelector('[data-mwt-touch-pill="toggle"]');
  const pillHover = pillEl.querySelector('[data-mwt-touch-pill="hover"]');
  const pillFullscreen = pillEl.querySelector('[data-mwt-touch-pill="fullscreen"]');
  const pillFps = pillEl.querySelector('[data-mwt-touch-pill="fps"]');
  const pillCrosshair = pillEl.querySelector('[data-mwt-touch-pill="crosshair"]');

  const bannerEl = document.createElement('div');
  bannerEl.className = 'mwt-touch-banner';
  bannerEl.hidden = true;
  bannerEl.innerHTML =
    '<span>正在编辑按键布局：直接拖动摇杆或按键调整位置</span>' +
    '<div data-mwt-touch-banner-action="save">保存退出</div>' +
    '<div data-mwt-touch-banner-action="reset">恢复默认位置</div>';
  rootEl.append(bannerEl);

  document.body.append(rootEl);

  const modalEl = document.createElement('div');
  modalEl.id = MWT_TOUCH_MODAL_ID;
  modalEl.className = 'mwt-touch-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-touch-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-touch-title">
      <div class="mwt-touch-header">
        <h2 id="mwt-touch-title">触屏虚拟手柄设置（<b>M7</b>）</h2>
        <button type="button" class="mwt-touch-close" data-touch-action="close">关闭</button>
      </div>
      <div class="mwt-touch-body">
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="enabled"><span>启用屏幕虚拟触控手柄</span></label>
        <div class="mwt-touch-section-title">操控模式</div>
        <div class="mwt-touch-modes">
          ${MWT_TOUCH_MODES.map(item => `
            <button type="button" class="mwt-touch-mode" data-touch-mode="${item.mode}">
              <b>${item.title}</b><span>${item.desc}</span>
            </button>
          `).join('')}
        </div>
        <div class="mwt-touch-section-title">功能开关</div>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="showJumpBtn"><span>独立「跳跃/反重力 W」按键（不勾选则左摇杆向上推触发）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="showInteractBtn"><span>独立「互动 S」按键（不勾选则左摇杆向下拉触发）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="mouseSimulateTouch"><span>允许电脑鼠标在画面空白处模拟全屏直触射击</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="hoverMode"><span>悬停查看模式（单击正常交互，长按或滑动看物品介绍）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="backgroundRun"><span>后台运行（切后台保持 30 帧省电托管；取消则自动暂停）</span></label>
        <label class="mwt-touch-row"><input type="checkbox" data-touch-toggle="backgroundMute"><span>后台静音（零音量保活静音，不影响后台托管刷关）</span></label>
        <div class="mwt-touch-section-title">图形渲染兼容（防部分手机背景黑墙）</div>
        <select class="mwt-touch-select" data-touch-gfx-mode>
          <option value="standard">标准（默认，满速 + 自动防黑墙兜底）</option>
          <option value="compat">兼容模式（关闭批量绘制，防背景黑墙）</option>
          <option value="high-compat">高兼容模式（深度防黑墙，关闭额外扩展）</option>
        </select>
        <div class="mwt-touch-row" data-touch-gfx-reload hidden>
          <span class="mwt-touch-gfx-tip">已保存，刷新后生效</span>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-reload">立即应用并刷新</button>
        </div>
        <div class="mwt-touch-gfx-diag">
          <code data-touch-gfx-code></code>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-copy">复制诊断码</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="gfx-reset">清零统计</button>
        </div>
        <div class="mwt-touch-section-title">外观</div>
        <label class="mwt-touch-slider"><span>按键缩放大小 <b data-touch-value="scale">1.00</b></span><input type="range" min="0.70" max="1.40" step="0.05" data-touch-slider="scale"></label>
        <label class="mwt-touch-slider"><span>按键不透明度 <b data-touch-value="opacity">0.68</b></span><input type="range" min="0.25" max="0.95" step="0.05" data-touch-slider="opacity"></label>
        <div class="mwt-touch-footer">
          <button type="button" class="mwt-touch-btn2" data-touch-action="edit">自定义拖拽按键位置</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="reset">恢复全部默认设置</button>
          <button type="button" class="mwt-touch-btn2" data-touch-action="close">关闭</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  function syncBackgroundPolicy() {
    try {
      window.__mwtStabilityGuard?.setBackgroundPolicy?.({
        backgroundRun: Boolean(config.backgroundRun),
        backgroundMute: Boolean(config.backgroundMute),
      });
    } catch {}
  }

  function syncGfxModal() {
    const gfx = window.__mwtGfx;
    let savedMode = 'standard';
    try { savedMode = gfx?.getMode?.() || 'standard'; } catch {}
    if (!['standard', 'compat', 'high-compat'].includes(savedMode)) savedMode = 'standard';
    const select = modalEl.querySelector('[data-touch-gfx-mode]');
    if (select) select.value = savedMode;
    let activeMode = savedMode;
    try {
      activeMode = gfx?.getActiveMode?.() || window.__mwtGfxCompat?.mode || savedMode;
    } catch {}
    if (!['standard', 'compat', 'high-compat'].includes(activeMode)) activeMode = 'standard';
    const reloadRow = modalEl.querySelector('[data-touch-gfx-reload]');
    if (reloadRow) reloadRow.hidden = savedMode === activeMode;
    const codeEl = modalEl.querySelector('[data-touch-gfx-code]');
    if (codeEl) {
      let code = '';
      try { code = gfx?.getDiagCode?.() || ''; } catch {}
      codeEl.textContent = code || 'GL2-未初始化';
    }
  }

  function syncModal() {
    for (const key of ['enabled', 'showJumpBtn', 'showInteractBtn', 'mouseSimulateTouch', 'hoverMode', 'backgroundRun', 'backgroundMute']) {
      const input = modalEl.querySelector(`[data-touch-toggle="${key}"]`);
      if (input) input.checked = Boolean(config[key]);
    }
    for (const key of ['scale', 'opacity']) {
      const input = modalEl.querySelector(`[data-touch-slider="${key}"]`);
      const label = modalEl.querySelector(`[data-touch-value="${key}"]`);
      if (input) input.value = String(config[key]);
      if (label) label.textContent = Number(config[key]).toFixed(2);
    }
    for (const card of modalEl.querySelectorAll('[data-touch-mode]')) {
      const active = card.dataset.touchMode === config.mode;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    syncGfxModal();
  }

  function applyConfig() {
    // 顶部悬浮药丸栏始终可见（电脑端窗口化/全屏均可一键打开准星设置）；
    // 触控按键与摇杆仍严格受 config.enabled / collapsed 控制。
    rootEl.style.display = '';
    rootEl.style.setProperty('--mwt-touch-scale', String(config.scale));
    rootEl.style.setProperty('--mwt-touch-opacity', String(config.opacity));
    const collapsed = Boolean(config.collapsed);
    const mode = config.mode;
    const hoverActive = Boolean(config.enabled && config.hoverMode && !editMode);
    for (const [id, ctrl] of Object.entries(controls)) {
      const pos = config.positions[id] || { x: 50, y: 50 };
      ctrl.el.style.left = `${pos.x}%`;
      ctrl.el.style.top = `${pos.y}%`;
      let show = config.enabled && !collapsed && !hoverActive;
      if (id === 'leftStick') show = show && (mode !== 'left-float' || editMode);
      if (id === 'rightStick') show = show && (mode === 'dual-fixed' || mode === 'left-float' || editMode);
      if (id === 'jump') show = show && config.showJumpBtn;
      if (id === 'interact') show = show && config.showInteractBtn;
      if (editMode && (id === 'leftStick' || id === 'rightStick')) show = config.enabled && !collapsed;
      ctrl.el.style.display = show ? 'flex' : 'none';
    }
    leftZone.style.display = config.enabled && !collapsed && !editMode && !hoverActive && mode === 'left-float' ? 'block' : 'none';
    rightZone.style.display = config.enabled && !collapsed && !editMode && !hoverActive && mode === 'right-float' ? 'block' : 'none';
    pillEl.style.display = 'flex';
    const pillPos = config.positions.pill || { x: 50, y: 6 };
    pillEl.style.left = `${pillPos.x}%`;
    pillEl.style.top = `${pillPos.y}%`;
    pillToggle.textContent = (!config.enabled || collapsed) ? '🎮 触控' : '收起';
    if (pillHover) {
      pillHover.classList.toggle('is-active', hoverActive);
      pillHover.textContent = hoverActive ? '🔍 查看中' : '🔍 查看';
    }
    if (pillCrosshair) {
      const crosshairCfg = window.__mwtCrosshair?.getConfig?.();
      pillCrosshair.classList.toggle('is-active', Boolean(crosshairCfg && crosshairCfg.style !== 'off'));
    }
    bannerEl.hidden = !editMode;
    if (button) button.textContent = config.enabled ? '触控 ✓' : '触控';
    syncModal();
    syncBackgroundPolicy();
  }

  function updateLeftStick(nx, ny) {
    if (nx <= -0.24) {
      pressKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
    } else if (nx >= 0.24) {
      pressKey('right', 'stick-left');
      releaseKey('left', 'stick-left');
    } else {
      releaseKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
    }
    if (config.upTriggerW) {
      if (ny <= -0.52) pressKey('jump', 'stick-left');
      else if (ny > -0.42) releaseKey('jump', 'stick-left');
    } else {
      releaseKey('jump', 'stick-left');
    }
    if (config.downTriggerS) {
      if (ny >= 0.52) startSPulse();
      else if (ny < 0.45) stopSPulse();
    } else {
      stopSPulse();
    }
  }

  function updateRightStick(nx, ny) {
    const mag = Math.hypot(nx, ny);
    if (mag >= 0.22) {
      aimNorm = {
        x: mwtTouchClamp(0.5 + nx * 0.28, 0.03, 0.97),
        y: mwtTouchClamp(0.55 + ny * 0.30, 0.03, 0.97),
      };
      if (!aiming) {
        aiming = true;
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointermove', aimNorm.x, aimNorm.y, 0);
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointerdown', aimNorm.x, aimNorm.y, 1);
      } else {
        mwtTouchDispatchCanvasNorm(getPlayerSafe(), 'pointermove', aimNorm.x, aimNorm.y, 1);
      }
    } else {
      releaseAim();
    }
  }

  function updateStick(side, clientX, clientY) {
    const st = stickState[side];
    const nx = mwtTouchClamp((clientX - st.cx) / st.radius, -1, 1);
    const ny = mwtTouchClamp((clientY - st.cy) / st.radius, -1, 1);
    st.nx = nx;
    st.ny = ny;
    const ctrl = controls[side === 'left' ? 'leftStick' : 'rightStick'];
    if (ctrl?.knob) ctrl.knob.style.transform = `translate(${nx * 42}%, ${ny * 42}%)`;
    if (side === 'left') updateLeftStick(nx, ny);
    else updateRightStick(nx, ny);
  }

  function startStick(side, el, e) {
    const st = stickState[side];
    if (st.pointerId != null) return;
    st.pointerId = e.pointerId;
    const rect = el.getBoundingClientRect();
    st.cx = rect.left + rect.width / 2;
    st.cy = rect.top + rect.height / 2;
    st.radius = Math.max(24, rect.width * 0.42);
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('is-active');
    updateStick(side, e.clientX, e.clientY);
  }

  function endStick(side) {
    const st = stickState[side];
    if (st.pointerId == null) return;
    if (side === 'left') {
      releaseKey('left', 'stick-left');
      releaseKey('right', 'stick-left');
      releaseKey('jump', 'stick-left');
      stopSPulse();
    } else {
      releaseAim();
    }
    resetStickVisual(side);
  }

  function activateFloat(side, fs) {
    if (fs.active) return;
    fs.active = true;
    if (fs.timer) window.clearTimeout(fs.timer);
    fs.timer = 0;
    const stickId = side === 'left' ? 'leftStick' : 'rightStick';
    const ctrl = controls[stickId];
    const rootRect = rootEl.getBoundingClientRect();
    const px = mwtTouchClamp(((fs.startX - rootRect.left) / rootRect.width) * 100, 2, 98);
    const py = mwtTouchClamp(((fs.startY - rootRect.top) / rootRect.height) * 100, 2, 98);
    ctrl.el.style.left = `${px}%`;
    ctrl.el.style.top = `${py}%`;
    ctrl.el.style.display = 'flex';
    ctrl.el.classList.add('is-active');
    fs.stickId = stickId;
    const st = stickState[side];
    st.pointerId = fs.pointerId;
    st.cx = fs.startX;
    st.cy = fs.startY;
    st.radius = Math.max(28, rootRect.width * 0.06);
    updateStick(side, fs.startX, fs.startY);
  }

  function onZoneDown(zone, e) {
    const side = zone.dataset.mwtTouchZone;
    if (!side || floatState[side]) return;
    const fs = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      active: false,
      timer: 0,
      zone,
      stickId: '',
    };
    floatState[side] = fs;
    try { zone.setPointerCapture(e.pointerId); } catch {}
    fs.timer = window.setTimeout(() => {
      if (floatState[side] === fs && !fs.active) activateFloat(side, fs);
    }, 190);
  }

  function onFloatMove(side, e) {
    const fs = floatState[side];
    if (!fs) return;
    if (!fs.active) {
      if (Math.hypot(e.clientX - fs.startX, e.clientY - fs.startY) >= 10) activateFloat(side, fs);
    }
    if (fs.active) updateStick(side, e.clientX, e.clientY);
  }

  function onFloatUp(side, e) {
    const fs = floatState[side];
    if (!fs) return;
    if (fs.timer) window.clearTimeout(fs.timer);
    const elapsed = performance.now() - fs.startTime;
    const dist = Math.hypot(e.clientX - fs.startX, e.clientY - fs.startY);
    if (fs.active) {
      endStick(side);
      floatState[side] = null;
      applyConfig();
      return;
    }
    floatState[side] = null;
    if (e.type === 'pointerup' && elapsed < 180 && dist < 10) {
      const player = getPlayerSafe();
      mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
      mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
      mwtTouchDispatchCanvasPointer(player, 'pointerup', e.clientX, e.clientY, 0);
    }
  }

  function startEditDrag(id, el, e) {
    const pos = config.positions[id] || { x: 50, y: 50 };
    dragState = {
      id,
      el,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      posX: pos.x,
      posY: pos.y,
      rootRect: rootEl.getBoundingClientRect(),
    };
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('is-editing');
  }

  function updateEditDrag(e) {
    const d = dragState;
    if (!d) return;
    const x = mwtTouchClamp(d.posX + ((e.clientX - d.startX) / d.rootRect.width) * 100, 2, 98);
    const y = mwtTouchClamp(d.posY + ((e.clientY - d.startY) / d.rootRect.height) * 100, 2, 98);
    config.positions[d.id] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    d.el.style.left = `${config.positions[d.id].x}%`;
    d.el.style.top = `${config.positions[d.id].y}%`;
  }

  function finishEditDrag() {
    if (!dragState) return;
    dragState.el.classList.remove('is-editing');
    dragState = null;
    mwtTouchWriteConfig(config);
  }

  rootEl.addEventListener('pointerdown', e => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const pillBtn = target.closest('[data-mwt-touch-pill]');
    if (pillBtn) {
      e.preventDefault();
      e.stopPropagation();
      const action = pillBtn.dataset.mwtTouchPill;
      if (action === 'toggle') {
        if (!config.enabled) {
          config.enabled = true;
          config.collapsed = false;
        } else {
          config.collapsed = !config.collapsed;
        }
        releaseAll();
        mwtTouchWriteConfig(config);
        applyConfig();
      } else if (action === 'hover') {
        if (!config.enabled) {
          config.enabled = true;
          config.collapsed = false;
        }
        config.hoverMode = !config.hoverMode;
        releaseAll();
        mwtTouchWriteConfig(config);
        applyConfig();
      } else if (action === 'fullscreen') {
        if (window.__mwtFullscreen?.toggle) {
          window.__mwtFullscreen.toggle();
        } else if (document.fullscreenElement || document.webkitFullscreenElement) {
          try {
            if (typeof document.exitFullscreen === 'function') {
              document.exitFullscreen().catch(() => {});
            } else if (typeof document.webkitExitFullscreen === 'function') {
              document.webkitExitFullscreen();
            }
          } catch {}
        } else {
          try {
            if (typeof document.documentElement.requestFullscreen === 'function') {
              document.documentElement.requestFullscreen().catch(() => {});
            } else if (typeof document.documentElement.webkitRequestFullscreen === 'function') {
              document.documentElement.webkitRequestFullscreen();
            }
          } catch {}
        }
      } else if (action === 'fps') {
        window.__mwtFps?.open?.();
      } else if (action === 'crosshair') {
        window.__mwtCrosshair?.open?.();
      } else if (action === 'hud-layout') {
        if (window.__mwtHudLayoutControl?.toggle) {
          window.__mwtHudLayoutControl.toggle();
        } else {
          window.__mwtHudLayoutControl?.open?.();
        }
      } else if (action === 'settings') {
        open();
      }
      return;
    }
    if (!config.enabled) return;
    const bannerBtn = target.closest('[data-mwt-touch-banner-action]');
    if (bannerBtn) {
      e.preventDefault();
      e.stopPropagation();
      if (bannerBtn.dataset.mwtTouchBannerAction === 'save') exitEditMode();
      else resetLayout();
      return;
    }
    const zone = target.closest('[data-mwt-touch-zone]');
    if (zone) {
      e.preventDefault();
      e.stopPropagation();
      onZoneDown(zone, e);
      return;
    }
    const ctrlEl = target.closest('[data-mwt-touch-id]');
    if (!ctrlEl) return;
    e.preventDefault();
    e.stopPropagation();
    const id = ctrlEl.dataset.mwtTouchId;
    if (editMode) {
      startEditDrag(id, ctrlEl, e);
      return;
    }
    focusPlayer();
    if (id === 'leftStick') {
      startStick('left', ctrlEl, e);
      return;
    }
    if (id === 'rightStick') {
      startStick('right', ctrlEl, e);
      return;
    }
    try { ctrlEl.setPointerCapture(e.pointerId); } catch {}
    ctrlEl.classList.add('is-active');
    pressKey(id, `btn:${e.pointerId}`);
  });

  rootEl.addEventListener('pointermove', e => {
    if (dragState && dragState.pointerId === e.pointerId) {
      updateEditDrag(e);
      return;
    }
    if (floatState.left && floatState.left.pointerId === e.pointerId) {
      onFloatMove('left', e);
      return;
    }
    if (floatState.right && floatState.right.pointerId === e.pointerId) {
      onFloatMove('right', e);
      return;
    }
    const ctrlEl = e.target instanceof Element ? e.target.closest('[data-mwt-touch-id]') : null;
    if (!ctrlEl) return;
    const id = ctrlEl.dataset.mwtTouchId;
    if (id === 'leftStick' && stickState.left.pointerId === e.pointerId) {
      updateStick('left', e.clientX, e.clientY);
    } else if (id === 'rightStick' && stickState.right.pointerId === e.pointerId) {
      updateStick('right', e.clientX, e.clientY);
    }
  });

  function onRootPointerEnd(e) {
    if (dragState && dragState.pointerId === e.pointerId) {
      finishEditDrag();
      return;
    }
    if (floatState.left && floatState.left.pointerId === e.pointerId) {
      onFloatUp('left', e);
      return;
    }
    if (floatState.right && floatState.right.pointerId === e.pointerId) {
      onFloatUp('right', e);
      return;
    }
    const ctrlEl = e.target instanceof Element ? e.target.closest('[data-mwt-touch-id]') : null;
    if (!ctrlEl) return;
    const id = ctrlEl.dataset.mwtTouchId;
    if (id === 'leftStick') {
      endStick('left');
    } else if (id === 'rightStick') {
      endStick('right');
    } else {
      ctrlEl.classList.remove('is-active');
      releaseKey(id, `btn:${e.pointerId}`);
    }
  }
  rootEl.addEventListener('pointerup', onRootPointerEnd);
  rootEl.addEventListener('pointercancel', onRootPointerEnd);

  function updateAimNormFromClient(clientX, clientY) {
    const info = mwtTouchCanvasInfo(getPlayerSafe());
    if (!info) return;
    const { rect } = info;
    aimNorm = {
      x: mwtTouchClamp((clientX - rect.left) / rect.width, 0.03, 0.97),
      y: mwtTouchClamp((clientY - rect.top) / rect.height, 0.03, 0.97),
    };
  }

  function onStagePointerDown(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode) {
      if (hoverPointerId !== null && hoverPointerId !== e.pointerId) return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverPointerId = e.pointerId;
      hoverStartX = e.clientX;
      hoverStartY = e.clientY;
      hoverStartTime = performance.now();
      hoverLastX = e.clientX;
      hoverLastY = e.clientY;
      hoverTriggered = false;
      try { stageEl.setPointerCapture(e.pointerId); } catch {}
      hoverTimer = window.setTimeout(() => {
        if (hoverPointerId !== e.pointerId) return;
        hoverTriggered = true;
        hoverTimer = 0;
        mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', hoverLastX, hoverLastY, 0);
      }, 260);
      return;
    }
    if (!config.enabled || config.collapsed || editMode || config.mode !== 'full-aim') return;
    if (aimPointerId !== null && aimPointerId !== e.pointerId) return;
    if (e.pointerType !== 'touch' && !config.mouseSimulateTouch) return;
    e.preventDefault();
    e.stopPropagation();
    aimPointerId = e.pointerId;
    updateAimNormFromClient(e.clientX, e.clientY);
    try { stageEl.setPointerCapture(e.pointerId); } catch {}
    const player = getPlayerSafe();
    mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
    mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
    aiming = true;
    focusPlayer();
  }

  function onStagePointerMove(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode && hoverPointerId === e.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      hoverLastX = e.clientX;
      hoverLastY = e.clientY;
      if (!hoverTriggered && Math.hypot(e.clientX - hoverStartX, e.clientY - hoverStartY) >= 12) {
        hoverTriggered = true;
        if (hoverTimer) window.clearTimeout(hoverTimer);
        hoverTimer = 0;
      }
      if (hoverTriggered) {
        mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', e.clientX, e.clientY, 0);
      }
      return;
    }
    if (aimPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateAimNormFromClient(e.clientX, e.clientY);
    mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointermove', e.clientX, e.clientY, 1);
  }

  function onStagePointerEnd(e) {
    if (e.pointerId === 9901 || e.__mwtSynth) return;
    if (e.target instanceof Element && e.target.closest(`[${MWT_TOUCH_ROOT_ATTR}]`)) return;
    if (config.enabled && config.hoverMode && !editMode && hoverPointerId === e.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverTimer = 0;
      hoverPointerId = null;
      const wasTriggered = hoverTriggered;
      hoverTriggered = false;
      if (e.type === 'pointerup' && !wasTriggered && (performance.now() - hoverStartTime) < 260) {
        const player = getPlayerSafe();
        mwtTouchDispatchCanvasPointer(player, 'pointermove', e.clientX, e.clientY, 0);
        mwtTouchDispatchCanvasPointer(player, 'pointerdown', e.clientX, e.clientY, 1);
        mwtTouchDispatchCanvasPointer(player, 'pointerup', e.clientX, e.clientY, 0);
      }
      return;
    }
    if (aimPointerId !== e.pointerId) return;
    aimPointerId = null;
    aiming = false;
    updateAimNormFromClient(e.clientX, e.clientY);
    mwtTouchDispatchCanvasPointer(getPlayerSafe(), 'pointerup', e.clientX, e.clientY, 0);
  }

  stageEl.addEventListener('pointerdown', onStagePointerDown, true);
  stageEl.addEventListener('pointermove', onStagePointerMove);
  stageEl.addEventListener('pointerup', onStagePointerEnd);
  stageEl.addEventListener('pointercancel', onStagePointerEnd);

  function open() {
    releaseAll();
    modalOpenedAt = performance.now();
    modalEl.hidden = false;
    syncModal();
  }

  function close() {
    modalEl.hidden = true;
    focusPlayer();
  }

  function setMode(mode) {
    if (!MWT_TOUCH_MODES.some(item => item.mode === mode)) return config.mode;
    config.mode = mode;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return config.mode;
  }

  function setEnabled(enabled) {
    config.enabled = Boolean(enabled);
    if (!config.enabled) releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return config.enabled;
  }

  function enterEditMode() {
    if (window.__mwtHudLayoutControl?.isOpen?.()) window.__mwtHudLayoutControl.close?.();
    config.enabled = true;
    config.collapsed = false;
    editMode = true;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return true;
  }

  function exitEditMode() {
    if (!editMode) return false;
    editMode = false;
    mwtTouchWriteConfig(config);
    applyConfig();
    return true;
  }

  function resetLayout() {
    config.positions = JSON.parse(JSON.stringify(MWT_TOUCH_DEFAULT_POSITIONS));
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function resetAll() {
    config = mwtTouchDefaultConfig();
    editMode = false;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function getConfig() {
    return JSON.parse(JSON.stringify(config));
  }

  function setConfig(partial) {
    if (partial && typeof partial === 'object') {
      if (typeof partial.enabled === 'boolean') config.enabled = partial.enabled;
      if (MWT_TOUCH_MODES.some(item => item.mode === partial.mode)) config.mode = partial.mode;
      for (const key of ['mouseSimulateTouch', 'hoverMode', 'collapsed', 'backgroundRun', 'backgroundMute']) {
        if (typeof partial[key] === 'boolean') config[key] = partial[key];
      }
      if (typeof partial.showJumpBtn === 'boolean') {
        config.showJumpBtn = partial.showJumpBtn;
        if (typeof partial.upTriggerW !== 'boolean') config.upTriggerW = !partial.showJumpBtn;
      }
      if (typeof partial.upTriggerW === 'boolean') config.upTriggerW = partial.upTriggerW;
      if (typeof partial.showInteractBtn === 'boolean') {
        config.showInteractBtn = partial.showInteractBtn;
        if (typeof partial.downTriggerS !== 'boolean') config.downTriggerS = !partial.showInteractBtn;
      }
      if (typeof partial.downTriggerS === 'boolean') config.downTriggerS = partial.downTriggerS;
      if (Number.isFinite(Number(partial.scale))) config.scale = mwtTouchClamp(partial.scale, 0.7, 1.4);
      if (Number.isFinite(Number(partial.opacity))) config.opacity = mwtTouchClamp(partial.opacity, 0.25, 0.95);
      if (partial.positions && typeof partial.positions === 'object') {
        for (const id of Object.keys(config.positions)) {
          const pos = partial.positions[id];
          if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
            config.positions[id] = {
              x: mwtTouchClamp(pos.x, 2, 98),
              y: mwtTouchClamp(pos.y, 2, 98),
            };
          }
        }
      }
    }
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
    return getConfig();
  }

  function getDebugState() {
    return {
      enabled: Boolean(config.enabled),
      visible: Boolean(config.enabled && !config.collapsed),
      collapsed: Boolean(config.collapsed),
      editMode: Boolean(editMode),
      mode: config.mode,
      activeKeys: Array.from(keySources.keys()),
      aiming: Boolean(aiming),
      scale: config.scale,
      opacity: config.opacity,
      showJumpBtn: Boolean(config.showJumpBtn),
      upTriggerW: Boolean(config.upTriggerW),
      showInteractBtn: Boolean(config.showInteractBtn),
      downTriggerS: Boolean(config.downTriggerS),
      hoverMode: Boolean(config.hoverMode),
      backgroundRun: Boolean(config.backgroundRun),
      backgroundMute: Boolean(config.backgroundMute),
      gfxCompatMode: window.__mwtGfx?.getMode?.() || 'standard',
      positions: JSON.parse(JSON.stringify(config.positions)),
    };
  }

  modalEl.addEventListener('click', e => {
    const target = e.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;
    const modeBtn = target.closest('[data-touch-mode]');
    if (modeBtn) {
      setMode(modeBtn.dataset.touchMode);
      return;
    }
    const actionBtn = target.closest('[data-touch-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.touchAction;
    if (action === 'close') close();
    else if (action === 'edit') {
      close();
      enterEditMode();
    } else if (action === 'reset') resetAll();
    else if (action === 'gfx-reload') {
      try { window.location.reload(); } catch {}
    } else if (action === 'gfx-copy') {
      const markCopied = ok => {
        if (ok === false) return;
        actionBtn.textContent = '已复制 ✓';
        window.setTimeout(() => {
          try { actionBtn.textContent = '复制诊断码'; } catch {}
        }, 1600);
      };
      try {
        const res = window.__mwtGfx?.copyDiag?.();
        if (res && typeof res.then === 'function') res.then(markCopied).catch(() => {});
        else markCopied(res);
      } catch {}
    } else if (action === 'gfx-reset') {
      let latest = '';
      try { latest = window.__mwtGfx?.resetDiag?.() || ''; } catch {}
      const codeEl = modalEl.querySelector('[data-touch-gfx-code]');
      if (codeEl) codeEl.textContent = latest || 'GL2-未初始化';
      actionBtn.textContent = '已清零';
      window.setTimeout(() => {
        try { actionBtn.textContent = '清零统计'; } catch {}
      }, 1200);
    }
  });

  modalEl.addEventListener('change', e => {
    const target = e.target;
    if (target instanceof HTMLSelectElement && target.matches('[data-touch-gfx-mode]')) {
      let result = null;
      try { result = window.__mwtGfx?.setMode?.(target.value) || null; } catch {}
      const reloadRow = modalEl.querySelector('[data-touch-gfx-reload]');
      if (reloadRow) reloadRow.hidden = !(result && result.needsReload);
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    const toggle = target.dataset.touchToggle;
    if (!toggle) return;
    if (toggle === 'enabled') {
      setEnabled(target.checked);
      return;
    }
    if (toggle === 'showJumpBtn' || toggle === 'showInteractBtn') {
      config[toggle] = target.checked;
      if (toggle === 'showJumpBtn') {
        config.upTriggerW = !config.showJumpBtn;
        releaseKey('jump', 'stick-left');
      } else {
        config.downTriggerS = !config.showInteractBtn;
        stopSPulse();
      }
      mwtTouchWriteConfig(config);
      applyConfig();
      syncModal();
      return;
    }
    config[toggle] = target.checked;
    releaseAll();
    mwtTouchWriteConfig(config);
    applyConfig();
  });

  modalEl.addEventListener('input', e => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    const slider = target.dataset.touchSlider;
    if (!slider) return;
    const value = Number(target.value);
    if (slider === 'scale') config.scale = mwtTouchClamp(value, 0.7, 1.4);
    else if (slider === 'opacity') config.opacity = mwtTouchClamp(value, 0.25, 0.95);
    mwtTouchWriteConfig(config);
    applyConfig();
  });

  if (button) {
    button.addEventListener('click', () => {
      if (modalEl.hidden) open();
      else close();
    });
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });
  function syncFullscreenPill() {
    if (!pillFullscreen) return;
    let fullscreen = false;
    try {
      fullscreen = Boolean(
        window.__mwtFullscreen?.isFullscreen?.() ||
        document.fullscreenElement ||
        document.webkitFullscreenElement
      );
    } catch {
      fullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }
    pillFullscreen.textContent = fullscreen ? '退出全屏' : '全屏';
    pillFullscreen.classList.toggle('is-active', fullscreen);
  }
  document.addEventListener('fullscreenchange', syncFullscreenPill);
  document.addEventListener('webkitfullscreenchange', syncFullscreenPill);
  window.addEventListener('mwt-fullscreenchange', syncFullscreenPill);
  syncFullscreenPill();
  const updatePillFps = () => {
    if (!config.enabled) return;
    const rFps = Number(state?.renderFps || state?.fps || 0);
    pillFps.textContent = rFps > 0 ? Math.round(rFps) + ' FPS' : '-- FPS';
  };
  updatePillFps();
  setInterval(updatePillFps, 500);
  window.addEventListener('contextmenu', e => {
    if (config.enabled && modalEl.hidden) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  const controller = {
    modalEl,
    rootEl,
    open,
    close,
    getConfig,
    setConfig,
    setMode,
    setEnabled,
    enterEditMode,
    exitEditMode,
    resetLayout,
    resetAll,
    releaseAll,
    getDebugState,
  };

  window.__mwtTouch = controller;
  applyConfig();
  syncBackgroundPolicy();
  return controller;
}
// ---- crosshair-control.mjs ----
// 电脑端准星设置：7 种分部件准星样式（含战术箭簇）、开火动态扩散、自定义中心点（防散光重影）、
// 内置全屏可用 RGB 调色盘、尺寸/透明度持久化与暗底/亮底实时 1:1 试射预览，
// 并统一接管 #mwt-crosshair 浮层与“真可见才隐藏系统鼠标”双保险。
// 零依赖；由 build.mjs 打包进 mwt-save.js 的同一 IIFE，
// 顶层名称统一带 MWT_CROSSHAIR_ / mwtCrosshair 前缀避免与其他模块冲突。

const MWT_CROSSHAIR_STORAGE_KEY = 'mwt3.crosshair.v1';
const MWT_CROSSHAIR_STYLE_ID = 'mwt-crosshair-ui-styles';
const MWT_CROSSHAIR_MODAL_ID = 'mwt-crosshair-modal';

const MWT_CROSSHAIR_DEFAULT_CONFIG = Object.freeze({
  style: 'tech',
  size: 44,
  color: '#38f2ff',
  opacity: 0.95,
  centerDotMode: 'same',
  centerDotColor: '#ff3b30',
  fireSpread: true,
  spreadAmount: 5,
});

const MWT_CROSSHAIR_STYLES = [
  { style: 'tech', title: '科技十字', desc: '深色描边 + 四向十字 + 外圈虚线 + 可调中心点' },
  { style: 'arrow', title: '战术箭簇', desc: '四向刻度箭簇 + 方形中心点，开火分向扩散' },
  { style: 'dot', title: '圆环准星', desc: '干净单环 + 可调中心点' },
  { style: 'sniper', title: '狙击细十字', desc: '细长十字刻度线 + 可调中心点' },
  { style: 'bold', title: '醒目粗十字', desc: '加粗高对比十字，满屏弹幕不丢' },
  { style: 'triangle', title: '战术三角', desc: '三向缺口战术准星 + 可调中心点' },
  { style: 'off', title: '关闭（系统鼠标）', desc: '不显示准星，使用系统默认鼠标指针' },
];

const MWT_CROSSHAIR_COLORS = [
  { color: '#38f2ff', name: '科技青' },
  { color: '#84ff00', name: '战术酸绿' },
  { color: '#ff3b30', name: '战术红' },
  { color: '#22c55e', name: '荧光绿' },
  { color: '#facc15', name: '亮金黄' },
  { color: '#ffffff', name: '纯白' },
];

const MWT_CROSSHAIR_DOT_COLORS = [
  { color: '#ff3b30', name: '经典红' },
  { color: '#ffffff', name: '纯白' },
  { color: '#84ff00', name: '战术酸绿' },
  { color: '#38f2ff', name: '科技青' },
  { color: '#facc15', name: '亮金黄' },
  { color: '#f43f5e', name: '洋红' },
];

const MWT_CROSSHAIR_MODAL_SELECTOR =
  '.mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-bgm-modal, .mwt-save-guard-backdrop, .mwt-lock-overlay, .mwt-hud-layout-overlay, #boot';
const MWT_CROSSHAIR_BLOCK_SELECTOR =
  '.mwt-touch-pill, .mwt-touch-btn, .mwt-touch-banner, #controls, footer, button, a, input, select, textarea, label, .mwt-save-backdrop, .mwt-mod-backdrop, .mwt-fps-backdrop, .mwt-touch-backdrop, .mwt-crosshair-backdrop, .mwt-save-guard-backdrop, .mwt-lock-overlay, .mwt-hud-layout-overlay, .mwt-hud-layout-panel';

function mwtCrosshairFindStyle(style) {
  return MWT_CROSSHAIR_STYLES.find(item => item.style === style) || null;
}

function mwtCrosshairNormalizeHex(value) {
  if (typeof value !== 'string') return null;
  let hex = value.trim().toLowerCase();
  if (!hex) return null;
  if (!hex.startsWith('#')) hex = `#${hex}`;
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  if (/^#[0-9a-f]{6}$/.test(hex)) return hex;
  return null;
}

function mwtCrosshairHexToRgb(hex) {
  const clean = mwtCrosshairNormalizeHex(hex) || '#38f2ff';
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

function mwtCrosshairRgbToHex(r, g, b) {
  const clamp = v => Math.min(255, Math.max(0, Math.round(Number(v) || 0)));
  const toHex = v => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mwtCrosshairRgbToHsv(r, g, b) {
  const rn = Math.min(255, Math.max(0, r)) / 255;
  const gn = Math.min(255, Math.max(0, g)) / 255;
  const bn = Math.min(255, Math.max(0, b)) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function mwtCrosshairHsvToRgb(h, s, v) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = Math.min(1, Math.max(0, Number(s) || 0));
  const vv = Math.min(1, Math.max(0, Number(v) || 0));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hh < 60) { r1 = c; g1 = x; }
  else if (hh < 120) { r1 = x; g1 = c; }
  else if (hh < 180) { g1 = c; b1 = x; }
  else if (hh < 240) { g1 = x; b1 = c; }
  else if (hh < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function mwtCrosshairClampSize(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.size) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(72, Math.max(24, n));
  return Math.round(clamped / 2) * 2;
}

function mwtCrosshairClampOpacity(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.opacity) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(1, Math.max(0.35, n));
  return Math.round(clamped * 20) / 20;
}

function mwtCrosshairClampSpread(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.spreadAmount) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(10, Math.max(2, Math.round(n)));
}

function mwtCrosshairNormalizeDotMode(value, fallback = MWT_CROSSHAIR_DEFAULT_CONFIG.centerDotMode) {
  if (value === 'same' || value === 'custom' || value === 'none') return value;
  return fallback;
}

function mwtCrosshairNormalizeConfig(raw) {
  const base = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
  if (!raw || typeof raw !== 'object') return base;
  const style = mwtCrosshairFindStyle(raw.style);
  if (style) base.style = style.style;
  base.size = mwtCrosshairClampSize(raw.size, base.size);
  const color = mwtCrosshairNormalizeHex(raw.color);
  if (color) base.color = color;
  base.opacity = mwtCrosshairClampOpacity(raw.opacity, base.opacity);
  base.centerDotMode = mwtCrosshairNormalizeDotMode(raw.centerDotMode, base.centerDotMode);
  const dotColor = mwtCrosshairNormalizeHex(raw.centerDotColor);
  if (dotColor) base.centerDotColor = dotColor;
  if (typeof raw.fireSpread === 'boolean') base.fireSpread = raw.fireSpread;
  base.spreadAmount = mwtCrosshairClampSpread(raw.spreadAmount, base.spreadAmount);
  return base;
}

function mwtCrosshairResolveDotColor(config) {
  if (!config || config.centerDotMode === 'none') return null;
  if (config.centerDotMode === 'custom') {
    return mwtCrosshairNormalizeHex(config.centerDotColor) || MWT_CROSSHAIR_DEFAULT_CONFIG.centerDotColor;
  }
  return mwtCrosshairNormalizeHex(config.color) || MWT_CROSSHAIR_DEFAULT_CONFIG.color;
}

function mwtCrosshairReadConfig() {
  try {
    const raw = window.localStorage.getItem(MWT_CROSSHAIR_STORAGE_KEY);
    if (!raw) return { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
    return mwtCrosshairNormalizeConfig(JSON.parse(raw));
  } catch {
    return { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
  }
}

function mwtCrosshairWriteConfig(config) {
  try {
    window.localStorage.setItem(MWT_CROSSHAIR_STORAGE_KEY, JSON.stringify(mwtCrosshairNormalizeConfig(config)));
  } catch {}
}

function mwtCrosshairArrowArmMarkup(c, angle) {
  const transformAttr = angle ? ` transform="rotate(${angle} 16 16)"` : '';
  return `<g${transformAttr}>
    <g fill="none" stroke="#030a12" stroke-opacity=".86" stroke-linecap="square" stroke-linejoin="miter" stroke-width="2.2">
      <path d="M13.2 1.6H18.8"/>
      <path d="M16 1.6V10.0"/>
      <path d="M14.2 4.8H17.8"/>
      <path d="M14.8 7.5H17.2"/>
      <path d="M16 11.4L14.8 8.6H17.2Z" fill="#030a12" stroke-width="1.4"/>
    </g>
    <g fill="none" stroke="${c}" stroke-linecap="square" stroke-linejoin="miter" stroke-width="1.2">
      <path d="M13.2 1.6H18.8"/>
      <path d="M16 1.6V10.0"/>
      <path d="M14.2 4.8H17.8"/>
      <path d="M14.8 7.5H17.2"/>
      <path d="M16 11.4L14.8 8.6H17.2Z" fill="${c}" stroke-width=".35"/>
    </g>
  </g>`;
}

function mwtCrosshairCenterCircleMarkup(dotColor, outerR, innerR) {
  if (!dotColor) return '';
  return `<g data-ch-part="center">
    <circle cx="16" cy="16" r="${outerR}" fill="#030a12" fill-opacity=".86"/>
    <circle cx="16" cy="16" r="${innerR}" fill="${dotColor}"/>
  </g>`;
}

function mwtCrosshairSvgMarkup(style, color, dotColor) {
  const c = mwtCrosshairNormalizeHex(color) || MWT_CROSSHAIR_DEFAULT_CONFIG.color;
  const resolvedDot = dotColor === undefined ? c : dotColor;
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" overflow="visible" aria-hidden="true">';

  if (style === 'tech') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="ring">
          <circle cx="16" cy="16" r="12.4" stroke="${c}" stroke-opacity=".52" stroke-width=".8" stroke-dasharray="1.6 2.8" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="9.4" stroke="#030a12" stroke-opacity=".85" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="9.4" stroke="${c}" stroke-opacity=".8" stroke-width=".85" vector-effect="non-scaling-stroke"/>
        </g>
        <g data-ch-part="top">
          <path d="M16 2.2V11.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M16 2.6V11" stroke="${c}" stroke-width="1.75"/>
          <path d="M16 5.2V10.4" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 20.8V29.8" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M16 21V29.4" stroke="${c}" stroke-width="1.75"/>
          <path d="M16 21.6V26.8" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.2 16H11.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M2.6 16H11" stroke="${c}" stroke-width="1.75"/>
          <path d="M5.2 16H10.4" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        <g data-ch-part="right">
          <path d="M20.8 16H29.8" stroke="#030a12" stroke-opacity=".86" stroke-width="3.6"/>
          <path d="M21 16H29.4" stroke="${c}" stroke-width="1.75"/>
          <path d="M21.6 16H26.8" stroke="#eaffff" stroke-opacity=".85" stroke-width=".85"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.2, 1.25)}
      </g>
    </svg>`;
  }

  if (style === 'arrow') {
    const squareCenter = resolvedDot
      ? `<g data-ch-part="center">
          <rect x="14.35" y="14.35" width="3.3" height="3.3" rx=".25" fill="#030a12" fill-opacity=".9" stroke="#030a12" stroke-opacity=".9" stroke-width="1.2"/>
          <rect x="14.6" y="14.6" width="2.8" height="2.8" rx=".15" fill="${resolvedDot}"/>
        </g>`
      : '';
    return `${open}
      <g>
        <g data-ch-part="top">${mwtCrosshairArrowArmMarkup(c, 0)}</g>
        <g data-ch-part="right">${mwtCrosshairArrowArmMarkup(c, 90)}</g>
        <g data-ch-part="bottom">${mwtCrosshairArrowArmMarkup(c, 180)}</g>
        <g data-ch-part="left">${mwtCrosshairArrowArmMarkup(c, 270)}</g>
        ${squareCenter}
      </g>
    </svg>`;
  }

  if (style === 'dot') {
    return `${open}
      <g fill="none">
        <g data-ch-part="ring-plain">
          <circle cx="16" cy="16" r="11.4" stroke="#030a12" stroke-opacity=".82" stroke-width="2.8" vector-effect="non-scaling-stroke"/>
          <circle cx="16" cy="16" r="11.4" stroke="${c}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 3.0, 1.95)}
      </g>
    </svg>`;
  }

  if (style === 'sniper') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="top">
          <path d="M16 2.2V12.5" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M16 2.8V12.2" stroke="${c}" stroke-width=".95"/>
          <path d="M14.3 7.5H17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M14.5 7.5H17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 19.5V29.8" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M16 19.8V29.2" stroke="${c}" stroke-width=".95"/>
          <path d="M14.3 24.5H17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M14.5 24.5H17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.2 16H12.5" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M2.8 16H12.2" stroke="${c}" stroke-width=".95"/>
          <path d="M7.5 14.3V17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M7.5 14.5V17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        <g data-ch-part="right">
          <path d="M19.5 16H29.8" stroke="#030a12" stroke-opacity=".84" stroke-width="2.2"/>
          <path d="M19.8 16H29.2" stroke="${c}" stroke-width=".95"/>
          <path d="M24.5 14.3V17.7" stroke="#030a12" stroke-opacity=".84" stroke-width="2.0"/>
          <path d="M24.5 14.5V17.5" stroke="${c}" stroke-width="1.05"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.2, 1.3)}
      </g>
    </svg>`;
  }

  if (style === 'bold') {
    return `${open}
      <g fill="none" stroke-linecap="round">
        <g data-ch-part="top">
          <path d="M16 2.6V11.2" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M16 3.2V10.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="bottom">
          <path d="M16 20.8V29.4" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M16 21.2V28.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="left">
          <path d="M2.6 16H11.2" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M3.2 16H10.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        <g data-ch-part="right">
          <path d="M20.8 16H29.4" stroke="#030a12" stroke-opacity=".88" stroke-width="5.8"/>
          <path d="M21.2 16H28.8" stroke="${c}" stroke-width="3.1"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.7, 1.55)}
      </g>
    </svg>`;
  }

  if (style === 'triangle') {
    return `${open}
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <g data-ch-part="tri-tl">
          <path d="M13.9 7.8L7.6 19.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M13.9 7.8L7.6 19.2" stroke="${c}" stroke-width="1.75"/>
        </g>
        <g data-ch-part="tri-tr">
          <path d="M18.1 7.8L24.4 19.2" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M18.1 7.8L24.4 19.2" stroke="${c}" stroke-width="1.75"/>
        </g>
        <g data-ch-part="tri-b">
          <path d="M8.6 23H23.4" stroke="#030a12" stroke-opacity=".86" stroke-width="3.4"/>
          <path d="M8.6 23H23.4" stroke="${c}" stroke-width="1.75"/>
        </g>
        ${mwtCrosshairCenterCircleMarkup(resolvedDot, 2.5, 1.5)}
      </g>
    </svg>`;
  }

  return '';
}

function mwtCrosshairInjectStyles() {
  if (document.getElementById(MWT_CROSSHAIR_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_CROSSHAIR_STYLE_ID;
  style.textContent = `
    #mwt-crosshair {
      position: fixed;
      left: 0;
      top: 0;
      pointer-events: none;
      z-index: 99999;
      display: none;
      will-change: transform;
      --mwt-spread: 0;
    }
    #mwt-crosshair.is-visible { display: block; }
    #mwt-crosshair svg { display: block; width: 100%; height: 100%; overflow: visible; }
    #mwt-crosshair [data-ch-part],
    .mwt-crosshair-preview-aim [data-ch-part] {
      transform-box: view-box;
    }
    #mwt-crosshair [data-ch-part="top"],
    .mwt-crosshair-preview-aim [data-ch-part="top"] {
      transform: translateY(calc(var(--mwt-spread, 0) * -1px));
    }
    #mwt-crosshair [data-ch-part="bottom"],
    .mwt-crosshair-preview-aim [data-ch-part="bottom"] {
      transform: translateY(calc(var(--mwt-spread, 0) * 1px));
    }
    #mwt-crosshair [data-ch-part="left"],
    .mwt-crosshair-preview-aim [data-ch-part="left"] {
      transform: translateX(calc(var(--mwt-spread, 0) * -1px));
    }
    #mwt-crosshair [data-ch-part="right"],
    .mwt-crosshair-preview-aim [data-ch-part="right"] {
      transform: translateX(calc(var(--mwt-spread, 0) * 1px));
    }
    #mwt-crosshair [data-ch-part="ring"],
    .mwt-crosshair-preview-aim [data-ch-part="ring"] {
      transform-origin: 16px 16px;
      transform: scale(calc(1 + var(--mwt-spread, 0) * 0.055)) rotate(calc(var(--mwt-spread, 0) * 2.2deg));
    }
    #mwt-crosshair [data-ch-part="ring-plain"],
    .mwt-crosshair-preview-aim [data-ch-part="ring-plain"] {
      transform-origin: 16px 16px;
      transform: scale(calc(1 + var(--mwt-spread, 0) * 0.06));
    }
    #mwt-crosshair [data-ch-part="tri-tl"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-tl"] {
      transform: translate(calc(var(--mwt-spread, 0) * -0.866px), calc(var(--mwt-spread, 0) * -0.5px));
    }
    #mwt-crosshair [data-ch-part="tri-tr"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-tr"] {
      transform: translate(calc(var(--mwt-spread, 0) * 0.866px), calc(var(--mwt-spread, 0) * -0.5px));
    }
    #mwt-crosshair [data-ch-part="tri-b"],
    .mwt-crosshair-preview-aim [data-ch-part="tri-b"] {
      transform: translateY(calc(var(--mwt-spread, 0) * 1px));
    }
    #stage.mwt-crosshair-active,
    #stage.mwt-crosshair-active swf2es-player,
    #stage.mwt-crosshair-active canvas {
      cursor: none !important;
    }
    .mwt-crosshair-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147482700;
      background: rgba(4, 8, 14, 0.82);
      backdrop-filter: blur(4px);
      display: grid;
      place-items: center;
      padding: 14px;
    }
    .mwt-crosshair-backdrop[hidden] { display: none; }
    .mwt-crosshair-dialog {
      width: min(740px, 100%);
      max-height: min(94dvh, 900px);
      display: flex;
      flex-direction: column;
      background: #0d1622;
      color: #d6e2ec;
      border: 1px solid #2f4a63;
      border-radius: 12px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(56, 242, 255, 0.08) inset;
      overflow: hidden;
      font: 14px/1.55 'Noto Sans CJK SC', 'MWTFont', system-ui, sans-serif;
    }
    .mwt-crosshair-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 13px 18px;
      background: linear-gradient(90deg, #112132, #0f1a27);
      border-bottom: 1px solid #22384d;
    }
    .mwt-crosshair-header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #fff;
    }
    .mwt-crosshair-header h2 b { color: #38f2ff; }
    .mwt-crosshair-close {
      background: #202d3c;
      color: #c3d2de;
      border: 1px solid #3b5067;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
      font-size: 13px;
    }
    .mwt-crosshair-close:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-body {
      padding: 14px 18px 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .mwt-crosshair-section-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mwt-crosshair-section-title {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 700;
      color: #7fd4ff;
      letter-spacing: .5px;
    }
    .mwt-crosshair-hint {
      font-size: 11px;
      color: #8fa3b6;
    }
    .mwt-crosshair-demo-btn {
      background: #132334;
      color: #c3d2de;
      border: 1px solid #2f4b66;
      border-radius: 999px;
      padding: 3px 11px;
      font: inherit;
      font-size: 11.5px;
      cursor: pointer;
    }
    .mwt-crosshair-demo-btn:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-demo-btn.is-active {
      background: rgba(56, 242, 255, 0.16);
      border-color: #38f2ff;
      color: #7ef6ff;
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.25) inset;
    }
    .mwt-crosshair-preview {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .mwt-crosshair-preview-pane {
      position: relative;
      height: 128px;
      border-radius: 8px;
      border: 1px solid #2b4258;
      display: grid;
      place-items: center;
      overflow: hidden;
      cursor: crosshair;
      user-select: none;
    }
    .mwt-crosshair-preview-pane.is-dark {
      background: radial-gradient(circle at 50% 50%, #121d2a 0%, #05090f 78%);
    }
    .mwt-crosshair-preview-pane.is-light {
      background: radial-gradient(circle at 50% 50%, #ffffff 0%, #cfdae3 80%);
      border-color: #8fa6b8;
    }
    .mwt-crosshair-preview-label {
      position: absolute;
      top: 6px;
      left: 8px;
      font-size: 10px;
      letter-spacing: .4px;
      color: #7f97ab;
      pointer-events: none;
    }
    .mwt-crosshair-preview-tip {
      position: absolute;
      bottom: 5px;
      right: 8px;
      font-size: 10px;
      color: #6b8499;
      pointer-events: none;
    }
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-preview-label,
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-preview-tip { color: #4b6172; }
    .mwt-crosshair-preview-aim {
      display: grid;
      place-items: center;
      flex: none;
      --mwt-spread: 0;
      pointer-events: none;
    }
    .mwt-crosshair-preview-aim svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .mwt-crosshair-preview-aim.is-off {
      width: auto !important;
      height: auto !important;
      opacity: 1 !important;
    }
    .mwt-crosshair-off-label {
      font-size: 12px;
      color: #8fa3b6;
      white-space: nowrap;
    }
    .mwt-crosshair-preview-pane.is-light .mwt-crosshair-off-label { color: #4b6172; }
    .mwt-crosshair-styles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 580px) {
      .mwt-crosshair-styles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .mwt-crosshair-preview-pane { height: 108px; }
    }
    .mwt-crosshair-style {
      display: flex;
      align-items: center;
      gap: 9px;
      text-align: left;
      background: #111c2a;
      color: #d6e2ec;
      border: 1px solid #263b50;
      border-radius: 8px;
      padding: 8px 10px;
      cursor: pointer;
      font: inherit;
      min-width: 0;
    }
    .mwt-crosshair-style:hover { border-color: #4d6b89; }
    .mwt-crosshair-style.is-active {
      border-color: #38f2ff;
      background: rgba(56, 242, 255, 0.1);
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.35) inset;
    }
    .mwt-crosshair-style-thumb {
      flex: none;
      width: 34px;
      height: 34px;
      display: grid;
      place-items: center;
      border-radius: 6px;
      background: radial-gradient(circle at 50% 50%, #12202e 0%, #070c12 82%);
      border: 1px solid #24394d;
    }
    .mwt-crosshair-style-thumb svg { display: block; width: 100%; height: 100%; }
    .mwt-crosshair-thumb-off { font-size: 17px; color: #7e91a2; }
    .mwt-crosshair-style-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .mwt-crosshair-style-text b { font-size: 13px; color: #fff; }
    .mwt-crosshair-style.is-active .mwt-crosshair-style-text b { color: #7fd4ff; }
    .mwt-crosshair-style-text i {
      font-style: normal;
      font-size: 11px;
      line-height: 1.32;
      color: #8fa3b6;
    }
    .mwt-crosshair-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      align-items: center;
    }
    @media (max-width: 560px) {
      .mwt-crosshair-grid-2 { grid-template-columns: 1fr; }
    }
    .mwt-crosshair-slider {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
    }
    .mwt-crosshair-slider.is-disabled { opacity: .48; }
    .mwt-crosshair-slider span { display: flex; justify-content: space-between; color: #c3d2de; }
    .mwt-crosshair-slider b {
      color: #7fd4ff;
      font: 600 13px/1.4 ui-monospace, Consolas, monospace;
    }
    .mwt-crosshair-slider input { width: 100%; accent-color: #38f2ff; }
    .mwt-crosshair-spread-bar {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 14px;
      align-items: center;
      padding: 10px 12px;
      border-radius: 8px;
      background: #101b28;
      border: 1px solid #24384c;
    }
    @media (max-width: 560px) {
      .mwt-crosshair-spread-bar { grid-template-columns: 1fr; gap: 8px; }
    }
    .mwt-crosshair-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      font-size: 13px;
      color: #e4eff8;
      user-select: none;
    }
    .mwt-crosshair-toggle input {
      width: 16px;
      height: 16px;
      accent-color: #38f2ff;
      cursor: pointer;
    }
    .mwt-crosshair-colors { display: flex; flex-wrap: wrap; gap: 7px; }
    .mwt-crosshair-color {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #111c2a;
      color: #c3d2de;
      border: 1px solid #2b4157;
      border-radius: 999px;
      padding: 4px 10px 4px 6px;
      cursor: pointer;
      font: inherit;
      font-size: 12px;
    }
    .mwt-crosshair-color:hover { border-color: #4d6b89; color: #fff; }
    .mwt-crosshair-color.is-active {
      border-color: #38f2ff;
      color: #fff;
      background: rgba(56, 242, 255, 0.12);
      box-shadow: 0 0 0 1px rgba(56, 242, 255, 0.35) inset;
    }
    .mwt-crosshair-color i {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.45);
      flex: none;
    }
    .mwt-crosshair-color i.is-rainbow {
      background: conic-gradient(#ff3b30, #facc15, #22c55e, #38f2ff, #6366f1, #ec4899, #ff3b30);
    }
    .mwt-crosshair-color i.is-none {
      background: linear-gradient(135deg, transparent 43%, #ef4444 43%, #ef4444 57%, transparent 57%), #1a2634;
    }
    .mwt-crosshair-palette {
      border-radius: 10px;
      border: 1px solid #30506d;
      background: #0b141f;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35) inset;
    }
    .mwt-crosshair-palette[hidden] { display: none; }
    .mwt-crosshair-palette-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12.5px;
      color: #9edcff;
      font-weight: 700;
    }
    .mwt-crosshair-palette-close {
      background: #1a2736;
      color: #b7c8d7;
      border: 1px solid #354c63;
      border-radius: 5px;
      padding: 2px 9px;
      font-size: 11.5px;
      cursor: pointer;
    }
    .mwt-crosshair-palette-close:hover { border-color: #38f2ff; color: #fff; }
    .mwt-crosshair-palette-grid {
      display: grid;
      grid-template-columns: 210px 1fr;
      gap: 14px;
      align-items: stretch;
    }
    @media (max-width: 580px) {
      .mwt-crosshair-palette-grid { grid-template-columns: 1fr; }
    }
    .mwt-crosshair-sv-wrap {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mwt-crosshair-sv {
      position: relative;
      width: 100%;
      height: 132px;
      border-radius: 7px;
      border: 1px solid #324c66;
      background-color: #38f2ff;
      background-image:
        linear-gradient(to top, #000000, rgba(0, 0, 0, 0)),
        linear-gradient(to right, #ffffff, rgba(255, 255, 255, 0));
      cursor: crosshair;
      touch-action: none;
      user-select: none;
      overflow: hidden;
    }
    .mwt-crosshair-sv-cursor {
      position: absolute;
      width: 13px;
      height: 13px;
      margin: -6.5px 0 0 -6.5px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      box-shadow: 0 0 0 1.5px #030a12, 0 2px 6px rgba(0, 0, 0, 0.7);
      pointer-events: none;
      left: 100%;
      top: 0%;
    }
    .mwt-crosshair-hue {
      position: relative;
      width: 100%;
      height: 16px;
      border-radius: 999px;
      border: 1px solid #324c66;
      background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
      cursor: ew-resize;
      touch-action: none;
      user-select: none;
    }
    .mwt-crosshair-hue-cursor {
      position: absolute;
      top: 50%;
      width: 12px;
      height: 18px;
      margin: -9px 0 0 -6px;
      border-radius: 4px;
      background: #fff;
      border: 2px solid #030a12;
      box-shadow: 0 1px 5px rgba(0, 0, 0, 0.65);
      pointer-events: none;
      left: 50%;
    }
    .mwt-crosshair-rgb-col {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-crosshair-rgb-row {
      display: grid;
      grid-template-columns: 20px 1fr 56px;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }
    .mwt-crosshair-rgb-row b {
      text-align: center;
      font: 700 12px/1 ui-monospace, Consolas, monospace;
    }
    .mwt-crosshair-rgb-row b.ch-r { color: #ff6b6b; }
    .mwt-crosshair-rgb-row b.ch-g { color: #51cf66; }
    .mwt-crosshair-rgb-row b.ch-b { color: #4dabf7; }
    .mwt-crosshair-rgb-row input[type="range"] {
      width: 100%;
      height: 8px;
      appearance: none;
      border-radius: 999px;
      border: 1px solid #2b4257;
      outline: none;
      cursor: pointer;
    }
    .mwt-crosshair-rgb-row input[type="range"]::-webkit-slider-thumb {
      appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #09131f;
      box-shadow: 0 0 4px rgba(0, 0, 0, 0.6);
    }
    .mwt-crosshair-rgb-row input[type="number"],
    .mwt-crosshair-hex-input {
      background: #122030;
      color: #e8f3fc;
      border: 1px solid #304b66;
      border-radius: 5px;
      padding: 3px 6px;
      font: 600 12px/1.3 ui-monospace, Consolas, monospace;
      width: 100%;
      box-sizing: border-box;
    }
    .mwt-crosshair-rgb-row input[type="number"]:focus,
    .mwt-crosshair-hex-input:focus {
      outline: none;
      border-color: #38f2ff;
    }
    .mwt-crosshair-hex-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-crosshair-swatch {
      width: 30px;
      height: 26px;
      border-radius: 5px;
      border: 1px solid rgba(255, 255, 255, 0.35);
      flex: none;
    }
    .mwt-crosshair-hex-row span {
      font-size: 11.5px;
      color: #8fa3b6;
      white-space: nowrap;
    }
    .mwt-crosshair-hex-input {
      width: 96px;
      text-transform: uppercase;
    }
    .mwt-crosshair-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 2px;
    }
    .mwt-crosshair-btn {
      background: #242f3c;
      color: #fff;
      border: 1px solid #445970;
      padding: 6px 14px;
      border-radius: 5px;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
    }
    .mwt-crosshair-btn:hover { border-color: #38f2ff; }
  `;
  document.head.append(style);
}

function createCrosshairControl(options = {}) {
  const previous = window.__mwtCrosshair;
  if (previous?.destroy) {
    try { previous.destroy(); } catch {}
  }

  const stage = options.stageEl || document.getElementById('stage');
  if (!stage) return null;

  const getPlayerSafe = () => {
    const internal = typeof options.getPlayer === 'function' ? options.getPlayer() : null;
    return internal || stage.querySelector('swf2es-player');
  };

  mwtCrosshairInjectStyles();

  let config = mwtCrosshairReadConfig();
  mwtCrosshairWriteConfig(config);

  const crosshair = options.crosshairEl || document.getElementById('mwt-crosshair') || (() => {
    const el = document.createElement('div');
    el.id = 'mwt-crosshair';
    el.setAttribute('aria-hidden', 'true');
    return el;
  })();
  if (!crosshair.isConnected) stage.append(crosshair);

  const modalEl = document.createElement('div');
  modalEl.id = MWT_CROSSHAIR_MODAL_ID;
  modalEl.className = 'mwt-crosshair-backdrop';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="mwt-crosshair-dialog" role="dialog" aria-modal="true" aria-labelledby="mwt-crosshair-title">
      <div class="mwt-crosshair-header">
        <h2 id="mwt-crosshair-title">准星设置（<b>电脑端</b>）</h2>
        <button type="button" class="mwt-crosshair-close" data-crosshair-action="close">关闭</button>
      </div>
      <div class="mwt-crosshair-body">
        <div class="mwt-crosshair-section-row">
          <div class="mwt-crosshair-section-title">实时 1:1 预览 <span class="mwt-crosshair-hint">（在预览框内按住左键可试射体验扩散）</span></div>
          <button type="button" class="mwt-crosshair-demo-btn" data-crosshair-action="toggle-demo" aria-pressed="false">▶ 试射演示</button>
        </div>
        <div class="mwt-crosshair-preview">
          <div class="mwt-crosshair-preview-pane is-dark" data-crosshair-preview-pane>
            <span class="mwt-crosshair-preview-label">暗底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
            <span class="mwt-crosshair-preview-tip">按住左键试射</span>
          </div>
          <div class="mwt-crosshair-preview-pane is-light" data-crosshair-preview-pane>
            <span class="mwt-crosshair-preview-label">亮底 1:1 预览</span>
            <div class="mwt-crosshair-preview-aim" data-crosshair-preview></div>
            <span class="mwt-crosshair-preview-tip">按住左键试射</span>
          </div>
        </div>

        <div class="mwt-crosshair-section-title">准星样式</div>
        <div class="mwt-crosshair-styles">
          ${MWT_CROSSHAIR_STYLES.map(item => `
            <button type="button" class="mwt-crosshair-style" data-crosshair-style="${item.style}" aria-pressed="false">
              <span class="mwt-crosshair-style-thumb" data-crosshair-thumb="${item.style}"></span>
              <span class="mwt-crosshair-style-text">
                <b>${item.title}</b>
                <i>${item.desc}</i>
              </span>
            </button>
          `).join('')}
        </div>

        <div class="mwt-crosshair-spread-bar">
          <label class="mwt-crosshair-toggle">
            <input type="checkbox" data-crosshair-toggle="fireSpread">
            <span>开火分部件动态扩散</span>
          </label>
          <label class="mwt-crosshair-slider" data-crosshair-spread-wrap>
            <span>扩散幅度 <b data-crosshair-value="spreadAmount">5（标准）</b></span>
            <input type="range" min="2" max="10" step="1" data-crosshair-slider="spreadAmount" aria-label="扩散幅度">
          </label>
        </div>

        <div class="mwt-crosshair-grid-2">
          <label class="mwt-crosshair-slider">
            <span>准星大小 <b data-crosshair-value="size">44 px</b></span>
            <input type="range" min="24" max="72" step="2" data-crosshair-slider="size" aria-label="准星大小">
          </label>
          <label class="mwt-crosshair-slider">
            <span>准星不透明度 <b data-crosshair-value="opacity">95%</b></span>
            <input type="range" min="0.35" max="1.0" step="0.05" data-crosshair-slider="opacity" aria-label="准星不透明度">
          </label>
        </div>

        <div class="mwt-crosshair-section-title">主色配色</div>
        <div class="mwt-crosshair-colors">
          ${MWT_CROSSHAIR_COLORS.map(item => `
            <button type="button" class="mwt-crosshair-color" data-crosshair-color="${item.color}" aria-pressed="false" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>
          `).join('')}
          <button type="button" class="mwt-crosshair-color" data-crosshair-palette-trigger="main" aria-expanded="false">
            <i class="is-rainbow" data-palette-badge="main"></i><span data-palette-label="main">更多颜色 (RGB)</span>
          </button>
        </div>

        <div class="mwt-crosshair-section-title">中心点配色 <span class="mwt-crosshair-hint">（散光玩家推荐「跟随主色」或「隐藏」，避免红蓝反差重影）</span></div>
        <div class="mwt-crosshair-colors">
          <button type="button" class="mwt-crosshair-color" data-crosshair-dot-mode="same" aria-pressed="false">
            <i data-dot-same-swatch style="background:${config.color}"></i><span>跟随主色（护眼）</span>
          </button>
          <button type="button" class="mwt-crosshair-color" data-crosshair-dot-mode="none" aria-pressed="false">
            <i class="is-none"></i><span>隐藏中心点</span>
          </button>
          ${MWT_CROSSHAIR_DOT_COLORS.map(item => `
            <button type="button" class="mwt-crosshair-color" data-crosshair-dot-color="${item.color}" aria-pressed="false" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>
          `).join('')}
          <button type="button" class="mwt-crosshair-color" data-crosshair-palette-trigger="center" aria-expanded="false">
            <i class="is-rainbow" data-palette-badge="center"></i><span data-palette-label="center">更多颜色 (RGB)</span>
          </button>
        </div>

        <div class="mwt-crosshair-palette" data-crosshair-palette hidden>
          <div class="mwt-crosshair-palette-head">
            <span data-palette-title>主色 · RGB 调色盘</span>
            <button type="button" class="mwt-crosshair-palette-close" data-crosshair-action="close-palette">收起调色盘</button>
          </div>
          <div class="mwt-crosshair-palette-grid">
            <div class="mwt-crosshair-sv-wrap">
              <div class="mwt-crosshair-sv" data-palette-sv>
                <div class="mwt-crosshair-sv-cursor" data-palette-sv-cursor></div>
              </div>
              <div class="mwt-crosshair-hue" data-palette-hue>
                <div class="mwt-crosshair-hue-cursor" data-palette-hue-cursor></div>
              </div>
            </div>
            <div class="mwt-crosshair-rgb-col">
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-r">R</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="r" aria-label="红色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="r" aria-label="红色数值">
              </label>
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-g">G</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="g" aria-label="绿色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="g" aria-label="绿色数值">
              </label>
              <label class="mwt-crosshair-rgb-row">
                <b class="ch-b">B</b>
                <input type="range" min="0" max="255" step="1" data-palette-rgb-slider="b" aria-label="蓝色通道">
                <input type="number" min="0" max="255" step="1" data-palette-rgb-num="b" aria-label="蓝色数值">
              </label>
              <div class="mwt-crosshair-hex-row">
                <div class="mwt-crosshair-swatch" data-palette-swatch></div>
                <span>HEX 色号</span>
                <input type="text" maxlength="7" spellcheck="false" class="mwt-crosshair-hex-input" data-palette-hex aria-label="十六进制色号">
              </div>
            </div>
          </div>
        </div>

        <div class="mwt-crosshair-footer">
          <button type="button" class="mwt-crosshair-btn" data-crosshair-action="reset">恢复默认</button>
          <button type="button" class="mwt-crosshair-btn" data-crosshair-action="close">关闭 (Esc)</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(modalEl);

  let active = false;
  let cursorHidden = false;
  let lastPlayer = null;
  let modalOpenedAt = 0;

  // 开火扩散动画状态（游戏本体与预览区分离）
  let gameFiring = false;
  let gameFireStart = 0;
  let gameSpread = 0;
  let previewHolding = false;
  let previewFireStart = 0;
  let previewSpread = 0;
  let demoActive = false;
  let demoStart = 0;
  let spreadRaf = 0;
  let spreadLastTs = 0;

  // RGB 调色盘状态
  let paletteOpen = false;
  let paletteTarget = 'main'; // 'main' | 'center'
  let paletteHsv = mwtCrosshairRgbToHsv(56, 242, 255);

  const lifetime = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const bind = (target, type, handler, opts) => {
    const normalized = typeof opts === 'boolean' ? { capture: opts } : (opts || {});
    if (lifetime) target.addEventListener(type, handler, { ...normalized, signal: lifetime.signal });
    else target.addEventListener(type, handler, opts);
  };

  function isTouchUiActive() {
    try {
      const dbg = window.__mwtTouch?.getDebugState?.();
      if (dbg) return Boolean(dbg.enabled && !dbg.collapsed);
      const touchState = window.MwtTouch?.getState?.();
      if (touchState) return Boolean(touchState.enabled) && !touchState.collapsed;
    } catch {}
    const touchRoot = document.querySelector('[data-mwt-touch-root], .mwt-touch-root');
    if (!touchRoot || touchRoot.hidden) return false;
    const rootStyle = getComputedStyle(touchRoot);
    if (rootStyle.display === 'none' || rootStyle.visibility === 'hidden' || rootStyle.opacity === '0') return false;
    for (const el of touchRoot.querySelectorAll('.mwt-touch-btn, .mwt-touch-zone')) {
      if (el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    return false;
  }

  function hasModal() {
    if (!modalEl.hidden) {
      const cs = getComputedStyle(modalEl);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    if (isTouchUiActive()) return true;
    for (const el of document.querySelectorAll(MWT_CROSSHAIR_MODAL_SELECTOR)) {
      if (el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return true;
    }
    return false;
  }

  function setCursorHidden(hidden) {
    const next = Boolean(hidden);
    if (cursorHidden === next && !next) return;
    cursorHidden = next;
    stage.classList.toggle('mwt-crosshair-active', next);
    const player = getPlayerSafe();
    if (lastPlayer && lastPlayer !== player) {
      try { lastPlayer.classList.remove('mwt-hide-cursor'); } catch {}
    }
    if (!player) { lastPlayer = null; return; }
    const root = player.shadowRoot;
    if (root) {
      let style = null;
      try { style = root.querySelector('#mwt-hide-cursor-style'); } catch {}
      if (!style) {
        style = document.createElement('style');
        style.id = 'mwt-hide-cursor-style';
        style.textContent = ':host(.mwt-hide-cursor), :host(.mwt-hide-cursor) canvas { cursor: none !important; }';
        root.append(style);
      }
    }
    player.classList.toggle('mwt-hide-cursor', next);
    lastPlayer = player;
  }

  function applySpreadCss() {
    crosshair.style.setProperty('--mwt-spread', gameSpread > 0.01 ? gameSpread.toFixed(3) : '0');
    if (!modalEl.hidden) {
      const val = previewSpread > 0.01 ? previewSpread.toFixed(3) : '0';
      for (const aim of modalEl.querySelectorAll('[data-crosshair-preview]')) {
        aim.style.setProperty('--mwt-spread', val);
      }
    }
  }

  function stepSpread(now) {
    const dt = spreadLastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - spreadLastTs) / 1000)) : 0.016;
    spreadLastTs = now;

    const canSpread = config.fireSpread && config.style !== 'off';
    const maxSpread = config.spreadAmount;

    if (canSpread && gameFiring) {
      const pulse = Math.sin((now - gameFireStart) * 0.052) * 0.2 * maxSpread;
      const target = Math.max(0.4, maxSpread * 0.82 + pulse);
      gameSpread += (target - gameSpread) * (1 - Math.exp(-dt * 28));
    } else if (gameSpread > 0) {
      gameSpread *= Math.exp(-dt * 14);
      if (gameSpread < 0.02) gameSpread = 0;
    }

    const demoFiring = !modalEl.hidden && demoActive && canSpread && (((now - demoStart) % 1150) < 580);
    if (!modalEl.hidden && canSpread && (previewHolding || demoFiring)) {
      const refStart = previewHolding ? previewFireStart : demoStart;
      const pulse = Math.sin((now - refStart) * 0.052) * 0.2 * maxSpread;
      const target = Math.max(0.4, maxSpread * 0.82 + pulse);
      previewSpread += (target - previewSpread) * (1 - Math.exp(-dt * 28));
    } else if (previewSpread > 0) {
      previewSpread *= Math.exp(-dt * 14);
      if (previewSpread < 0.02) previewSpread = 0;
    }

    applySpreadCss();

    const keepRunning =
      (canSpread && gameFiring) ||
      gameSpread > 0 ||
      (!modalEl.hidden && canSpread && (previewHolding || demoActive)) ||
      previewSpread > 0;

    if (keepRunning) {
      spreadRaf = requestAnimationFrame(stepSpread);
    } else {
      spreadRaf = 0;
      spreadLastTs = 0;
    }
  }

  function ensureSpreadLoop() {
    if (!spreadRaf) {
      spreadLastTs = 0;
      spreadRaf = requestAnimationFrame(stepSpread);
    }
  }

  function hide() {
    if (active) {
      active = false;
      crosshair.classList.remove('is-visible');
    }
    if (gameFiring) {
      gameFiring = false;
      if (gameSpread > 0) ensureSpreadLoop();
    }
    setCursorHidden(false);
  }

  function isCrosshairVisible() {
    if (config.style === 'off' || !active) return false;
    if (!crosshair.isConnected) return false;
    const cs = getComputedStyle(crosshair);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const rect = crosshair.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function formatSpreadLabel(val) {
    if (val <= 3) return `${val}（微幅）`;
    if (val <= 6) return `${val}（标准）`;
    if (val <= 8) return `${val}（明显）`;
    return `${val}（大幅）`;
  }

  function syncPaletteUi(skipSource = null) {
    const paletteEl = modalEl.querySelector('[data-crosshair-palette]');
    if (!paletteEl) return;
    paletteEl.hidden = !paletteOpen;

    const mainTrigger = modalEl.querySelector('[data-crosshair-palette-trigger="main"]');
    const centerTrigger = modalEl.querySelector('[data-crosshair-palette-trigger="center"]');
    const mainPresetHit = MWT_CROSSHAIR_COLORS.some(item => item.color.toLowerCase() === config.color.toLowerCase());
    const centerPresetHit = MWT_CROSSHAIR_DOT_COLORS.some(item => item.color.toLowerCase() === config.centerDotColor.toLowerCase());

    if (mainTrigger) {
      const isCustom = !mainPresetHit;
      mainTrigger.classList.toggle('is-active', (paletteOpen && paletteTarget === 'main') || isCustom);
      mainTrigger.setAttribute('aria-expanded', paletteOpen && paletteTarget === 'main' ? 'true' : 'false');
      const badge = mainTrigger.querySelector('[data-palette-badge="main"]');
      const label = mainTrigger.querySelector('[data-palette-label="main"]');
      if (badge) {
        badge.classList.toggle('is-rainbow', !isCustom);
        badge.style.background = isCustom ? config.color : '';
      }
      if (label) label.textContent = isCustom ? `自定义 ${config.color.toUpperCase()}` : '更多颜色 (RGB)';
    }

    if (centerTrigger) {
      const isCustom = config.centerDotMode === 'custom' && !centerPresetHit;
      centerTrigger.classList.toggle('is-active', (paletteOpen && paletteTarget === 'center') || isCustom);
      centerTrigger.setAttribute('aria-expanded', paletteOpen && paletteTarget === 'center' ? 'true' : 'false');
      const badge = centerTrigger.querySelector('[data-palette-badge="center"]');
      const label = centerTrigger.querySelector('[data-palette-label="center"]');
      if (badge) {
        badge.classList.toggle('is-rainbow', !isCustom);
        badge.style.background = isCustom ? config.centerDotColor : '';
      }
      if (label) label.textContent = isCustom ? `自定义 ${config.centerDotColor.toUpperCase()}` : '更多颜色 (RGB)';
    }

    if (!paletteOpen) return;

    const titleEl = paletteEl.querySelector('[data-palette-title]');
    if (titleEl) {
      titleEl.textContent = paletteTarget === 'center' ? '中心点 · RGB 调色盘' : '准星主色 · RGB 调色盘';
    }

    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    const hex = mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b);
    const pureHueRgb = mwtCrosshairHsvToRgb(paletteHsv.h, 1, 1);
    const pureHueHex = mwtCrosshairRgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

    const svEl = paletteEl.querySelector('[data-palette-sv]');
    const svCursor = paletteEl.querySelector('[data-palette-sv-cursor]');
    const hueCursor = paletteEl.querySelector('[data-palette-hue-cursor]');
    if (svEl) svEl.style.backgroundColor = pureHueHex;
    if (svCursor) {
      svCursor.style.left = `${(paletteHsv.s * 100).toFixed(2)}%`;
      svCursor.style.top = `${((1 - paletteHsv.v) * 100).toFixed(2)}%`;
    }
    if (hueCursor) {
      hueCursor.style.left = `${((paletteHsv.h / 360) * 100).toFixed(2)}%`;
    }

    const channels = [
      { key: 'r', val: rgb.r, grad: `linear-gradient(to right, rgb(0,${rgb.g},${rgb.b}), rgb(255,${rgb.g},${rgb.b}))` },
      { key: 'g', val: rgb.g, grad: `linear-gradient(to right, rgb(${rgb.r},0,${rgb.b}), rgb(${rgb.r},255,${rgb.b}))` },
      { key: 'b', val: rgb.b, grad: `linear-gradient(to right, rgb(${rgb.r},${rgb.g},0), rgb(${rgb.r},${rgb.g},255))` },
    ];
    for (const ch of channels) {
      const slider = paletteEl.querySelector(`[data-palette-rgb-slider="${ch.key}"]`);
      const num = paletteEl.querySelector(`[data-palette-rgb-num="${ch.key}"]`);
      if (slider) {
        slider.style.background = ch.grad;
        if (skipSource !== `slider-${ch.key}`) slider.value = String(ch.val);
      }
      if (num && skipSource !== `num-${ch.key}`) {
        num.value = String(ch.val);
      }
    }

    const swatch = paletteEl.querySelector('[data-palette-swatch]');
    if (swatch) swatch.style.background = hex;
    const hexInput = paletteEl.querySelector('[data-palette-hex]');
    if (hexInput && skipSource !== 'hex') {
      hexInput.value = hex.toUpperCase();
    }
  }

  function loadPaletteHsvFromTarget() {
    const activeHex = paletteTarget === 'center'
      ? (config.centerDotMode === 'custom' ? config.centerDotColor : config.color)
      : config.color;
    const rgb = mwtCrosshairHexToRgb(activeHex);
    paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
  }

  function openPalette(target) {
    if (paletteOpen && paletteTarget === target) {
      paletteOpen = false;
      syncPaletteUi();
      return;
    }
    paletteTarget = target === 'center' ? 'center' : 'main';
    paletteOpen = true;
    loadPaletteHsvFromTarget();
    syncPaletteUi();
    const paletteEl = modalEl.querySelector('[data-crosshair-palette]');
    if (paletteEl) {
      try { paletteEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
    }
  }

  function closePalette() {
    if (!paletteOpen) return;
    paletteOpen = false;
    syncPaletteUi();
  }

  function applyPaletteColor(hex, skipSource = null) {
    const normalized = mwtCrosshairNormalizeHex(hex);
    if (!normalized) return;
    if (paletteTarget === 'center') {
      config = mwtCrosshairNormalizeConfig({
        ...config,
        centerDotMode: 'custom',
        centerDotColor: normalized,
      });
    } else {
      config = mwtCrosshairNormalizeConfig({
        ...config,
        color: normalized,
      });
    }
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal(skipSource);
  }

  function paintPreview() {
    const dotColor = mwtCrosshairResolveDotColor(config);
    const svg = mwtCrosshairSvgMarkup(config.style, config.color, dotColor);
    for (const aim of modalEl.querySelectorAll('[data-crosshair-preview]')) {
      if (config.style === 'off') {
        aim.classList.add('is-off');
        aim.style.width = '';
        aim.style.height = '';
        aim.style.opacity = '';
        aim.innerHTML = '<span class="mwt-crosshair-off-label">系统鼠标</span>';
      } else {
        aim.classList.remove('is-off');
        aim.style.width = `${config.size}px`;
        aim.style.height = `${config.size}px`;
        aim.style.opacity = String(config.opacity);
        aim.innerHTML = svg;
      }
    }
    for (const thumb of modalEl.querySelectorAll('[data-crosshair-thumb]')) {
      const style = thumb.dataset.crosshairThumb;
      thumb.innerHTML = style === 'off'
        ? '<span class="mwt-crosshair-thumb-off">⊘</span>'
        : mwtCrosshairSvgMarkup(style, config.color, dotColor);
    }
    applySpreadCss();
  }

  function syncModal(skipPaletteSource = null) {
    for (const card of modalEl.querySelectorAll('[data-crosshair-style]')) {
      const activeCard = card.dataset.crosshairStyle === config.style;
      card.classList.toggle('is-active', activeCard);
      card.setAttribute('aria-pressed', activeCard ? 'true' : 'false');
    }
    for (const btn of modalEl.querySelectorAll('[data-crosshair-color]')) {
      const activeColor = btn.dataset.crosshairColor.toLowerCase() === config.color.toLowerCase();
      btn.classList.toggle('is-active', activeColor);
      btn.setAttribute('aria-pressed', activeColor ? 'true' : 'false');
    }

    const sameSwatch = modalEl.querySelector('[data-dot-same-swatch]');
    if (sameSwatch) sameSwatch.style.background = config.color;
    for (const btn of modalEl.querySelectorAll('[data-crosshair-dot-mode]')) {
      const activeMode = btn.dataset.crosshairDotMode === config.centerDotMode;
      btn.classList.toggle('is-active', activeMode);
      btn.setAttribute('aria-pressed', activeMode ? 'true' : 'false');
    }
    for (const btn of modalEl.querySelectorAll('[data-crosshair-dot-color]')) {
      const activeDotColor =
        config.centerDotMode === 'custom' &&
        btn.dataset.crosshairDotColor.toLowerCase() === config.centerDotColor.toLowerCase();
      btn.classList.toggle('is-active', activeDotColor);
      btn.setAttribute('aria-pressed', activeDotColor ? 'true' : 'false');
    }

    const spreadToggle = modalEl.querySelector('[data-crosshair-toggle="fireSpread"]');
    const spreadWrap = modalEl.querySelector('[data-crosshair-spread-wrap]');
    const spreadInput = modalEl.querySelector('[data-crosshair-slider="spreadAmount"]');
    const spreadLabel = modalEl.querySelector('[data-crosshair-value="spreadAmount"]');
    if (spreadToggle) spreadToggle.checked = Boolean(config.fireSpread);
    if (spreadWrap) spreadWrap.classList.toggle('is-disabled', !config.fireSpread);
    if (spreadInput) {
      spreadInput.value = String(config.spreadAmount);
      spreadInput.disabled = !config.fireSpread;
    }
    if (spreadLabel) spreadLabel.textContent = formatSpreadLabel(config.spreadAmount);

    const demoBtn = modalEl.querySelector('[data-crosshair-action="toggle-demo"]');
    if (demoBtn) {
      demoBtn.classList.toggle('is-active', demoActive);
      demoBtn.setAttribute('aria-pressed', demoActive ? 'true' : 'false');
      demoBtn.textContent = demoActive ? '■ 停止演示' : '▶ 试射演示';
    }

    const sizeInput = modalEl.querySelector('[data-crosshair-slider="size"]');
    const sizeLabel = modalEl.querySelector('[data-crosshair-value="size"]');
    if (sizeInput) sizeInput.value = String(config.size);
    if (sizeLabel) sizeLabel.textContent = `${config.size} px`;
    const opacityInput = modalEl.querySelector('[data-crosshair-slider="opacity"]');
    const opacityLabel = modalEl.querySelector('[data-crosshair-value="opacity"]');
    if (opacityInput) opacityInput.value = String(config.opacity);
    if (opacityLabel) opacityLabel.textContent = `${Math.round(config.opacity * 100)}%`;

    syncPaletteUi(skipPaletteSource);
    paintPreview();
  }

  function applyCrosshair() {
    const half = config.size / 2;
    const dotColor = mwtCrosshairResolveDotColor(config);
    crosshair.style.width = `${config.size}px`;
    crosshair.style.height = `${config.size}px`;
    crosshair.style.margin = `${-half}px 0 0 ${-half}px`;
    crosshair.style.opacity = String(config.opacity);
    crosshair.innerHTML = config.style === 'off' ? '' : mwtCrosshairSvgMarkup(config.style, config.color, dotColor);

    const pill = document.querySelector('[data-mwt-touch-pill="crosshair"]');
    if (pill) pill.classList.toggle('is-active', config.style !== 'off');

    if (config.style === 'off') {
      hide();
    } else if (isCrosshairVisible()) {
      setCursorHidden(true);
    } else {
      setCursorHidden(false);
    }
    applySpreadCss();
  }

  function isStagePoint(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    return (
      clientX >= rect.left && clientX <= rect.right &&
      clientY >= rect.top && clientY <= rect.bottom
    );
  }

  function onPointerMove(event) {
    if (event.pointerType !== 'mouse') { hide(); return; }
    if (config.style === 'off') { hide(); return; }
    const inside = isStagePoint(event.clientX, event.clientY);
    const blocked = event.target instanceof Element && event.target.closest(MWT_CROSSHAIR_BLOCK_SELECTOR);
    if (!inside || hasModal() || blocked) { hide(); return; }
    if (!crosshair.isConnected) stage.append(crosshair);
    crosshair.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0)`;
    if (!active) {
      active = true;
      crosshair.classList.add('is-visible');
    }
    if (isCrosshairVisible()) setCursorHidden(true);
    else setCursorHidden(false);
  }

  function onWindowPointerDown(event) {
    if (event.pointerType !== 'mouse') { hide(); return; }
    if (event.button !== 0) return;
    if (config.style === 'off' || !config.fireSpread) return;
    if (!isStagePoint(event.clientX, event.clientY)) return;
    const blocked = event.target instanceof Element && event.target.closest(MWT_CROSSHAIR_BLOCK_SELECTOR);
    if (hasModal() || blocked) return;
    gameFiring = true;
    gameFireStart = performance.now();
    gameSpread = Math.max(gameSpread, config.spreadAmount * 0.92);
    applySpreadCss();
    ensureSpreadLoop();
  }

  function onWindowPointerUp(event) {
    if (event && event.pointerType === 'mouse' && event.button !== 0) return;
    if (gameFiring) {
      gameFiring = false;
      ensureSpreadLoop();
    }
    if (previewHolding) {
      previewHolding = false;
      ensureSpreadLoop();
    }
  }

  function setConfig(partial) {
    const next = { ...config };
    if (partial && typeof partial === 'object') {
      if (typeof partial.style === 'string' && mwtCrosshairFindStyle(partial.style)) next.style = partial.style;
      if (partial.size !== undefined && Number.isFinite(Number(partial.size))) next.size = mwtCrosshairClampSize(partial.size, next.size);
      const nextColor = typeof partial.color === 'string' ? mwtCrosshairNormalizeHex(partial.color) : null;
      if (nextColor) next.color = nextColor;
      if (partial.opacity !== undefined && Number.isFinite(Number(partial.opacity))) next.opacity = mwtCrosshairClampOpacity(partial.opacity, next.opacity);
      if (typeof partial.centerDotMode === 'string') next.centerDotMode = mwtCrosshairNormalizeDotMode(partial.centerDotMode, next.centerDotMode);
      const nextDotColor = typeof partial.centerDotColor === 'string' ? mwtCrosshairNormalizeHex(partial.centerDotColor) : null;
      if (nextDotColor) next.centerDotColor = nextDotColor;
      if (typeof partial.fireSpread === 'boolean') next.fireSpread = partial.fireSpread;
      if (partial.spreadAmount !== undefined && Number.isFinite(Number(partial.spreadAmount))) {
        next.spreadAmount = mwtCrosshairClampSpread(partial.spreadAmount, next.spreadAmount);
      }
    }
    config = mwtCrosshairNormalizeConfig(next);
    if (!config.fireSpread || config.style === 'off') {
      gameFiring = false;
      previewHolding = false;
      if (gameSpread > 0 || previewSpread > 0) ensureSpreadLoop();
    }
    if (paletteOpen) loadPaletteHsvFromTarget();
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal();
    return getConfig();
  }

  function setStyle(style) {
    if (!mwtCrosshairFindStyle(style)) return config.style;
    return setConfig({ style }).style;
  }

  function setColor(color) {
    const hex = mwtCrosshairNormalizeHex(color);
    if (!hex) return config.color;
    return setConfig({ color: hex }).color;
  }

  function setCenterDotMode(mode) {
    if (mode !== 'same' && mode !== 'custom' && mode !== 'none') return config.centerDotMode;
    return setConfig({ centerDotMode: mode }).centerDotMode;
  }

  function setCenterDotColor(color) {
    const hex = mwtCrosshairNormalizeHex(color);
    if (!hex) return config.centerDotColor;
    return setConfig({ centerDotMode: 'custom', centerDotColor: hex }).centerDotColor;
  }

  function setFireSpread(enabled) {
    return setConfig({ fireSpread: Boolean(enabled) }).fireSpread;
  }

  function setSpreadAmount(amount) {
    return setConfig({ spreadAmount: amount }).spreadAmount;
  }

  function setSize(size) {
    return setConfig({ size }).size;
  }

  function setOpacity(opacity) {
    return setConfig({ opacity }).opacity;
  }

  function resetDefaults() {
    config = { ...MWT_CROSSHAIR_DEFAULT_CONFIG };
    demoActive = false;
    previewHolding = false;
    gameFiring = false;
    closePalette();
    mwtCrosshairWriteConfig(config);
    applyCrosshair();
    syncModal();
    if (gameSpread > 0 || previewSpread > 0) ensureSpreadLoop();
    return getConfig();
  }

  function getConfig() {
    return { ...config };
  }

  function open() {
    if (!modalEl.hidden) return;
    modalOpenedAt = performance.now();
    hide();
    modalEl.hidden = false;
    syncModal();
  }

  function close() {
    if (modalEl.hidden) return;
    modalEl.hidden = true;
    demoActive = false;
    previewHolding = false;
    previewSpread = 0;
    closePalette();
    applySpreadCss();
  }

  // 预览框按住左键试射
  modalEl.addEventListener('pointerdown', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pane = target.closest('[data-crosshair-preview-pane]');
    if (!pane) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (config.style === 'off' || !config.fireSpread) return;
    previewHolding = true;
    previewFireStart = performance.now();
    previewSpread = Math.max(previewSpread, config.spreadAmount * 0.92);
    applySpreadCss();
    ensureSpreadLoop();
  });

  // SV 2D 画板与彩虹色相条拖动取色
  const svEl = modalEl.querySelector('[data-palette-sv]');
  const hueEl = modalEl.querySelector('[data-palette-hue]');
  let svPointerId = null;
  let huePointerId = null;

  function updateSvFromClient(clientX, clientY) {
    if (!svEl) return;
    const rect = svEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const v = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    paletteHsv = { h: paletteHsv.h, s, v };
    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    applyPaletteColor(mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b), 'sv');
  }

  function updateHueFromClient(clientX) {
    if (!hueEl) return;
    const rect = hueEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    paletteHsv = { h: Math.min(359.99, ratio * 360), s: paletteHsv.s, v: paletteHsv.v };
    const rgb = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
    applyPaletteColor(mwtCrosshairRgbToHex(rgb.r, rgb.g, rgb.b), 'hue');
  }

  if (svEl) {
    svEl.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      svPointerId = event.pointerId;
      try { svEl.setPointerCapture?.(event.pointerId); } catch {}
      updateSvFromClient(event.clientX, event.clientY);
    });
    svEl.addEventListener('pointermove', event => {
      if (svPointerId !== event.pointerId) return;
      updateSvFromClient(event.clientX, event.clientY);
    });
    const endSv = event => {
      if (svPointerId !== event.pointerId) return;
      svPointerId = null;
      try { svEl.releasePointerCapture?.(event.pointerId); } catch {}
    };
    svEl.addEventListener('pointerup', endSv);
    svEl.addEventListener('pointercancel', endSv);
  }

  if (hueEl) {
    hueEl.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      huePointerId = event.pointerId;
      try { hueEl.setPointerCapture?.(event.pointerId); } catch {}
      updateHueFromClient(event.clientX);
    });
    hueEl.addEventListener('pointermove', event => {
      if (huePointerId !== event.pointerId) return;
      updateHueFromClient(event.clientX);
    });
    const endHue = event => {
      if (huePointerId !== event.pointerId) return;
      huePointerId = null;
      try { hueEl.releasePointerCapture?.(event.pointerId); } catch {}
    };
    hueEl.addEventListener('pointerup', endHue);
    hueEl.addEventListener('pointercancel', endHue);
  }

  modalEl.addEventListener('click', event => {
    const target = event.target;
    if (target === modalEl) {
      if (performance.now() - modalOpenedAt < 350) return;
      close();
      return;
    }
    if (!(target instanceof Element)) return;

    const styleBtn = target.closest('[data-crosshair-style]');
    if (styleBtn) {
      setStyle(styleBtn.dataset.crosshairStyle);
      return;
    }
    const colorBtn = target.closest('[data-crosshair-color]');
    if (colorBtn) {
      setColor(colorBtn.dataset.crosshairColor);
      return;
    }
    const dotModeBtn = target.closest('[data-crosshair-dot-mode]');
    if (dotModeBtn) {
      setCenterDotMode(dotModeBtn.dataset.crosshairDotMode);
      return;
    }
    const dotColorBtn = target.closest('[data-crosshair-dot-color]');
    if (dotColorBtn) {
      setCenterDotColor(dotColorBtn.dataset.crosshairDotColor);
      return;
    }
    const paletteTrigger = target.closest('[data-crosshair-palette-trigger]');
    if (paletteTrigger) {
      openPalette(paletteTrigger.dataset.crosshairPaletteTrigger);
      return;
    }
    const actionBtn = target.closest('[data-crosshair-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.crosshairAction;
    if (action === 'close') close();
    else if (action === 'reset') resetDefaults();
    else if (action === 'close-palette') closePalette();
    else if (action === 'toggle-demo') {
      demoActive = !demoActive;
      demoStart = performance.now();
      if (demoActive && !config.fireSpread) {
        setFireSpread(true);
      } else {
        syncModal();
      }
      ensureSpreadLoop();
    }
  });

  modalEl.addEventListener('change', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.dataset.crosshairToggle === 'fireSpread') {
      setFireSpread(target.checked);
    } else if (target.dataset.paletteHex !== undefined) {
      const hex = mwtCrosshairNormalizeHex(target.value);
      if (hex) {
        const rgb = mwtCrosshairHexToRgb(hex);
        paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
        applyPaletteColor(hex);
      } else {
        syncPaletteUi();
      }
    }
  });

  modalEl.addEventListener('input', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const slider = target.dataset.crosshairSlider;
    if (slider === 'size') {
      setConfig({ size: Number(target.value) });
      return;
    }
    if (slider === 'opacity') {
      setConfig({ opacity: Number(target.value) });
      return;
    }
    if (slider === 'spreadAmount') {
      setConfig({ spreadAmount: Number(target.value) });
      if (config.fireSpread && config.style !== 'off') {
        previewSpread = Math.max(previewSpread, config.spreadAmount * 0.9);
        applySpreadCss();
        ensureSpreadLoop();
      }
      return;
    }
    const rgbSliderKey = target.dataset.paletteRgbSlider;
    const rgbNumKey = target.dataset.paletteRgbNum;
    if (rgbSliderKey || rgbNumKey) {
      const key = rgbSliderKey || rgbNumKey;
      const cur = mwtCrosshairHsvToRgb(paletteHsv.h, paletteHsv.s, paletteHsv.v);
      const val = Math.min(255, Math.max(0, Math.round(Number(target.value) || 0)));
      cur[key] = val;
      paletteHsv = mwtCrosshairRgbToHsv(cur.r, cur.g, cur.b);
      applyPaletteColor(
        mwtCrosshairRgbToHex(cur.r, cur.g, cur.b),
        rgbNumKey ? `num-${key}` : `slider-${key}`,
      );
      return;
    }
    if (target.dataset.paletteHex !== undefined) {
      const hex = mwtCrosshairNormalizeHex(target.value);
      if (hex) {
        const rgb = mwtCrosshairHexToRgb(hex);
        paletteHsv = mwtCrosshairRgbToHsv(rgb.r, rgb.g, rgb.b);
        applyPaletteColor(hex, 'hex');
      }
    }
  });

  bind(document, 'keydown', event => {
    if (event.key === 'Escape' && !modalEl.hidden) close();
  });

  bind(window, 'pointermove', onPointerMove, { passive: true, capture: true });
  bind(window, 'pointerdown', onWindowPointerDown, { passive: true, capture: true });
  bind(window, 'pointerup', onWindowPointerUp, { passive: true, capture: true });
  bind(window, 'pointercancel', () => {
    hide();
    previewHolding = false;
    if (previewSpread > 0) ensureSpreadLoop();
  }, { passive: true, capture: true });
  bind(window, 'touchstart', hide, { passive: true, capture: true });
  bind(window, 'pointerout', event => { if (!event.relatedTarget) hide(); }, true);
  bind(window, 'blur', () => {
    hide();
    previewHolding = false;
    if (previewSpread > 0) ensureSpreadLoop();
  });
  bind(window, 'pagehide', hide);
  bind(document, 'mouseleave', hide);
  bind(document, 'visibilitychange', () => { if (document.hidden) hide(); });

  const modalObserver = new MutationObserver(() => { if (hasModal()) hide(); });
  modalObserver.observe(document.body, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (spreadRaf) {
      try { cancelAnimationFrame(spreadRaf); } catch {}
      spreadRaf = 0;
    }
    try { lifetime?.abort(); } catch {}
    try { modalObserver.disconnect(); } catch {}
    try { modalEl.remove(); } catch {}
    hide();
  }

  const controller = {
    modalEl,
    crosshairEl: crosshair,
    open,
    close,
    getConfig,
    setConfig,
    setStyle,
    setColor,
    setCenterDotMode,
    setCenterDotColor,
    setFireSpread,
    setSpreadAmount,
    setSize,
    setOpacity,
    resetDefaults,
    apply: applyCrosshair,
    hasModal,
    hide,
    getPlayer: getPlayerSafe,
    getDebugState: () => ({
      style: config.style,
      size: config.size,
      color: config.color,
      opacity: config.opacity,
      centerDotMode: config.centerDotMode,
      centerDotColor: config.centerDotColor,
      fireSpread: Boolean(config.fireSpread),
      spreadAmount: config.spreadAmount,
      currentSpread: Number(gameSpread.toFixed(3)),
      paletteOpen: Boolean(paletteOpen),
      paletteTarget,
      active: Boolean(active),
      visible: isCrosshairVisible(),
      cursorHidden: Boolean(cursorHidden),
      modalOpen: !modalEl.hidden,
      hasModal: hasModal(),
      touchUiActive: isTouchUiActive(),
      mountedInStage: crosshair.parentNode === stage,
    }),
    destroy,
  };

  window.__mwtCrosshair = controller;
  window.MwtCrosshair = Object.assign({}, window.MwtCrosshair || {}, {
    controller,
    open,
    close,
    getConfig,
    setConfig,
    setStyle,
    setColor,
    setCenterDotMode,
    setCenterDotColor,
    setFireSpread,
    setSpreadAmount,
    setSize,
    setOpacity,
    resetDefaults,
    getDebugState: controller.getDebugState,
  });

  applyCrosshair();
  syncModal();
  hide();
  return controller;
}

const mountCrosshairControl = createCrosshairControl;
// ---- hud-layout-control.mjs ----
const MWT_HUD_STORAGE_KEY = 'mwt3.hudLayout.v2';
const MWT_HUD_STYLE_ID = 'mwt-hud-layout-style';
const MWT_HUD_MIN_SCALE = 0.4;
const MWT_HUD_MAX_SCALE = 1.5;
const MWT_HUD_MIN_ALPHA = 0.2;
const MWT_HUD_MAX_ALPHA = 1.0;
const MWT_HUD_EDGE_PAD = 36;

const MWT_HUD_IDS = [
  'status',
  'topInfo',
  'vipAuto',
  'vipAutoCont',
  'battleStats',
  'btn_volume',
  'btn_menu',
  'btn_bag',
  'btn_shop',
  'bossBar',
  'skill_0',
  'skill_1',
  'skill_2',
  'skill_3',
  'skill_4',
  'weapon_0',
  'weapon_1',
  'weapon_2',
  'weapon_3',
  'weapon_4',
  'weapon_5',
  'weapon_6',
  'weapon_7',
];

const MWT_HUD_LABELS = {
  status: '左上状态栏',
  topInfo: '时间与 G 币',
  vipAuto: 'VIP 托管按钮',
  vipAutoCont: '连续托管开关',
  battleStats: '命中率 / 被击中 / 积分',
  btn_volume: '声音按钮',
  btn_menu: '菜单按钮',
  btn_bag: '背包按钮',
  btn_shop: '商城按钮',
  bossBar: 'Boss 血条',
  skill_0: '技能 1 (空格)',
  skill_1: '技能 2 (Q)',
  skill_2: '技能 3 (E)',
  skill_3: '技能 4 (F)',
  skill_4: '技能 5 (B)',
  weapon_0: '武器 1',
  weapon_1: '武器 2',
  weapon_2: '武器 3',
  weapon_3: '武器 4',
  weapon_4: '武器 5',
  weapon_5: '武器 6',
  weapon_6: '武器 7',
  weapon_7: '武器 8',
};

const MWT_HUD_SHORT_LABELS = {
  status: '状态栏',
  topInfo: '时间/G币',
  vipAuto: 'VIP托管',
  vipAutoCont: '连续托管',
  battleStats: '统计三栏',
  btn_volume: '声音',
  btn_menu: '菜单',
  btn_bag: '背包',
  btn_shop: '商城',
  bossBar: 'Boss血条',
  skill_0: '技能1',
  skill_1: '技能2',
  skill_2: '技能3',
  skill_3: '技能4',
  skill_4: '技能5',
  weapon_0: '武器1',
  weapon_1: '武器2',
  weapon_2: '武器3',
  weapon_3: '武器4',
  weapon_4: '武器5',
  weapon_5: '武器6',
  weapon_6: '武器7',
  weapon_7: '武器8',
};

const MWT_HUD_FALLBACK_FRAMES = {
  status: { x: 10, y: 10, w: 266, h: 122 },
  topInfo: { x: 804, y: 12, w: 146, h: 62 },
  vipAuto: { x: 814, y: 78, w: 126, h: 38 },
  vipAutoCont: { x: 814, y: 122, w: 126, h: 38 },
  battleStats: { x: 646, y: 12, w: 146, h: 98 },
  btn_volume: { x: 12, y: 504, w: 40, h: 42 },
  btn_menu: { x: 58, y: 504, w: 50, h: 42 },
  btn_bag: { x: 114, y: 504, w: 50, h: 42 },
  btn_shop: { x: 170, y: 504, w: 50, h: 42 },
  bossBar: { x: 280, y: 24, w: 400, h: 44 },
  skill_0: { x: 227, y: 486, w: 60, h: 62 },
  skill_1: { x: 294, y: 486, w: 60, h: 62 },
  skill_2: { x: 361, y: 486, w: 60, h: 62 },
  skill_3: { x: 428, y: 486, w: 60, h: 62 },
  skill_4: { x: 495, y: 486, w: 60, h: 62 },
  weapon_0: { x: 562, y: 492, w: 46, h: 56 },
  weapon_1: { x: 610, y: 492, w: 46, h: 56 },
  weapon_2: { x: 658, y: 492, w: 46, h: 56 },
  weapon_3: { x: 706, y: 492, w: 46, h: 56 },
  weapon_4: { x: 754, y: 492, w: 46, h: 56 },
  weapon_5: { x: 802, y: 492, w: 46, h: 56 },
  weapon_6: { x: 850, y: 492, w: 46, h: 56 },
  weapon_7: { x: 898, y: 492, w: 46, h: 56 },
};

function mwtHudClamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function mwtHudRound2(value) {
  return Math.round(value * 100) / 100;
}

function mwtHudParseBool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function mwtHudDecodeBody(body) {
  if (body == null) return null;
  if (typeof body === 'object' && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer)) {
    return body;
  }
  try {
    let text = '';
    if (typeof body === 'string') {
      text = body;
    } else if (body instanceof Uint8Array) {
      text = new TextDecoder().decode(body);
    } else if (body instanceof ArrayBuffer) {
      text = new TextDecoder().decode(new Uint8Array(body));
    }
    if (!text) return null;
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function mwtHudPickFinite(...values) {
  for (const v of values) {
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function mwtHudReadStorage() {
  const result = {};
  try {
    const raw = window.localStorage.getItem(MWT_HUD_STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    const items = parsed && typeof parsed.items === 'object' && parsed.items ? parsed.items : {};
    for (const id of MWT_HUD_IDS) {
      const it = items[id];
      if (!it || typeof it !== 'object') continue;
      result[id] = {
        dx: mwtHudRound2(mwtHudClamp(it.dx, -2000, 2000, 0)),
        dy: mwtHudRound2(mwtHudClamp(it.dy, -2000, 2000, 0)),
        scale: mwtHudRound2(mwtHudClamp(it.scale, MWT_HUD_MIN_SCALE, MWT_HUD_MAX_SCALE, 1)),
        alpha: mwtHudRound2(mwtHudClamp(it.alpha, MWT_HUD_MIN_ALPHA, MWT_HUD_MAX_ALPHA, 1)),
      };
    }
  } catch {
    // 忽略损坏或禁用存储
  }
  return result;
}

function mwtHudWriteStorage(items) {
  try {
    window.localStorage.setItem(
      MWT_HUD_STORAGE_KEY,
      JSON.stringify({ version: 1, items })
    );
  } catch {
    // 忽略配额或隐私模式异常
  }
}

function mwtHudEnsureStyle() {
  if (document.getElementById(MWT_HUD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MWT_HUD_STYLE_ID;
  style.textContent = `
    .mwt-hud-layout-overlay[hidden],
    .mwt-hud-layout-panel [hidden],
    .mwt-hud-toast[hidden] { display: none !important; }
    .mwt-hud-layout-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147482710;
      background: rgba(4, 10, 18, 0.28);
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: system-ui, -apple-system, "Microsoft YaHei", sans-serif;
    }
    .mwt-hud-layout-stage-frame {
      position: fixed;
      box-sizing: border-box;
      border: 1px dashed rgba(94, 214, 255, 0.45);
      pointer-events: auto;
      overflow: visible;
    }
    .mwt-hud-box {
      position: absolute;
      box-sizing: border-box;
      border: 1.5px dashed rgba(112, 214, 255, 0.85);
      background: rgba(14, 46, 74, 0.22);
      border-radius: 5px;
      cursor: grab;
      touch-action: none;
      display: flex;
      align-items: flex-start;
      justify-content: flex-start;
      padding: 2px;
      transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
    }
    .mwt-hud-box:hover {
      border-color: rgba(160, 236, 255, 0.98);
      background: rgba(24, 78, 118, 0.3);
    }
    .mwt-hud-box.is-selected {
      border: 2px solid #ffd25a;
      background: rgba(255, 206, 72, 0.18);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.65), 0 0 12px rgba(255, 210, 90, 0.55);
      z-index: 5;
    }
    .mwt-hud-box.is-dragging {
      cursor: grabbing;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.75), 0 0 18px rgba(84, 224, 255, 0.75);
      z-index: 8;
    }
    .mwt-hud-box-tag {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 10px;
      line-height: 1.25;
      font-weight: 700;
      color: #eef9ff;
      background: rgba(5, 16, 28, 0.84);
      border: 1px solid rgba(120, 206, 255, 0.45);
      pointer-events: none;
    }
    .mwt-hud-box.is-selected .mwt-hud-box-tag {
      color: #ffe38e;
      border-color: rgba(255, 210, 90, 0.8);
    }
    .mwt-hud-layout-panel {
      position: fixed;
      top: 155px;
      left: 50%;
      transform: translateX(-50%);
      width: min(350px, calc(100vw - 24px));
      z-index: 2147482715;
      background: linear-gradient(180deg, rgba(14, 24, 38, 0.96), rgba(9, 15, 24, 0.96));
      border: 1px solid rgba(102, 198, 255, 0.45);
      border-radius: 10px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
      color: #e8f4ff;
      font-size: 12px;
      overflow: hidden;
    }
    .mwt-hud-layout-panel.is-moved {
      transform: none;
    }
    .mwt-hud-layout-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: linear-gradient(90deg, rgba(22, 56, 86, 0.9), rgba(14, 32, 52, 0.9));
      border-bottom: 1px solid rgba(102, 198, 255, 0.28);
      cursor: move;
      touch-action: none;
    }
    .mwt-hud-layout-panel-title {
      font-weight: 700;
      font-size: 13px;
      color: #9ce6ff;
      letter-spacing: 0.3px;
    }
    .mwt-hud-layout-panel-hint {
      font-size: 11px;
      color: rgba(210, 232, 248, 0.75);
    }
    .mwt-hud-layout-panel-body {
      padding: 10px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .mwt-hud-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mwt-hud-row label {
      color: #b7d7ef;
      white-space: nowrap;
      font-size: 12px;
    }
    .mwt-hud-select {
      flex: 1;
      min-width: 0;
      background: rgba(6, 14, 24, 0.92);
      color: #f0f8ff;
      border: 1px solid rgba(108, 192, 248, 0.45);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 12px;
      outline: none;
    }
    .mwt-hud-slider-wrap {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .mwt-hud-slider {
      flex: 1;
      accent-color: #46c8ff;
      cursor: pointer;
    }
    .mwt-hud-val {
      width: 42px;
      text-align: right;
      font-variant-numeric: tabular-nums;
      color: #ffe28c;
      font-weight: 700;
    }
    .mwt-hud-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 2px;
    }
    .mwt-hud-btn {
      flex: 1;
      min-width: 82px;
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid rgba(114, 198, 255, 0.4);
      background: rgba(22, 48, 72, 0.85);
      color: #eaf6ff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease;
    }
    .mwt-hud-btn:hover {
      background: rgba(34, 72, 108, 0.95);
      border-color: rgba(152, 224, 255, 0.78);
    }
    .mwt-hud-btn-sync {
      flex-basis: 100%;
      background: rgba(28, 78, 86, 0.88);
      border-color: rgba(94, 232, 214, 0.55);
      color: #c8fff6;
    }
    .mwt-hud-btn-sync:hover {
      background: rgba(36, 104, 114, 0.95);
    }
    .mwt-hud-btn-danger {
      background: rgba(88, 32, 36, 0.85);
      border-color: rgba(255, 130, 130, 0.45);
      color: #ffd8d8;
    }
    .mwt-hud-btn-danger:hover {
      background: rgba(122, 40, 46, 0.95);
    }
    .mwt-hud-btn-primary {
      background: linear-gradient(180deg, #1d7cc2, #145b92);
      border-color: rgba(142, 226, 255, 0.78);
      color: #ffffff;
    }
    .mwt-hud-btn-primary:hover {
      background: linear-gradient(180deg, #2591df, #196dad);
    }
    .mwt-hud-toast {
      position: fixed;
      top: 56px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147482720;
      padding: 8px 16px;
      border-radius: 8px;
      background: rgba(12, 22, 34, 0.94);
      border: 1px solid rgba(255, 206, 84, 0.65);
      color: #ffe9a8;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      pointer-events: none;
      white-space: nowrap;
      max-width: calc(100vw - 32px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;
  document.head.appendChild(style);
}

function createHudLayoutControl({ stageEl, getPlayer, statusEl, state } = {}) {
  mwtHudEnsureStyle();

  const stored = mwtHudReadStorage();
  const items = {};
  for (const id of MWT_HUD_IDS) {
    items[id] = stored[id]
      ? { ...stored[id] }
      : { dx: 0, dy: 0, scale: 1, alpha: 1 };
  }

  const battleState = {
    inBattle: false,
    isArena: false,
    stageW: 960,
    stageH: 560,
    defaults: {},
  };

  let rev = 1;
  let editMode = false;
  let selectedId = 'status';
  let saveTimer = null;
  let toastTimer = null;
  let boxDrag = null;
  let panelDrag = null;
  let stageRect = { left: 0, top: 0, width: 960, height: 560 };

  function getFrame(id) {
    const reported = battleState.defaults[id];
    const fb = MWT_HUD_FALLBACK_FRAMES[id] || { x: 0, y: 0, w: 80, h: 40 };
    if (reported && reported.w > 0 && reported.h > 0) {
      return {
        x: reported.x,
        y: reported.y,
        w: reported.w,
        h: reported.h,
        label: reported.label || MWT_HUD_LABELS[id] || id,
      };
    }
    return {
      x: fb.x,
      y: fb.y,
      w: fb.w,
      h: fb.h,
      label: (reported && reported.label) || MWT_HUD_LABELS[id] || id,
    };
  }

  function clampItem(id, raw) {
    const frame = getFrame(id);
    const scale = mwtHudRound2(mwtHudClamp(raw?.scale, MWT_HUD_MIN_SCALE, MWT_HUD_MAX_SCALE, 1));
    const alpha = mwtHudRound2(mwtHudClamp(raw?.alpha, MWT_HUD_MIN_ALPHA, MWT_HUD_MAX_ALPHA, 1));
    const rawDx = Number(raw?.dx);
    const rawDy = Number(raw?.dy);
    if ((!Number.isFinite(rawDx) || rawDx === 0) && (!Number.isFinite(rawDy) || rawDy === 0) && scale === 1) {
      return { dx: 0, dy: 0, scale: 1, alpha };
    }
    const sw = Math.max(100, battleState.stageW || 960);
    const sh = Math.max(100, battleState.stageH || 560);
    const scaledW = Math.min(sw, Math.max(12, frame.w * scale));
    const scaledH = Math.min(sh, Math.max(12, frame.h * scale));
    const padX = Math.min(MWT_HUD_EDGE_PAD, Math.max(12, scaledW * 0.55));
    const padY = Math.min(MWT_HUD_EDGE_PAD, Math.max(12, scaledH * 0.55));
    const minDx = -frame.x - padX;
    const maxDx = sw - scaledW - frame.x + padX;
    const minDy = -frame.y - padY;
    const maxDy = sh - scaledH - frame.y + padY;
    const dx = mwtHudRound2(mwtHudClamp(rawDx, Math.min(minDx, maxDx), Math.max(minDx, maxDx), 0));
    const dy = mwtHudRound2(mwtHudClamp(rawDy, Math.min(minDy, maxDy), Math.max(minDy, maxDy), 0));
    return { dx, dy, scale, alpha };
  }

  function getNormalizedItems() {
    const out = {};
    for (const id of MWT_HUD_IDS) {
      out[id] = clampItem(id, items[id]);
    }
    return out;
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      mwtHudWriteStorage(getNormalizedItems());
    }, 150);
  }

  function flushSave() {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    mwtHudWriteStorage(getNormalizedItems());
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      toastEl.hidden = true;
    }, 2500);
  }

  function syncPillActive() {
    const pill = document.querySelector('[data-mwt-touch-pill="hud-layout"]');
    if (pill) pill.classList.toggle('is-active', editMode);
  }

  // ---- Build DOM ----
  const overlayEl = document.createElement('div');
  overlayEl.className = 'mwt-hud-layout-overlay';
  overlayEl.hidden = true;

  const stageFrameEl = document.createElement('div');
  stageFrameEl.className = 'mwt-hud-layout-stage-frame';
  overlayEl.appendChild(stageFrameEl);

  const boxMap = new Map();
  for (const id of MWT_HUD_IDS) {
    const box = document.createElement('div');
    box.className = 'mwt-hud-box';
    box.dataset.hudId = id;
    const tag = document.createElement('span');
    tag.className = 'mwt-hud-box-tag';
    tag.textContent = MWT_HUD_SHORT_LABELS[id] || id;
    box.appendChild(tag);
    stageFrameEl.appendChild(box);
    boxMap.set(id, box);
  }

  const panelEl = document.createElement('div');
  panelEl.className = 'mwt-hud-layout-panel';
  panelEl.innerHTML = `
    <div class="mwt-hud-layout-panel-head">
      <span class="mwt-hud-layout-panel-title">战斗界面布局编辑</span>
      <span class="mwt-hud-layout-panel-hint">拖动选框 · Esc退出</span>
    </div>
    <div class="mwt-hud-layout-panel-body">
      <div class="mwt-hud-row">
        <label for="mwt-hud-select">当前区块</label>
        <select id="mwt-hud-select" class="mwt-hud-select"></select>
      </div>
      <div class="mwt-hud-row">
        <label for="mwt-hud-scale">缩放大小</label>
        <div class="mwt-hud-slider-wrap">
          <input id="mwt-hud-scale" class="mwt-hud-slider" type="range" min="0.4" max="1.5" step="0.05" value="1" />
          <span class="mwt-hud-val" data-hud-val="scale">100%</span>
        </div>
      </div>
      <div class="mwt-hud-row">
        <label for="mwt-hud-alpha">不透明度</label>
        <div class="mwt-hud-slider-wrap">
          <input id="mwt-hud-alpha" class="mwt-hud-slider" type="range" min="0.2" max="1" step="0.05" value="1" />
          <span class="mwt-hud-val" data-hud-val="alpha">100%</span>
        </div>
      </div>
      <div class="mwt-hud-actions">
        <button type="button" class="mwt-hud-btn mwt-hud-btn-sync" data-hud-act="sync" hidden>同步大小/透明</button>
        <button type="button" class="mwt-hud-btn" data-hud-act="reset-one">重置当前项</button>
        <button type="button" class="mwt-hud-btn mwt-hud-btn-danger" data-hud-act="reset-all">全部默认</button>
        <button type="button" class="mwt-hud-btn mwt-hud-btn-primary" data-hud-act="done">保存并退出</button>
      </div>
    </div>
  `;
  overlayEl.appendChild(panelEl);

  const toastEl = document.createElement('div');
  toastEl.className = 'mwt-hud-toast';
  toastEl.hidden = true;

  document.body.appendChild(overlayEl);
  document.body.appendChild(toastEl);

  const panelHeadEl = panelEl.querySelector('.mwt-hud-layout-panel-head');
  const selectEl = panelEl.querySelector('#mwt-hud-select');
  const scaleInput = panelEl.querySelector('#mwt-hud-scale');
  const alphaInput = panelEl.querySelector('#mwt-hud-alpha');
  const scaleValEl = panelEl.querySelector('[data-hud-val="scale"]');
  const alphaValEl = panelEl.querySelector('[data-hud-val="alpha"]');
  const syncBtn = panelEl.querySelector('[data-hud-act="sync"]');
  const resetOneBtn = panelEl.querySelector('[data-hud-act="reset-one"]');
  const resetAllBtn = panelEl.querySelector('[data-hud-act="reset-all"]');
  const doneBtn = panelEl.querySelector('[data-hud-act="done"]');

  function buildSelectOptions() {
    selectEl.innerHTML = '';
    for (const id of MWT_HUD_IDS) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = getFrame(id).label;
      selectEl.appendChild(opt);
    }
    selectEl.value = selectedId;
  }

  function measureCanvasRect() {
    const player = typeof getPlayer === 'function' ? getPlayer() : null;
    const canvas = player?.shadowRoot?.querySelector?.('canvas') || player?.querySelector?.('canvas');
    const target = canvas || stageEl;
    if (target && typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        stageRect = { left: r.left, top: r.top, width: r.width, height: r.height };
        stageFrameEl.style.left = `${r.left}px`;
        stageFrameEl.style.top = `${r.top}px`;
        stageFrameEl.style.width = `${r.width}px`;
        stageFrameEl.style.height = `${r.height}px`;
        return;
      }
    }
    stageRect = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    stageFrameEl.style.left = '0px';
    stageFrameEl.style.top = '0px';
    stageFrameEl.style.width = `${window.innerWidth}px`;
    stageFrameEl.style.height = `${window.innerHeight}px`;
  }

  function refreshBox(id) {
    const box = boxMap.get(id);
    if (!box) return;
    const frame = getFrame(id);
    const it = clampItem(id, items[id]);
    items[id] = it;
    const sw = battleState.stageW || 960;
    const sh = battleState.stageH || 560;
    box.style.left = `${((frame.x + it.dx) / sw) * 100}%`;
    box.style.top = `${((frame.y + it.dy) / sh) * 100}%`;
    box.style.width = `${((frame.w * it.scale) / sw) * 100}%`;
    box.style.height = `${((frame.h * it.scale) / sh) * 100}%`;
    box.classList.toggle('is-selected', id === selectedId);
  }

  function getSyncGroup(id) {
    if (id.startsWith('weapon_')) {
      return {
        label: '同步大小/透明到8武器',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('weapon_')),
      };
    }
    if (id.startsWith('skill_')) {
      return {
        label: '同步大小/透明到5技能',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('skill_')),
      };
    }
    if (id.startsWith('btn_')) {
      return {
        label: '同步大小/透明到4菜单按钮',
        ids: MWT_HUD_IDS.filter(k => k.startsWith('btn_')),
      };
    }
    return null;
  }

  function refreshPanel() {
    const it = clampItem(selectedId, items[selectedId]);
    items[selectedId] = it;
    selectEl.value = selectedId;
    scaleInput.value = String(it.scale);
    alphaInput.value = String(it.alpha);
    scaleValEl.textContent = `${Math.round(it.scale * 100)}%`;
    alphaValEl.textContent = `${Math.round(it.alpha * 100)}%`;
    const group = getSyncGroup(selectedId);
    if (group) {
      syncBtn.hidden = false;
      syncBtn.textContent = group.label;
    } else {
      syncBtn.hidden = true;
    }
  }

  function refreshAll() {
    for (const id of MWT_HUD_IDS) refreshBox(id);
    refreshPanel();
  }

  function selectItem(id) {
    if (!MWT_HUD_IDS.includes(id)) return;
    selectedId = id;
    refreshAll();
  }

  function open() {
    if (editMode) return true;
    if (battleState.isArena) {
      showToast('竞技场暂不支持自定义战斗布局');
      return false;
    }
    if (!battleState.inBattle) {
      showToast('请先进入普通关卡战斗画面，再点击「布局」调整界面');
      return false;
    }
    window.__mwtTouch?.exitEditMode?.();
    window.__mwtCrosshairControl?.close?.();
    editMode = true;
    rev++;
    overlayEl.hidden = false;
    measureCanvasRect();
    buildSelectOptions();
    refreshAll();
    syncPillActive();
    if (statusEl) statusEl.textContent = '已进入战斗界面布局编辑模式';
    return true;
  }

  function close() {
    if (!editMode) return false;
    editMode = false;
    boxDrag = null;
    panelDrag = null;
    overlayEl.hidden = true;
    rev++;
    flushSave();
    syncPillActive();
    if (statusEl) statusEl.textContent = '战斗界面布局已保存';
    return true;
  }

  function toggle() {
    return editMode ? close() : open();
  }

  function resetAll() {
    for (const id of MWT_HUD_IDS) {
      items[id] = { dx: 0, dy: 0, scale: 1, alpha: 1 };
    }
    rev++;
    refreshAll();
    flushSave();
    showToast('已恢复全部默认战斗布局');
  }

  function applyDefaultEntry(id, raw) {
    if (!raw || typeof raw !== 'object' || !MWT_HUD_IDS.includes(id)) return;
    const x = mwtHudPickFinite(raw.x, raw.bx, raw.left);
    const y = mwtHudPickFinite(raw.y, raw.by, raw.top);
    const w = mwtHudPickFinite(raw.w, raw.bw, raw.width);
    const h = mwtHudPickFinite(raw.h, raw.bh, raw.height);
    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : '';
    const prev = battleState.defaults[id] || {};
    battleState.defaults[id] = {
      x: x !== null ? x : prev.x,
      y: y !== null ? y : prev.y,
      w: w !== null && w > 0 ? w : prev.w,
      h: h !== null && h > 0 ? h : prev.h,
      label: label || prev.label || '',
    };
  }

  function handleApiRequest(key, method, body) {
    if (key === 'api/hud-layout/state') {
      const parsed = mwtHudDecodeBody(body);
      if (parsed && typeof parsed === 'object') {
        const data = parsed.battleState && typeof parsed.battleState === 'object' ? parsed.battleState : parsed;
        if ('inBattle' in data) battleState.inBattle = mwtHudParseBool(data.inBattle);
        if ('isArena' in data) battleState.isArena = mwtHudParseBool(data.isArena);
        const sw = mwtHudPickFinite(data.stageW, data.stageWidth);
        const sh = mwtHudPickFinite(data.stageH, data.stageHeight);
        if (sw && sw > 100) battleState.stageW = sw;
        if (sh && sh > 100) battleState.stageH = sh;
        if (data.defaults && typeof data.defaults === 'object') {
          for (const id of MWT_HUD_IDS) {
            applyDefaultEntry(id, data.defaults[id]);
          }
        }
        if (Array.isArray(data.groups)) {
          for (const entry of data.groups) {
            if (entry && typeof entry.id === 'string') {
              applyDefaultEntry(entry.id, entry);
            }
          }
        }
        if (!battleState.inBattle && editMode) {
          close();
        } else if (editMode) {
          measureCanvasRect();
          buildSelectOptions();
          refreshAll();
        }
      }
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ rev, edit: editMode, items: getNormalizedItems() }),
      };
    }
    if (key === 'api/hud-layout/poll') {
      return {
        status: 200,
        type: 'application/json; charset=utf-8',
        text: JSON.stringify({ rev, edit: editMode, items: getNormalizedItems() }),
      };
    }
    return null;
  }

  // ---- Events & anti-leak ----
  for (const evtName of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) {
    overlayEl.addEventListener(evtName, e => {
      e.stopPropagation();
    });
  }

  stageFrameEl.addEventListener('pointerdown', e => {
    const target = e.target instanceof Element ? e.target.closest('.mwt-hud-box') : null;
    if (!target) return;
    const id = target.dataset.hudId;
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    selectItem(id);
    measureCanvasRect();
    const cur = clampItem(id, items[id]);
    boxDrag = {
      id,
      box: target,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: cur.dx,
      startDy: cur.dy,
    };
    target.classList.add('is-dragging');
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  stageFrameEl.addEventListener('pointermove', e => {
    if (!boxDrag || boxDrag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const sw = battleState.stageW || 960;
    const sh = battleState.stageH || 560;
    const scaleX = stageRect.width > 0 ? sw / stageRect.width : 1;
    const scaleY = stageRect.height > 0 ? sh / stageRect.height : 1;
    const nextDx = boxDrag.startDx + (e.clientX - boxDrag.startX) * scaleX;
    const nextDy = boxDrag.startDy + (e.clientY - boxDrag.startY) * scaleY;
    const cur = items[boxDrag.id];
    items[boxDrag.id] = clampItem(boxDrag.id, {
      ...cur,
      dx: nextDx,
      dy: nextDy,
    });
    rev++;
    refreshBox(boxDrag.id);
    scheduleSave();
  });

  function endBoxDrag(e) {
    if (!boxDrag || boxDrag.pointerId !== e.pointerId) return;
    boxDrag.box.classList.remove('is-dragging');
    try {
      boxDrag.box.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    boxDrag = null;
    flushSave();
  }
  stageFrameEl.addEventListener('pointerup', endBoxDrag);
  stageFrameEl.addEventListener('pointercancel', endBoxDrag);

  // Panel header drag
  panelHeadEl.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const rect = panelEl.getBoundingClientRect();
    panelEl.classList.add('is-moved');
    panelEl.style.left = `${rect.left}px`;
    panelEl.style.top = `${rect.top}px`;
    panelDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    try {
      panelHeadEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  panelHeadEl.addEventListener('pointermove', e => {
    if (!panelDrag || panelDrag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = panelEl.getBoundingClientRect();
    const maxL = Math.max(8, window.innerWidth - rect.width - 8);
    const maxT = Math.max(8, window.innerHeight - rect.height - 8);
    const nextL = mwtHudClamp(panelDrag.startLeft + (e.clientX - panelDrag.startX), 8, maxL, 8);
    const nextT = mwtHudClamp(panelDrag.startTop + (e.clientY - panelDrag.startY), 8, maxT, 8);
    panelEl.style.left = `${nextL}px`;
    panelEl.style.top = `${nextT}px`;
  });

  function endPanelDrag(e) {
    if (!panelDrag || panelDrag.pointerId !== e.pointerId) return;
    try {
      panelHeadEl.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    panelDrag = null;
  }
  panelHeadEl.addEventListener('pointerup', endPanelDrag);
  panelHeadEl.addEventListener('pointercancel', endPanelDrag);

  // Controls
  selectEl.addEventListener('change', () => {
    selectItem(selectEl.value);
  });

  scaleInput.addEventListener('input', () => {
    const cur = items[selectedId];
    items[selectedId] = clampItem(selectedId, { ...cur, scale: Number(scaleInput.value) });
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    scheduleSave();
  });
  scaleInput.addEventListener('change', flushSave);

  alphaInput.addEventListener('input', () => {
    const cur = items[selectedId];
    items[selectedId] = clampItem(selectedId, { ...cur, alpha: Number(alphaInput.value) });
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    scheduleSave();
  });
  alphaInput.addEventListener('change', flushSave);

  syncBtn.addEventListener('click', () => {
    const group = getSyncGroup(selectedId);
    if (!group) return;
    const src = clampItem(selectedId, items[selectedId]);
    for (const id of group.ids) {
      items[id] = clampItem(id, { ...items[id], scale: src.scale, alpha: src.alpha });
    }
    rev++;
    refreshAll();
    flushSave();
    showToast(`已将缩放 ${Math.round(src.scale * 100)}% 与透明度 ${Math.round(src.alpha * 100)}% 同步至同组`);
  });

  resetOneBtn.addEventListener('click', () => {
    items[selectedId] = { dx: 0, dy: 0, scale: 1, alpha: 1 };
    rev++;
    refreshBox(selectedId);
    refreshPanel();
    flushSave();
  });

  resetAllBtn.addEventListener('click', resetAll);
  doneBtn.addEventListener('click', close);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && editMode) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }, true);

  window.addEventListener('resize', () => {
    if (editMode) measureCanvasRect();
  });
  document.addEventListener('fullscreenchange', () => {
    if (editMode) measureCanvasRect();
  });

  buildSelectOptions();
  refreshAll();

  const controller = {
    modalEl: overlayEl,
    isOpen: () => editMode,
    open,
    close,
    toggle,
    resetAll,
    handleApiRequest,
    getState: () => ({
      rev,
      editMode,
      selectedId,
      battleState: { ...battleState },
      items: getNormalizedItems(),
    }),
  };

  if (window.MwtHudLayout) {
    window.MwtHudLayout.controller = controller;
  }
  return controller;
}
// ---- env-tips.mjs ----
/**
 * 运行环境提示模块（显卡渲染路径 / 浏览器内核版本）
 *
 * - 纯浏览器 DOM API，无外部依赖，可被直接拼入 mwt-save.js 与单文件 HTML。
 * - 保持 ES2018~ES2020 兼容（仅使用可选链 ?. 等现代基础语法，不使用 Object.hasOwn / .at / replaceAll 等）。
 * - 弹窗绝不踢出或阻止玩家继续游玩，支持按钮 / Esc / 点击遮罩关闭与「不再提示」持久化。
 */

const MWT_ENV_TIP_STORAGE_KEY = 'mwt3_env_tips_dismissed_v1';
const MWT_ENV_TIP_STYLE_ID = 'mwt-env-tips-style';
const MWT_ENV_TIP_OVERLAY_ID = 'mwt-env-tips-overlay';

const MWT_ENV_TIP_MOBILE_RE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i;
const MWT_ENV_TIP_SOFTWARE_RE = /SwiftShader|Microsoft Basic Render|llvmpipe|Software Rasterizer|SoftPipe|Mesa OffScreen|Basic Render Driver/i;
const MWT_ENV_TIP_DISCRETE_RE = /NVIDIA|GeForce|RTX\s*\d|GTX\s*\d|Quadro|Tesla|Radeon\s+RX|Radeon\s+Pro|Radeon\s+R9|Radeon\s+HD\s*[5-9]\d{3}|Intel\(R\)\s*Arc|Apple\s+M\d|Adreno|Mali|Immortalis|PowerVR|Apple\s+GPU/i;
const MWT_ENV_TIP_INTEGRATED_RE = /Intel\(R\)\s*(UHD|HD|Iris|Graphics)|Intel\s+(UHD|HD|Iris)|AMD\s+Radeon\(TM\)\s*Graphics|Radeon\s+Vega\s*[3678]|Radeon\(TM\)\s+Vega|AMD\s+Radeon\s+7[468]0M|AMD\s+Radeon\s+6[68]0M|Radeon\s+Graphics/i;

// 记录当前正在展示的弹窗关闭函数，避免并发或重复挂载产生多个遮罩
let mwtEnvTipActiveClose = null;

function mwtEnvTipGetUA() {
  try {
    if (typeof navigator !== 'undefined' && navigator.userAgent) {
      return String(navigator.userAgent);
    }
  } catch (err) {
    // 忽略受限环境下读取 navigator 的异常
  }
  return '';
}

function mwtEnvTipIsAndroidBridge() {
  try {
    const w = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
    if (w && w.MwtAndroid && typeof w.MwtAndroid.isAndroidApp === 'function') {
      return Boolean(w.MwtAndroid.isAndroidApp());
    }
  } catch (err) {
    // JSBridge 调用异常时按非 APK 处理
  }
  return false;
}

function mwtEnvTipProbeCanvasRenderer() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return '';
  }
  let renderer = '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;

    let gl = null;
    try {
      gl = canvas.getContext('webgl2');
    } catch (err2d) {
      gl = null;
    }
    if (!gl) {
      try {
        gl = canvas.getContext('webgl');
      } catch (err1d) {
        gl = null;
      }
    }

    if (gl) {
      try {
        if (typeof gl.getExtension === 'function' && typeof gl.getParameter === 'function') {
          const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
          if (debugExt && debugExt.UNMASKED_RENDERER_WEBGL !== undefined) {
            try {
              const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
              if (unmasked) renderer = String(unmasked);
            } catch (errParam) {
              // 隐私保护下读取失败时回退 gl.RENDERER
            }
          }
          if (!renderer && gl.RENDERER !== undefined) {
            const basic = gl.getParameter(gl.RENDERER);
            if (basic) renderer = String(basic);
          }
        }
      } finally {
        // 探测完成后立即释放临时 WebGL 上下文，避免占用显卡上下文配额
        try {
          if (typeof gl.getExtension === 'function') {
            const loseExt = gl.getExtension('WEBGL_lose_context');
            if (loseExt && typeof loseExt.loseContext === 'function') {
              loseExt.loseContext();
            }
          }
        } catch (errLose) {
          // 忽略释放异常
        }
      }
    }
  } catch (err) {
    return '';
  }
  return renderer;
}

/**
 * 检测当前 GPU 渲染器与分类
 * @returns {{ renderer: string, kind: 'software'|'discrete'|'integrated'|'unknown', isMobile: boolean }}
 */
function detectGpuInfo() {
  let renderer = '';
  try {
    const diag = typeof globalThis !== 'undefined' ? globalThis.__mwtGfxDiag : null;
    if (diag && diag.renderer !== undefined && diag.renderer !== null) {
      const raw = String(diag.renderer);
      if (raw.trim() !== '') renderer = raw;
    }
  } catch (err) {
    // 回退到离线 canvas 探测
  }

  if (!renderer) {
    renderer = mwtEnvTipProbeCanvasRenderer();
  }

  const ua = mwtEnvTipGetUA();
  const isMobile = MWT_ENV_TIP_MOBILE_RE.test(ua) || mwtEnvTipIsAndroidBridge();

  let kind = 'unknown';
  if (renderer) {
    if (MWT_ENV_TIP_SOFTWARE_RE.test(renderer)) {
      kind = 'software';
    } else if (MWT_ENV_TIP_DISCRETE_RE.test(renderer)) {
      kind = 'discrete';
    } else if (!isMobile && MWT_ENV_TIP_INTEGRATED_RE.test(renderer)) {
      kind = 'integrated';
    }
  }

  return { renderer: renderer, kind: kind, isMobile: isMobile };
}

/**
 * 检测浏览器内核版本与新旧程度
 * @returns {{ kernelLevel: 'too-old'|'aging'|'ok', browserName: string, majorVersion: number, isMobile: boolean, isAndroidApp: boolean }}
 */
function detectBrowserKernel() {
  const ua = mwtEnvTipGetUA();
  const isAndroidApp = mwtEnvTipIsAndroidBridge() || /\bwv\b/i.test(ua);
  const isMobile = MWT_ENV_TIP_MOBILE_RE.test(ua) || isAndroidApp;

  let chromeMajor = 0;
  let firefoxMajor = 0;
  let safariMajor = 0;
  let browserName = 'Unknown';
  let majorVersion = 0;

  // 优先识别 Chromium 套壳的 Edge，避免被其中的 Chrome/ 字段误判为 Chrome
  const edgeMatch = ua.match(/(?:Edg|EdgA|EdgiOS|Edge)\/(\d+)/);
  const firefoxMatch = ua.match(/Firefox\/(\d+)/);
  const chromeMatch = ua.match(/Chrome\/(\d+)/);
  const safariMatch = ua.match(/Version\/(\d+).*Safari\//);

  if (edgeMatch) {
    majorVersion = parseInt(edgeMatch[1], 10) || 0;
    chromeMajor = majorVersion; // Edge 内核主版本与 Chromium 同步
    browserName = 'Edge';
  } else if (firefoxMatch) {
    firefoxMajor = parseInt(firefoxMatch[1], 10) || 0;
    browserName = 'Firefox';
    majorVersion = firefoxMajor;
  } else if (chromeMatch) {
    chromeMajor = parseInt(chromeMatch[1], 10) || 0;
    browserName = 'Chrome';
    majorVersion = chromeMajor;
  } else if (safariMatch) {
    safariMajor = parseInt(safariMatch[1], 10) || 0;
    browserName = 'Safari';
    majorVersion = safariMajor;
  }

  let kernelLevel = 'ok';
  if (
    (chromeMajor > 0 && chromeMajor < 85) ||
    (firefoxMajor > 0 && firefoxMajor < 78) ||
    (safariMajor > 0 && safariMajor < 14)
  ) {
    kernelLevel = 'too-old';
  } else if (
    (chromeMajor >= 85 && chromeMajor < 100) ||
    (firefoxMajor >= 78 && firefoxMajor < 100)
  ) {
    kernelLevel = 'aging';
  }

  return {
    kernelLevel: kernelLevel,
    browserName: browserName,
    majorVersion: majorVersion,
    isMobile: isMobile,
    isAndroidApp: isAndroidApp
  };
}

function mwtEnvTipReadDismissed() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return {};
    const raw = localStorage.getItem(MWT_ENV_TIP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (err) {
    // localStorage 禁用或内容损坏时按未勾选处理
  }
  return {};
}

function mwtEnvTipWriteDismissed(data) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(MWT_ENV_TIP_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    // 隐私模式等写入失败时静默降级，不影响正常游玩
  }
}

function mwtEnvTipIsDismissed(store, signature, category) {
  if (!store || typeof store !== 'object') return false;
  if (Array.isArray(store)) {
    return store.indexOf(signature) !== -1;
  }
  if (store[category] === signature) return true;
  if (store[signature] === true) return true;
  for (const key in store) {
    if (Object.prototype.hasOwnProperty.call(store, key) && store[key] === signature) {
      return true;
    }
  }
  return false;
}

function mwtEnvTipPersistTips(tips) {
  if (!tips || tips.length === 0) return;
  const current = mwtEnvTipReadDismissed();
  if (Array.isArray(current)) {
    const nextList = current.slice();
    tips.forEach(function (tip) {
      if (nextList.indexOf(tip.signature) === -1) nextList.push(tip.signature);
    });
    mwtEnvTipWriteDismissed(nextList);
    return;
  }
  const nextMap = {};
  for (const k in current) {
    if (Object.prototype.hasOwnProperty.call(current, k)) nextMap[k] = current[k];
  }
  tips.forEach(function (tip) {
    nextMap[tip.category] = tip.signature;
  });
  mwtEnvTipWriteDismissed(nextMap);
}

function mwtEnvTipBuildTips(gpu, kernel) {
  const tips = [];
  const ua = mwtEnvTipGetUA();

  // A. CPU 软件渲染强提醒
  if (gpu.kind === 'software') {
    tips.push({
      id: 'software',
      type: 'software',
      category: 'software',
      kind: 'software',
      signature: 'software:' + gpu.renderer,
      title: '⚠️ 检测到正在使用 CPU 软件渲染（未调用显卡）',
      paragraphs: [
        '当前浏览器没有启用显卡加速，正在使用 CPU 软件渲染' + (gpu.renderer ? '（' + gpu.renderer + '）' : '') + '。主界面和战斗可能会严重卡顿（甚至掉到个位数帧数），建议按以下 2 步排查：',
        '① 在 Edge / Chrome 设置里打开「使用图形/硬件加速」（设置 → 系统和性能 → 使用图形加速功能 / 硬件加速模式），并彻底关闭后重启浏览器（包括退出后台驻留进程）。',
        '② 若电脑配有独立显卡（或无核显 KF 处理器），请检查显卡驱动并更新，在 Windows「设置 → 系统 → 屏幕 → 显示卡」把浏览器设为「高性能」。'
      ]
    });
  }

  // B. 电脑核显 / 集显温和提示
  if (!gpu.isMobile && gpu.kind === 'integrated') {
    tips.push({
      id: 'integrated',
      type: 'integrated',
      category: 'integrated',
      kind: 'integrated',
      signature: 'integrated:' + gpu.renderer,
      title: '💡 显卡小贴士：当前正在使用集成显卡（核显）',
      paragraphs: [
        '当前检测到的显卡型号：' + (gpu.renderer || '未知型号'),
        '如果你使用的是轻薄本、办公主机且游玩流畅，勾选下方『不再提示』直接游玩即可；如果你使用的是双显卡游戏本或装有独立显卡的台式机，建议在 Windows『设置 → 系统 → 屏幕 → 显示卡』将当前浏览器设为『高性能（独立显卡）』，高刷补帧会更流畅。'
      ]
    });
  }

  // C. 浏览器 / 系统内核偏旧提示
  if (kernel.kernelLevel === 'too-old' || kernel.kernelLevel === 'aging') {
    const versionText = kernel.browserName !== 'Unknown' && kernel.majorVersion > 0
      ? kernel.browserName + ' ' + kernel.majorVersion
      : '未知浏览器内核';
    const isAndroidKernel = kernel.isAndroidApp || /Android|HarmonyOS/i.test(ua);
    const adviceText = isAndroidKernel
      ? '请前往手机应用商店或系统更新中升级『Android System WebView』，升级完成后重启游戏即可生效。'
      : '建议更新或改用最新版 Microsoft Edge / Google Chrome / Firefox（火狐）浏览器。';

    tips.push({
      id: 'kernel',
      type: 'kernel',
      category: 'kernel',
      kind: 'kernel',
      level: kernel.kernelLevel,
      signature: 'kernel:' + kernel.browserName + '_' + kernel.majorVersion,
      title: kernel.kernelLevel === 'too-old'
        ? '⚠️ 浏览器内核版本过旧'
        : '💡 浏览器内核版本偏旧（已启用兼容运行）',
      paragraphs: [
        '当前检测到的内核与版本号：' + versionText + '。',
        adviceText
      ]
    });
  }

  return tips;
}

function mwtEnvTipEnsureStyle() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  if (document.getElementById(MWT_ENV_TIP_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = MWT_ENV_TIP_STYLE_ID;
  style.type = 'text/css';
  style.textContent = [
    '.mwt-env-tips-overlay {',
    '  position: fixed; top: 0; right: 0; bottom: 0; left: 0;',
    '  z-index: 99980;',
    '  display: flex; align-items: center; justify-content: center;',
    '  padding: 16px; box-sizing: border-box;',
    '  background: rgba(5, 11, 19, 0.72);',
    '  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;',
    '  color: #d6e3f0;',
    '}',
    '.mwt-env-tips-overlay *, .mwt-env-tips-overlay *::before, .mwt-env-tips-overlay *::after { box-sizing: border-box; }',
    '.mwt-env-tips-card {',
    '  width: 100%; max-width: 560px; max-height: 88vh; overflow-y: auto;',
    '  background: #0f1824; border: 1px solid #293a4d; border-radius: 12px;',
    '  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 157, 80, 0.08);',
    '  padding: 18px 22px 16px; position: relative;',
    '}',
    '.mwt-env-tips-header {',
    '  display: flex; align-items: center; justify-content: space-between; gap: 12px;',
    '  padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1px solid #293a4d;',
    '}',
    '.mwt-env-tips-heading { margin: 0; font-size: 15px; font-weight: 600; color: #ff9d50; letter-spacing: 0.5px; }',
    '.mwt-env-tips-close {',
    '  appearance: none; background: transparent; border: 1px solid #293a4d; color: #9fb3c8;',
    '  width: 28px; height: 28px; border-radius: 6px; font-size: 18px; line-height: 1; cursor: pointer; flex-shrink: 0;',
    '}',
    '.mwt-env-tips-close:hover { color: #ff9d50; border-color: #ff9d50; }',
    '.mwt-env-tips-section {',
    '  background: rgba(24, 38, 55, 0.6); border: 1px solid #233244; border-left: 3px solid #ff9d50;',
    '  border-radius: 8px; padding: 11px 13px; margin-bottom: 10px;',
    '}',
    '.mwt-env-tips-section[data-tip-id="integrated"], .mwt-env-tips-section[data-kernel-level="aging"] {',
    '  border-left-color: #5fa8ff;',
    '}',
    '.mwt-env-tips-section-title {',
    '  margin: 0 0 8px; font-size: 15px; line-height: 1.45; font-weight: 700; color: #ff9d50;',
    '}',
    '.mwt-env-tips-section[data-tip-id="integrated"] .mwt-env-tips-section-title,',
    '.mwt-env-tips-section[data-kernel-level="aging"] .mwt-env-tips-section-title { color: #ffd09c; }',
    '.mwt-env-tips-text { margin: 0 0 7px; font-size: 13px; line-height: 1.65; color: #c9d8e8; word-break: break-word; }',
    '.mwt-env-tips-text:last-child { margin-bottom: 0; }',
    '.mwt-env-tips-footer {',
    '  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;',
    '  margin-top: 14px; padding-top: 12px; border-top: 1px solid #293a4d;',
    '}',
    '.mwt-env-tips-label { display: inline-flex; align-items: center; font-size: 13px; color: #b7c8da; cursor: pointer; user-select: none; }',
    '.mwt-env-tips-label input[type="checkbox"] { margin: 0 6px 0 0; width: 15px; height: 15px; cursor: pointer; accent-color: #ff9d50; }',
    '.mwt-env-tips-btn {',
    '  appearance: none; background: #ff9d50; color: #14202e; border: 1px solid #ff9d50;',
    '  border-radius: 7px; padding: 8px 18px; font-size: 14px; font-weight: 700; line-height: 1.3; cursor: pointer;',
    '}',
    '.mwt-env-tips-btn:hover { background: #ffae6b; border-color: #ffae6b; }',
    '.mwt-env-tips-btn:focus-visible, .mwt-env-tips-close:focus-visible { outline: 2px solid #ff9d50; outline-offset: 2px; }',
    '@media (max-height: 540px) {',
    '  .mwt-env-tips-overlay { padding: 8px 12px; }',
    '  .mwt-env-tips-card { max-height: 88vh; padding: 12px 16px; }',
    '  .mwt-env-tips-header { padding-bottom: 7px; margin-bottom: 8px; }',
    '  .mwt-env-tips-section { padding: 8px 11px; margin-bottom: 8px; }',
    '  .mwt-env-tips-section-title { font-size: 14px; margin-bottom: 5px; }',
    '  .mwt-env-tips-text { font-size: 12px; line-height: 1.5; margin-bottom: 5px; }',
    '  .mwt-env-tips-footer { margin-top: 8px; padding-top: 8px; }',
    '}',
    '@media (max-width: 600px) {',
    '  .mwt-env-tips-overlay { padding: 10px; }',
    '  .mwt-env-tips-card { padding: 14px 14px 12px; }',
    '  .mwt-env-tips-btn { padding: 7px 13px; font-size: 13px; }',
    '}'
  ].join('\n');

  const parent = document.head || document.documentElement;
  if (parent) parent.appendChild(style);
}

function mwtEnvTipShowModal(tipsToShow, onClosedCallback) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }

  // 关闭已有弹窗，保证同屏只存在一个遮罩
  if (mwtEnvTipActiveClose) {
    mwtEnvTipActiveClose(false);
  }
  const staleOverlay = document.getElementById(MWT_ENV_TIP_OVERLAY_ID);
  if (staleOverlay && staleOverlay.parentNode) {
    staleOverlay.parentNode.removeChild(staleOverlay);
  }

  mwtEnvTipEnsureStyle();

  const overlay = document.createElement('div');
  overlay.id = MWT_ENV_TIP_OVERLAY_ID;
  overlay.className = 'mwt-env-tips-overlay';

  const card = document.createElement('div');
  card.className = 'mwt-env-tips-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', '运行环境提示');

  const header = document.createElement('div');
  header.className = 'mwt-env-tips-header';

  const heading = document.createElement('h2');
  heading.className = 'mwt-env-tips-heading';
  heading.textContent = '运行环境检测提示';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mwt-env-tips-close';
  closeBtn.setAttribute('aria-label', '关闭提示');
  closeBtn.textContent = '×';

  header.appendChild(heading);
  header.appendChild(closeBtn);
  card.appendChild(header);

  tipsToShow.forEach(function (tip) {
    const section = document.createElement('section');
    section.className = 'mwt-env-tips-section';
    section.setAttribute('data-tip-id', tip.id);
    section.setAttribute('data-signature', tip.signature);
    if (tip.level) section.setAttribute('data-kernel-level', tip.level);

    const title = document.createElement('h3');
    title.className = 'mwt-env-tips-section-title';
    title.textContent = tip.title;
    section.appendChild(title);

    tip.paragraphs.forEach(function (text) {
      const p = document.createElement('p');
      p.className = 'mwt-env-tips-text';
      p.textContent = text;
      section.appendChild(p);
    });

    card.appendChild(section);
  });

  const footer = document.createElement('div');
  footer.className = 'mwt-env-tips-footer';

  const label = document.createElement('label');
  label.className = 'mwt-env-tips-label';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = false;
  label.appendChild(checkbox);
  label.appendChild(document.createTextNode('不再提示以上内容'));

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'mwt-env-tips-btn';
  okBtn.textContent = '我知道了，继续游玩';

  footer.appendChild(label);
  footer.appendChild(okBtn);
  card.appendChild(footer);
  overlay.appendChild(card);

  let closed = false;
  let keydownHandler = null;

  function closeModal(persistChoice) {
    if (closed) return false;
    closed = true;

    if (keydownHandler && typeof document !== 'undefined') {
      document.removeEventListener('keydown', keydownHandler, false);
      keydownHandler = null;
    }

    if (persistChoice && checkbox.checked) {
      mwtEnvTipPersistTips(tipsToShow);
    }

    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }

    if (mwtEnvTipActiveClose === closeModal) {
      mwtEnvTipActiveClose = null;
    }
    if (typeof onClosedCallback === 'function') {
      onClosedCallback();
    }
    return true;
  }

  closeBtn.addEventListener('click', function () {
    closeModal(true);
  });
  okBtn.addEventListener('click', function () {
    closeModal(true);
  });
  overlay.addEventListener('click', function (ev) {
    if (ev && ev.target === overlay) {
      closeModal(true);
    }
  });

  keydownHandler = function (ev) {
    if (!ev) return;
    if (ev.key === 'Escape' || ev.key === 'Esc' || ev.keyCode === 27) {
      closeModal(true);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', keydownHandler, false);
  }

  const mountParent = document.body || document.documentElement;
  if (!mountParent) return null;
  mountParent.appendChild(overlay);

  mwtEnvTipActiveClose = closeModal;

  try {
    okBtn.focus({ preventScroll: true });
  } catch (err) {
    try {
      okBtn.focus();
    } catch (err2) {
      // 忽略焦点设置失败
    }
  }

  return closeModal;
}

/**
 * 挂载运行环境提示
 * @param {object} options 可选配置（maxPolls / pollInterval / immediate）
 * @returns {{ checkAndShow: Function, getLastResult: Function, resetDismissed: Function, close: Function }}
 */
function mountEnvTips(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const maxPolls = typeof opts.maxPolls === 'number' && opts.maxPolls >= 0 ? opts.maxPolls : 10;
  const pollInterval = typeof opts.pollInterval === 'number' && opts.pollInterval >= 0 ? opts.pollInterval : 250;

  let pollTimer = null;
  let pollCount = 0;
  let disposed = false;
  let lastResult = null;
  let localCloseModal = null;

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function handleClosed() {
    if (lastResult) {
      lastResult.shown = false;
      try {
        if (typeof globalThis !== 'undefined') {
          globalThis.__mwtEnvTipState = lastResult;
        }
      } catch (err) {
        // 忽略全局状态回写异常
      }
    }
    localCloseModal = null;
  }

  function closeCurrentModal(persistChoice) {
    if (localCloseModal) {
      const closer = localCloseModal;
      localCloseModal = null;
      return closer(Boolean(persistChoice));
    }
    if (mwtEnvTipActiveClose) {
      return mwtEnvTipActiveClose(Boolean(persistChoice));
    }
    return false;
  }

  function runCheck(forceFlag, isAuto) {
    if (disposed) return lastResult;
    if (!isAuto) clearPollTimer();

    const gpu = detectGpuInfo();
    const kernel = detectBrowserKernel();
    const allTips = mwtEnvTipBuildTips(gpu, kernel);

    const forced = Boolean(forceFlag) || Boolean(
      typeof globalThis !== 'undefined' && globalThis.__mwtForceEnvTip
    );
    const webdriver = Boolean(typeof navigator !== 'undefined' && navigator.webdriver === true);
    const webdriverSuppressed = webdriver && !forced && allTips.length > 0;

    const dismissedStore = mwtEnvTipReadDismissed();
    const visibleTips = forced
      ? allTips.slice()
      : allTips.filter(function (tip) {
        return !mwtEnvTipIsDismissed(dismissedStore, tip.signature, tip.category);
      });

    const dismissedAll = allTips.length > 0 && visibleTips.length === 0;
    let shown = false;

    if (webdriverSuppressed) {
      // 自动化测试环境：仅记录状态，不弹遮罩拦截点击
      closeCurrentModal(false);
    } else if (visibleTips.length > 0) {
      closeCurrentModal(false);
      localCloseModal = mwtEnvTipShowModal(visibleTips, handleClosed);
      shown = Boolean(localCloseModal);
    } else {
      closeCurrentModal(false);
    }

    const result = {
      gpu: gpu,
      kernel: kernel,
      tips: allTips,
      visibleTips: visibleTips,
      shown: shown,
      webdriver: webdriver,
      webdriverSuppressed: webdriverSuppressed,
      dismissedAll: dismissedAll,
      gpuKind: gpu.kind,
      renderer: gpu.renderer,
      kernelLevel: kernel.kernelLevel,
      updatedAt: Date.now()
    };

    lastResult = result;
    try {
      if (typeof globalThis !== 'undefined') {
        globalThis.__mwtEnvTipState = result;
      }
    } catch (err) {
      // 忽略全局状态写入异常
    }

    return result;
  }

  function hasDiagRenderer() {
    try {
      const diag = typeof globalThis !== 'undefined' ? globalThis.__mwtGfxDiag : null;
      if (diag && diag.renderer !== undefined && diag.renderer !== null) {
        return String(diag.renderer).trim() !== '';
      }
    } catch (err) {
      // 继续轮询
    }
    return false;
  }

  function pollTick() {
    pollTimer = null;
    if (disposed) return;
    pollCount += 1;
    if (hasDiagRenderer() || pollCount >= maxPolls) {
      runCheck(false, true);
      return;
    }
    pollTimer = setTimeout(pollTick, pollInterval);
  }

  const controller = {
    checkAndShow: function (force) {
      return runCheck(force === true, false);
    },
    getLastResult: function () {
      return lastResult;
    },
    resetDismissed: function () {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.removeItem(MWT_ENV_TIP_STORAGE_KEY);
        }
      } catch (err) {
        // 忽略清理异常
      }
      return true;
    },
    close: function () {
      clearPollTimer();
      return closeCurrentModal(false);
    }
  };

  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__mwtEnvTips = controller;
    }
  } catch (err) {
    // 忽略挂载引用失败
  }

  if (opts.immediate === true || maxPolls === 0) {
    runCheck(false, true);
  } else {
    pollTimer = setTimeout(pollTick, pollInterval);
  }

  return controller;
}
window.MwtSave = {
  MAX_SAVE_BYTES,
  sha256Hex,
  bytesToBase64,
  base64ToBytes,
  decodeSaveContainer,
  normalizeToV2Container,
  inspectSaveBytes,
  rawIndexToDisplaySlot,
  displaySlotToRawIndex,
  encodeSavePayload,
  mergeSaveSlots,
  encodeMinimalTestSaveV2,
  createSaveManager,
  mountSaveUI,
  createTabLock,
  createTabLockOverlay,
  mountModifierUI,
  installAudioContextTracker,
  mountStabilityGuard,
  resumeAllAudioContexts,
  setMasterAudioMuted,
  suspendAllAudioContexts,
  createBgmManager,
  mountFpsControl,
  mountTouchControls,
  createCrosshairControl,
  mountCrosshairControl,
  createHudLayoutControl,
  detectGpuInfo,
  detectBrowserKernel,
  mountEnvTips,
};
window.MwtModifier = {
  loadEditableSave,
  commitEditableSave,
  getSortedEditableSlots,
  mountModifierUI,
};
window.MwtCrosshair = {
  createCrosshairControl,
  mountCrosshairControl,
  controller: null,
};
window.MwtHudLayout = {
  createHudLayoutControl,
  controller: null,
};
})();
