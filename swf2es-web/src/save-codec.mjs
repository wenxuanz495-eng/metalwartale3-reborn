// M2 存档编解码与校验模块（零外部依赖，兼容 file:// 与 Node 24）
// 100% 对齐游戏 LocalSave.as 与原版 server/amf.go 的 deflate-raw + AMF3/AMF0 格式。

export const MAX_SAVE_BYTES = 16 * 1024 * 1024;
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

export function sha256Hex(input) {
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

export function bytesToBase64(input) {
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

export function base64ToBytes(b64) {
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

export function rawIndexToDisplaySlot(rawIndex) {
  const i = Number(rawIndex);
  if (!Number.isInteger(i) || i < 0 || i > 7) return 8;
  return RAW_INDEX_TO_DISPLAY_SLOT[i];
}

export function displaySlotToRawIndex(displaySlot) {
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

export async function decodeSaveContainer(rawInput) {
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

export async function inspectSaveBytes(rawInput) {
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

export async function encodeSavePayload(root) {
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

export function normalizeToV2Container(decoded) {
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
export async function mergeSaveSlots({ baseBytes = null, incomingBytes, selections = [] }) {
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

export async function encodeMinimalTestSaveV2(slotList = []) {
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
