#!/usr/bin/env node
// 补丁 swf2es dist/swf2es.js，使其可在单文件 HTML 的 blob: + file:// 环境离线运行。
// 仅依赖 Node 24 内置模块。

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');

function isDirectory(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function resolveDependencyDir(pkgName) {
  const roots = [];
  const envDir = process.env.MWT_WEB_TOOLS?.trim();
  if (envDir) {
    const resolved = path.resolve(envDir);
    if (isDirectory(resolved)) roots.push(resolved);
  }
  for (const nodeModulesDir of [path.join(webRoot, 'node_modules'), path.join(repoRoot, 'node_modules')]) {
    if (isDirectory(nodeModulesDir)) roots.push(nodeModulesDir);
  }
  for (let depth = 1; depth <= 4; depth++) {
    const baseDir = path.resolve(repoRoot, ...Array(depth).fill('..'));
    const webToolsDir = path.join(baseDir, 'web-tools');
    if (isDirectory(webToolsDir)) roots.push(webToolsDir);
  }

  const checked = [];
  for (const root of roots) {
    for (const candidate of [
      path.join(root, 'swf2es-packages', 'node_modules', pkgName),
      path.join(root, 'node_modules', pkgName),
      path.join(root, pkgName),
    ]) {
      checked.push(candidate);
      if (isDirectory(candidate)) return candidate;
    }
  }

  const inspected = checked.length > 0 ? checked.join('、') : '未发现可用的工具目录或 node_modules';
  throw new Error(
    `未找到 ${pkgName} 依赖（已检查：${inspected}）。` +
    '请设置环境变量 `MWT_WEB_TOOLS` 指向依赖目录，或在 `swf2es-web/` 下安装 `swf2es` 与 `playwright-core`。',
  );
}

const MWT_ORIGIN = 'https://mwt3.local/dist/';
const MWT_SWF2ES_URL = `${MWT_ORIGIN}swf2es.js`;

// 注入到 swf2es.js 顶部的 WASM 异步预热运行时。
// 旧内核安卓 WebView 禁止主线程同步 new WebAssembly.Module / new WebAssembly.Instance(>4KB)；
// 这里为 5 个内嵌静态 WASM 建立异步编译缓存与实例池，由页面在 player.load 前 await __mwtPrewarmWasm()。
// 仅主线程执行预热；Worker 线程由独立 worker.js 承担，不受 4KB 限制。
const MWT_WASM_PRELUDE = `(() => {
  const g = typeof globalThis !== "undefined" ? globalThis : self;
  let setup = null;
  const modCache = new Map();
  const compilePending = new Map();
  const keyOf = b64 => b64.length + ":" + b64.slice(0, 48);
  const decode = b64 => {
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  };
  const compileModule = b64 => {
    const key = keyOf(b64);
    const done = modCache.get(key);
    if (done) return Promise.resolve(done);
    let p = compilePending.get(key);
    if (!p) {
      p = WebAssembly.compile(decode(b64)).then(mod => {
        modCache.set(key, mod);
        compilePending.delete(key);
        return mod;
      }, err => {
        compilePending.delete(key);
        throw err;
      });
      compilePending.set(key, p);
    }
    return p;
  };
  g.__mwtGetWasmModule = b64 => {
    const mod = modCache.get(keyOf(b64));
    if (!mod) {
      throw new Error("swf2es: WASM module was not precompiled asynchronously; await __mwtPrewarmWasm() before loading the player");
    }
    return mod;
  };
  const keptPools = new Map();
  const keptRefill = new Map();
  const ensureKept = b64 => {
    const key = keyOf(b64);
    let pool = keptPools.get(key);
    if (!pool) {
      pool = [];
      keptPools.set(key, pool);
    }
    if (pool.length > 0) return Promise.resolve();
    let p = keptRefill.get(key);
    if (!p) {
      p = compileModule(b64)
        .then(mod => WebAssembly.instantiate(mod))
        .then(res => {
          const ins = res && res.instance ? res.instance : res;
          pool.push(ins.exports);
          keptRefill.delete(key);
        }, err => {
          keptRefill.delete(key);
          throw err;
        });
      keptRefill.set(key, p);
    }
    return p;
  };
  g.__mwtTakeKeptInstance = b64 => {
    const key = keyOf(b64);
    let pool = keptPools.get(key);
    if (!pool) {
      pool = [];
      keptPools.set(key, pool);
    }
    let exports = pool.shift();
    if (!exports) {
      const mod = modCache.get(key);
      if (!mod) {
        throw new Error("swf2es: kept WASM instance was not prewarmed; await __mwtPrewarmWasm() before loading the player");
      }
      exports = new WebAssembly.Instance(mod).exports;
    }
    ensureKept(b64).catch(() => {});
    return exports;
  };
  let renderB64 = null;
  let renderMod = null;
  let renderPending = 0;
  let renderSlots = [];
  const RENDER_TARGET = 10;
  const makeRenderSlot = mod => {
    const slot = { instance: null, exports: null, failure: null };
    const env = {
      failure: function() { return slot.failure ? slot.failure.apply(null, arguments) : void 0; },
      sine: Math.sin,
      cosine: Math.cos
    };
    return WebAssembly.instantiate(mod, { env }).then(res => {
      const ins = res && res.instance ? res.instance : res;
      slot.instance = ins;
      slot.exports = ins.exports;
      return slot;
    });
  };
  const ensureRender = async () => {
    if (!renderMod) renderMod = await compileModule(renderB64);
    const need = RENDER_TARGET - renderSlots.length - renderPending;
    const jobs = [];
    for (let i = 0; i < need; i++) {
      renderPending++;
      jobs.push(makeRenderSlot(renderMod).then(slot => {
        renderSlots.push(slot);
        renderPending--;
      }, err => {
        renderPending--;
        throw err;
      }));
    }
    await Promise.all(jobs);
  };
  g.__mwtTakeRenderSlot = arg => {
    let slot = renderSlots.pop() || null;
    if (!slot) {
      if (!renderMod) {
        throw new Error("swf2es: render WASM module was not prewarmed; await __mwtPrewarmWasm() before loading the player");
      }
      slot = { instance: null, exports: null, failure: null };
      const env = {
        failure: function() { return slot.failure ? slot.failure.apply(null, arguments) : void 0; },
        sine: Math.sin,
        cosine: Math.cos
      };
      slot.instance = new WebAssembly.Instance(renderMod, { env });
      slot.exports = slot.instance.exports;
    }
    slot.failure = arg;
    ensureRender().catch(() => {});
    return slot;
  };
  let mp3B64 = null;
  let mp3Mod = null;
  let mp3Pending = 0;
  let mp3Pool = [];
  const MP3_TARGET = 8;
  const ensureMp3 = async () => {
    if (!mp3Mod) mp3Mod = await compileModule(mp3B64);
    const need = MP3_TARGET - mp3Pool.length - mp3Pending;
    const jobs = [];
    for (let i = 0; i < need; i++) {
      mp3Pending++;
      jobs.push(WebAssembly.instantiate(mp3Mod).then(res => {
        const ins = res && res.instance ? res.instance : res;
        mp3Pool.push(ins.exports);
        mp3Pending--;
      }, err => {
        mp3Pending--;
        throw err;
      }));
    }
    await Promise.all(jobs);
  };
  g.__mwtTakeMp3Instance = () => {
    let exports = mp3Pool.pop();
    if (!exports) {
      if (!mp3Mod) {
        throw new Error("swf2es: MP3 WASM module was not prewarmed; await __mwtPrewarmWasm() before loading the player");
      }
      exports = new WebAssembly.Instance(mp3Mod).exports;
    }
    ensureMp3().catch(() => {});
    return exports;
  };
  g.__mwtDpr = () => {
    const raw = (typeof devicePixelRatio === "number" && devicePixelRatio > 0) ? devicePixelRatio : 1;
    const isMobile = typeof window !== "undefined" && Boolean(
      (g.MwtAndroid && typeof g.MwtAndroid.isAndroidApp === "function" && g.MwtAndroid.isAndroidApp()) ||
      (window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
    );
    return isMobile ? Math.min(raw, 2) : raw;
  };
  g.__mwtSetupWasm = (list, roles) => {
    if (!Array.isArray(list) || !Array.isArray(roles) || list.length !== roles.length) {
      throw new Error("swf2es: invalid WASM table registration");
    }
    setup = { list: list.slice(), roles: roles.slice() };
    renderB64 = null;
    mp3B64 = null;
    for (let i = 0; i < roles.length; i++) {
      if (roles[i] === "render") renderB64 = list[i];
      else if (roles[i] === "mp3") mp3B64 = list[i];
    }
    if (!renderB64) throw new Error("swf2es: missing render WASM in table");
    if (!mp3B64) throw new Error("swf2es: missing mp3 WASM in table");
  };
  g.__mwtPrewarmWasm = () => {
    if (g.__mwtPrewarmPromise) return g.__mwtPrewarmPromise;
    if (typeof window === "undefined") {
      g.__mwtPrewarmPromise = Promise.resolve({ skipped: true });
      return g.__mwtPrewarmPromise;
    }
    if (!setup) {
      g.__mwtPrewarmPromise = Promise.reject(new Error("swf2es: WASM table was not registered"));
      return g.__mwtPrewarmPromise;
    }
    const current = setup;
    g.__mwtPrewarmPromise = (async () => {
      const kept = current.list.filter((_, i) => current.roles[i] === "kept");
      await Promise.all([
        ...kept.map(b64 => ensureKept(b64)),
        ensureRender(),
        ensureMp3()
      ]);
      return { kept: kept.length, render: RENDER_TARGET, mp3: MP3_TARGET };
    })();
    return g.__mwtPrewarmPromise;
  };
})();`;

function countMatches(re, src) {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
  return (src.match(new RegExp(re.source, flags)) || []).length;
}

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
 * 对 swf2es.js 源码应用通用引擎修复（多文件版与单文件版共用）。
 * F: 修复 SWF 中 DefineShape 先于 DefineBits 定义（前向引用贴图）导致渲染纯红块的问题。
 * G: 修复 DefineEditText HTML 中 Flash CS 软换行标签 <sbr /> 被静默忽略导致长文本不换行的问题。
 * H: 修复 Flash 合成字体名（*_XXpt_st、微软雅黑 Bold 等）与中文字体回退链，避免误退到 Times New Roman。
 * I: 修复设备字体单行紧凑框（如 16~18px 战斗 HUD 数字/标签）底部轻微裁切问题。
 * J: 修复内嵌字库（embedFonts=true）缺字时静默丢弃字符或发糊的问题：先在同 SWF 其他内嵌矢量字库中查找对应矢量字形（确保「限时闯关 00:11:47」整句全矢量高清），仍缺字时再回退系统字体。
 * K: 修复后台/切屏返回后的时钟跳变追帧风暴，并在可见时重置时钟、重新布局与唤醒主循环。
 * L: 在播放器构造时挂载 WebGL 上下文丢失/恢复监听与宿主唤醒钩子，并随 unbind 清理。
 * M: 将 0.5 中点插值升级为按真实帧间经过时间 alpha ∈ [0,1] 的连续补帧（M5 60/120/144/auto/off 五档控制）。
 * @param {string} src
 * @returns {{ code: string, stats: object }}
 */
export function patchSwf2esRuntimeFixes(src) {
  if (typeof src !== 'string' || src.length === 0) {
    throw new Error('patchSwf2esRuntimeFixes: 源码必须是非空字符串');
  }

  // F: 在 readLibrary 完成 timelineOf 后，补齐所有 TagShape.bitmaps 中因前向引用留空的位图。
  const anchorF =
    /((\w+)\.store\.seal\(\);let\s+(\w+)=new\s+\w+\.\w+\(\w+\);for\(let\s+(\w+)\s+of\s+(\w+)\.values\(\)\)"font"===\4\.type&&\3\.add\(\4\.font\);)(return\{characters:\5,)/;

  // G: 在 TextModel.setHtml 中将 <sbr /> 与 <br /> 一同作为换行处理（修复 106 处对话/图鉴长文本不换行）。
  const anchorG =
    /(let\s+(\w+)="\/"===\w+\[1\],(\w+)=\w+\[2\]\.toLowerCase\(\);if\()("br"===\3)(\)\{\2\|\|\w+\(\);continue\})/;

  // H: 在 cssFont 内部优化 fontFamily 映射，剥离 *_XXpt_st、规范中文字体族并挂载 MWTFont 兜底。
  const anchorH =
    /\(function\((\w+)\)\{switch\(\1\)\{case"_sans":return\["Arial","Helvetica","sans-serif"\];case"_serif":return\["Times New Roman","Times","serif"\];case"_typewriter":return\["Courier New","Courier","monospace"\];default:let\s+(\w+);return\[\1,\(\2=\1\.toLowerCase\(\),(\w+)\.has\(\2\)\?"sans-serif":(\w+)\.has\(\2\)\?"monospace":"serif"\)\]\}\}\)/;

  // I: 在 TextObject.textClipBottom 中允许设备字体单行紧凑框最多安全溢出 2px，避免 HUD 数字底部被切。
  const anchorI =
    /textClipBottom\((\w+)\)\{let\s+(\w+)=this\.height-2;if\(!this\.embedFonts\|\|this\.height<4\|\|!this\.model\.text\)return\s+\2;let\s+(\w+)=this\.layout\.lines,(\w+)=\3\[Math\.min\(Math\.max\(0,\1\),\3\.length-1\)\],(\w+)=2\+\(\4\.ascent\+\4\.descent\)\/20;return\s+Math\.max\(\2,"advanced"===this\.antiAliasType\?Math\.min\(\5,this\.height\+3\):\5\)\}/;

  // J: 在 layoutText.measure 中，内嵌字库缺字时优先在同一 SWF 的其他内嵌矢量字库（FontSet.byName）里找矢量字形，仍缺字时再回退系统字体。
  const anchorJ =
    /(if\((\w+)\.embedFonts\)\{let\s+(\w+)=\2\.fonts\?\.find\((\w+)\.font,\4\.bold,\4\.italic\)\?\?null;)if\(!\3\?\.layout\)return\{font:\3,glyph:null,advance:0,pen:0,run:!1,kern:0,ascent:0,descent:0,shown:!1\};(let\s+(\w+)=(\w+)\(\3\.ascent,(\w+),\3\.em\),(\w+)=\7\(\3\.descent,\8,\3\.em\),(\w+)=(\(0,\w+\.\w+\))\(\3,(\w+)\);)if\(!\10\)return\{font:\3,glyph:null,advance:0,pen:0,run:!1,kern:0,ascent:\6,descent:\9,shown:!1\};(let\s+[\s\S]{0,260}?return\{font:\3,glyph:\10,advance:\w+,pen:\w+,run:!1,kern:\w+,ascent:\6,descent:\9,shown:!0\}\})/;

  // K: 修复后台/切屏返回后的时钟跳变追帧风暴，并在可见时重置时钟、重新布局与唤醒主循环。
  const anchorK =
    /shown=\(\)=>\{"visible"===document\.visibilityState&&\(this\.dirty=!0\)\};tick=(?<tickArg>\w+)=>\{this\.frame=requestAnimationFrame\(this\.tick\);let\s+(?<tickFast>\w+)=null!==this\.frameTime&&\k<tickArg>-this\.frameTime<(?<frameThreshold>\w+);this\.frameTime=\k<tickArg>,this\.step\(\k<tickArg>,!0\),\k<tickFast>&&\(this\.framed=performance\.now\(\)\)\};idle=\(\)=>\{let\s+(?<idleNow>\w+)=performance\.now\(\),(?<idleDue>\w+)=\k<idleNow>-this\.framed>=\k<frameThreshold>;this\.pump=setTimeout\(this\.idle,\k<idleDue>\?1e3\/\(this\.player\.frameRate\|\|24\):\k<frameThreshold>\),\k<idleDue>&&this\.step\(\k<idleNow>,!1\)\};step\((?<stepNow>\w+),(?<stepFlag>\w+)\)\{let\s+(?<stepTime>\w+)=null===this\.last\?\k<stepNow>:Math\.max\(\k<stepNow>,this\.last\),(?<stepDelta>\w+)=null===this\.last\?0:\k<stepTime>-this\.last;this\.last=\k<stepTime>,/;

  // L: 在播放器构造时挂载 WebGL 上下文丢失/恢复监听与宿主唤醒钩子，并随 unbind 清理。
  const anchorL =
    /document\.addEventListener\("visibilitychange",this\.shown\),this\.unbind\.push\(\(\)=>document\.removeEventListener\("visibilitychange",this\.shown\)\),this\.resize=new ResizeObserver\(\(\)=>this\.layout\(\)\),this\.resize\.observe\((?<canvasVar>\w+)\),this\.layout\(\)/;

  // M1: step() 连续补帧调度：读取 globalThis.__mwtFpsConfig，按目标帧率节流补帧，支持 60/120/144/auto/off。
  const anchorM1 =
    /let (?<smoothFlag>\w+)=!0===(?<fpsCfg>\w+)\.interpolate&&(?<showFlag>\w+)&&this\.player\.frameRate>0&&this\.player\.frameRate<=30&&!this\.stage3D\?\.active&&"visible"===document\.visibilityState;\k<smoothFlag>!==!!this\.smoothing&&\(this\.smoothing=\k<smoothFlag>\?\{finishAt:1\/0\}:null,this\.dirty=!0\);let (?<drewFlag>\w+)=!1;this\.stats\.extraFrame=!1;let (?<smoothVar>\w+)=this\.smoothing;if\(\k<showFlag>&&\(this\.player\.changes!==this\.drawn\|\|this\.dirty\|\|\k<smoothVar>&&\w+\+\.5>=\k<smoothVar>\.finishAt\)\)\{try\{\k<smoothVar>\?this\.drawMotion\(\k<smoothVar>,(?<callNow>\w+),(?<callDelta>\w+),(?<callPlayed>\w+)\):this\.draw\(\)\}catch\((?<errVar>\w+)\)\{this\.report\(\k<errVar>\)\}\k<drewFlag>=!0\}/;

  // M2: drawMotion() 连续插值：用真实 frameElapsed / frameMs 计算 alpha，并传递 { alpha, tick } 给渲染 scene 插值器。
  const anchorM2 =
    /drawMotion\((?<mSelf>\w+),(?<mNow>\w+),(?<mDelta>\w+),(?<mPlayed>\w+)\)\{let (?<mPending>\w+)=1\/0!==\k<mSelf>\.finishAt,(?<mHalf>\w+)=500\/this\.player\.frameRate,(?<mMid>\w+)=!this\.dirty&&!\k<mPending>&&1===\k<mPlayed>&&\k<mDelta>>0&&\k<mDelta><=\k<mHalf>\+\.5&&this\.busy<\k<mHalf>&&this\.player\.frameElapsed<\k<mHalf>-\.5;\k<mSelf>\.finishAt=1\/0,this\.draw\(\k<mMid>\?"midpoint":"sample"\)&&\(\k<mSelf>\.finishAt=\k<mNow>\+\k<mHalf>-this\.player\.frameElapsed\),this\.stats\.extraFrame=\k<mPending>&&0===\k<mPlayed>\}/;

  // O: 修复设备字体栅格化在 Force Dark / 深色反色下白字被反成深灰的问题：读回像素后强制将字形遮罩 RGB 刷为纯白 255。
  // rasterize(A,t,e){let{width:g,height:i,x:I,y:r,letterSpacing:C,rtl:B}=e,Q=s(A,C,B,g,i);return Q?(Q.fillStyle="#ffffff",...):null}
  const anchorO =
    /rasterize\((\w+),(\w+),(\w+)\)\{let\s*\{width:(\w+),height:(\w+),x:(\w+),y:(\w+),letterSpacing:(\w+),rtl:(\w+)\}=\3,(\w+)=(\w+)\(\1,\8,\9,\4,\5\);return\s+\10\?\(\10\.fillStyle="#ffffff",\10\.textBaseline="alphabetic",\10\.fillText\(\2,\6,\7\),\10\.getImageData\(0,0,\4,\5\)\.data\):null\}/;

  // P: 手机端渲染倍率封顶 2.0（降低老机型 WebGL 显存占用与 4096 贴图越界风险，同时保持 step/layout 判定一致避免每帧重复 layout）。
  const anchorP1 = /devicePixelRatio!==this\.dpr&&this\.layout\(\)/;
  const anchorP2 = /this\.dpr=devicePixelRatio\|\|1/;

  // W1: 校验 KeptInstance 结构（base64 由顶部常量表统一预热，此处保留原构造函数）。
  const anchorW1 =
    /binary;compiled=null;instance=null;constructor\((\w+)\)\{this\.binary=\1\}/;

  // W2: KeptInstance.call 中同步 new WebAssembly.Module 改为读取异步预编译缓存。
  const anchorW2 =
    /this\.compiled\?\?=new WebAssembly\.Module\(\(0,[^)]*\)\(this\.binary\)\)/;

  // W3: renderModule 中同步 new WebAssembly.Module 改为读取异步预编译缓存。
  const anchorW3 =
    /function (\w+)\(\)\{([^{}]*?)\?\?=new WebAssembly\.Module\(\(0,[^)]*\)\(([^)]*)\)\)([^{}]*?)\}/;

  // W4: Qy(MP3 解码器)构造函数中同步 new WebAssembly.Instance(Qp) 改为从预热池取用。
  const anchorW4 =
    /this\.wasm=new WebAssembly\.Instance\((\w+)\)\.exports/;

  // W5: KeptInstance.call 中同步 new WebAssembly.Instance(this.compiled) 改为从预热池取用。
  const anchorW5 =
    /this\.instance\|\|\(this\.instance=new WebAssembly\.Instance\(this\.compiled\)\.exports,/;

  // W6: renderModule.Qg 中同步 new WebAssembly.Instance(r(), {env:{failure,sine,cosine}}) 改为从 slot 池取用。
  const anchorW6 =
    /function\((\w+)\)\{let (\w+)=new WebAssembly\.Instance\(\w+\(\),\{env:\{failure:\1,sine:Math\.sin,cosine:Math\.cos\}\}\)\.exports;/;

  // N: 构建期扫描全部 >4096 字符的静态 WASM base64，并精确分类：
  //    render = 最大的 334.1KB(→445KB base64) 渲染 WASM；
  //    mp3    = 约 29.1KB(→38.8KB base64) 的 MP3 解码器 WASM；
  //    kept   = 其余 3 个 KeptInstance 静态 WASM（约 13.8KB / 153.9KB / 127.5KB）。
  // 校验 5 个字面量均能匹配且内容指纹（长度+前48字符）互不重复。
  const wasmLiteralRe = /["'](AGFzbQ[A-Za-z0-9+/=]{1000,})["']/g;
  const wasmLiteralMatches = Array.from(src.matchAll(wasmLiteralRe)).filter(match => match[1].length > 4096);
  const wasmEntries = wasmLiteralMatches.map(match => {
    const b64 = match[1];
    const bytes = Buffer.from(b64, 'base64').length;
    return {
      index: match.index,
      full: match[0],
      b64,
      bytes,
      key: `${b64.length}:${b64.slice(0, 48)}`,
    };
  });
  const wasmKeySet = new Set(wasmEntries.map(entry => entry.key));
  let renderEntry = null;
  let mp3Entry = null;
  const keptEntries = [];
  if (wasmEntries.length === 5 && wasmKeySet.size === wasmEntries.length) {
    for (const entry of wasmEntries) {
      if (entry.bytes > 200000) {
        if (!renderEntry) renderEntry = entry;
      } else if (entry.bytes >= 20000 && entry.bytes <= 60000) {
        if (!mp3Entry) mp3Entry = entry;
      } else {
        keptEntries.push(entry);
      }
    }
  }
  const wasmClassificationOk =
    wasmEntries.length === 5 &&
    wasmKeySet.size === wasmEntries.length &&
    keptEntries.length === 3 &&
    Boolean(renderEntry) &&
    Boolean(mp3Entry);

  const missing = [];
  if (!anchorF.test(src)) missing.push('F(readLibrary 前向位图补齐)');
  if (!anchorG.test(src)) missing.push('G(setHtml <sbr /> 软换行)');
  if (!anchorH.test(src)) missing.push('H(cssFont 中文字体映射与兜底)');
  if (!anchorI.test(src)) missing.push('I(textClipBottom 设备字体防裁切)');
  if (!anchorJ.test(src)) missing.push('J(measure 内嵌字库缺字回退系统字体)');
  if (!anchorK.test(src)) missing.push('K(时钟跳变钳制与后台返回唤醒)');
  if (!anchorL.test(src)) missing.push('L(WebGL 上下文丢失恢复与宿主唤醒钩子)');
  if (!anchorM1.test(src)) missing.push('M1(step 连续补帧调度)');
  if (!anchorM2.test(src)) missing.push('M2(drawMotion 连续插值)');
  if (!anchorO.test(src)) missing.push('O(rasterize 设备字体字形纯白化)');
  if (!anchorP1.test(src)) missing.push('P1(step 渲染倍率变更检测)');
  if (!anchorP2.test(src)) missing.push('P2(layout 手机端渲染倍率封顶)');
  if (!anchorW1.test(src)) missing.push('W1(KeptInstance 构造函数)');
  if (!anchorW2.test(src)) missing.push('W2(KeptInstance 同步 new WebAssembly.Module 替换)');
  if (!anchorW3.test(src)) missing.push('W3(renderModule 同步 new WebAssembly.Module 替换)');
  if (!anchorW4.test(src)) missing.push('W4(Qy MP3 同步 new WebAssembly.Instance 替换)');
  if (!anchorW5.test(src)) missing.push('W5(KeptInstance 同步 new WebAssembly.Instance 替换)');
  if (!anchorW6.test(src)) missing.push('W6(renderModule.Qg 同步 new WebAssembly.Instance 替换)');
  if (wasmEntries.length !== 5) {
    missing.push(`N(静态 WASM base64 数量异常：预期 5，实际 ${wasmEntries.length})`);
  } else if (!wasmClassificationOk) {
    missing.push(
      `N(静态 WASM 分类异常：kept=${keptEntries.length} render=${renderEntry ? renderEntry.bytes : 0}B mp3=${mp3Entry ? mp3Entry.bytes : 0}B 唯一指纹=${wasmKeySet.size}/${wasmEntries.length})`,
    );
  }
  if (missing.length) {
    throw new Error(`swf2es.js 运行时修复锚点未命中：${missing.join('、')}；请检查 swf2es 版本是否变化`);
  }

  const wasmKeptCtorCount = countMatches(anchorW1, src);
  const wasmKeptCallCount = countMatches(anchorW2, src);
  const wasmRenderCount = countMatches(anchorW3, src);
  const wasmMp3Count = countMatches(anchorW4, src);
  const wasmKeptInstanceCount = countMatches(anchorW5, src);
  const wasmRenderInstanceCount = countMatches(anchorW6, src);
  if (
    wasmKeptCtorCount !== 1 ||
    wasmKeptCallCount !== 1 ||
    wasmRenderCount !== 1 ||
    wasmMp3Count !== 1 ||
    wasmKeptInstanceCount !== 1 ||
    wasmRenderInstanceCount !== 1
  ) {
    throw new Error(
      `swf2es.js WASM 预热锚点命中数量异常：KeptInstance 构造=${wasmKeptCtorCount}，Module 调用=${wasmKeptCallCount}，renderModule=${wasmRenderCount}，Qy.Instance=${wasmMp3Count}，Kept.Instance=${wasmKeptInstanceCount}，renderModule.Qg=${wasmRenderInstanceCount}`,
    );
  }

  // N: 将 5 个字面量提取为顶部常量表，原位置替换为 (__mwtWasmB64[i])，避免重复拷贝 base64 且保持任意上下文语法合法。
  let code = src;
  for (let i = wasmEntries.length - 1; i >= 0; i--) {
    const entry = wasmEntries[i];
    code = code.slice(0, entry.index) + `(__mwtWasmB64[${i}])` + code.slice(entry.index + entry.full.length);
  }
  const wasmRoles = wasmEntries.map(entry =>
    entry === renderEntry ? 'render' : entry === mp3Entry ? 'mp3' : 'kept',
  );
  const wasmTableCode =
    `const __mwtWasmB64=${JSON.stringify(wasmEntries.map(entry => entry.b64))};` +
    `globalThis.__mwtSetupWasm(__mwtWasmB64,${JSON.stringify(wasmRoles)});\n`;

  code = code.replace(
    anchorF,
    (_, prefix, _intoVar, _fontsVar, itemVar, charsVar, returnPrefix) =>
      `${prefix}for(let ${itemVar} of ${charsVar}.values())if("shape"===${itemVar}.type&&${itemVar}.bitmaps)for(let [__id,__bmp] of ${itemVar}.bitmaps)if(!__bmp){let __c=${charsVar}.get(__id);__c?.type==="bitmap"&&${itemVar}.bitmaps.set(__id,__c);}${returnPrefix}`,
  );

  code = code.replace(
    anchorG,
    (_, prefix, _closeVar, nameVar, _cond, suffix) =>
      `${prefix}("br"===${nameVar}||"sbr"===${nameVar})${suffix}`,
  );

  code = code.replace(
    anchorH,
    (_, argVar, _tmpVar, sansSet, monoSet) =>
      `(function(${argVar}){let __f=String(${argVar}||"").replace(/_\\d+pt_st$/i,"").replace(/\\s+(?:Bold|Regular)$/i,"").trim();switch(__f){case"_sans":return["Arial","Microsoft YaHei","MWTFont","sans-serif"];case"_serif":return["Times New Roman","SimSun","MWTFont","serif"];case"_typewriter":return["Courier New","SimSun","MWTFont","monospace"];case"SimSun":case"宋体":case"NSimSun":case"新宋体":case"MS PMincho":return["SimSun","宋体","NSimSun","MWTFont","serif"];case"Microsoft YaHei":case"微软雅黑":case"SimHei":case"黑体":case"MS PGothic":case"ＭＳ Ｐゴシック":case"FZDaHei-B02":return[__f,"Microsoft YaHei","SimHei","MWTFont","sans-serif"];default:{let __l=__f.toLowerCase();return[__f,"SimSun","MWTFont",${sansSet}.has(__l)?"sans-serif":${monoSet}.has(__l)?"monospace":"serif"]}}})`,
  );

  code = code.replace(
    anchorI,
    (_, argVar, bottomVar, linesVar, lineVar, lineBottomVar) =>
      `textClipBottom(${argVar}){let ${bottomVar}=this.height-2;if(this.height<4||!this.model.text)return ${bottomVar};let ${linesVar}=this.layout.lines,${lineVar}=${linesVar}[Math.min(Math.max(0,${argVar}),${linesVar}.length-1)],${lineBottomVar}=2+(${lineVar}.ascent+${lineVar}.descent)/20;if(!this.embedFonts)return Math.max(${bottomVar},Math.min(${lineBottomVar},this.height+2));return Math.max(${bottomVar},"advanced"===this.antiAliasType?Math.min(${lineBottomVar},this.height+3):${lineBottomVar})}`,
  );

  code = code.replace(
    anchorJ,
    (
      _,
      head,
      fieldVar,
      fontVar,
      fmtVar,
      _glyphDecl,
      ascentVar,
      twipsFn,
      sizeVar,
      descentVar,
      glyphVar,
      glyphOfExpr,
      codeVar,
      foundReturn,
    ) =>
      `${head}let ${glyphVar}=${fontVar}?.layout?${glyphOfExpr}(${fontVar},${codeVar}):null;if(!${glyphVar}&&${fieldVar}.fonts?.byName){let __bestF=null,__bestG=null,__bestN=-1;for(let __pass=0;__pass<2&&!__bestG;__pass++)for(let __arr of ${fieldVar}.fonts.byName.values())for(let __cf of __arr){if(!__cf?.layout||__cf===${fontVar})continue;if(__pass===0&&(__cf.bold!==${fmtVar}.bold||__cf.italic!==${fmtVar}.italic))continue;let __n=__cf.glyphs?.length||0;if(__n<=__bestN)continue;let __cg=${glyphOfExpr}(__cf,${codeVar});if(__cg){__bestF=__cf;__bestG=__cg;__bestN=__n}}if(__bestG){${fontVar}=__bestF;${glyphVar}=__bestG}}if(${fontVar}?.layout&&${glyphVar}){let ${ascentVar}=${twipsFn}(${fontVar}.ascent,${sizeVar},${fontVar}.em),${descentVar}=${twipsFn}(${fontVar}.descent,${sizeVar},${fontVar}.em);${foundReturn.slice(0, -1)}}if(${sizeVar}<=0||${codeVar}<32&&9!==${codeVar})return{font:${fontVar},glyph:null,advance:0,pen:0,run:!1,kern:0,ascent:0,descent:0,shown:!1}}`,
  );

  code = code.replace(anchorK, (_, ...args) => {
    const g = args[args.length - 1];
    return `shown=()=>{"visible"===document.visibilityState&&(this.dirty=!0,this.last=null,this.frameTime=null,this.layout(),!this.destroyed&&!this.frame&&this.run())};tick=${g.tickArg}=>{if(this.destroyed)return;this.frame=requestAnimationFrame(this.tick);let ${g.tickFast}=null!==this.frameTime&&${g.tickArg}-this.frameTime<${g.frameThreshold};this.frameTime=${g.tickArg},this.step(${g.tickArg},!0),${g.tickFast}&&(this.framed=performance.now())};idle=()=>{let ${g.idleNow}=performance.now(),${g.idleDue}=${g.idleNow}-this.framed>=${g.frameThreshold};this.pump=setTimeout(this.idle,${g.idleDue}?1e3/(this.player.frameRate||24):${g.frameThreshold}),${g.idleDue}&&this.step(${g.idleNow},!1)};step(${g.stepNow},${g.stepFlag}){if("visible"!==document.visibilityState&&globalThis.__mwtBackgroundRun===!1){this.last=null;return;}let ${g.stepTime}=null===this.last?${g.stepNow}:Math.max(${g.stepNow},this.last),${g.stepDelta}=null===this.last?0:Math.min(100,${g.stepTime}-this.last);this.last=${g.stepTime},`;
  });

  code = code.replace(anchorL, (_, ...args) => {
    const g = args[args.length - 1];
    return `document.addEventListener("visibilitychange",this.shown),this.unbind.push(()=>document.removeEventListener("visibilitychange",this.shown)),this.resize=new ResizeObserver(()=>this.layout()),this.resize.observe(${g.canvasVar});const __mwtCanvas=this.view?.canvas,__mwtOnWebglLost=ev=>{ev.preventDefault?.();this.dirty=!0;this.last=null;globalThis.__mwtOnWebglLost?.();},__mwtOnWebglRestored=()=>{this.dirty=!0;this.last=null;this.layout();!this.destroyed&&!this.frame&&this.run();globalThis.__mwtOnWebglRestored?.();};__mwtCanvas?.addEventListener("webglcontextlost",__mwtOnWebglLost);__mwtCanvas?.addEventListener("webglcontextrestored",__mwtOnWebglRestored);const __mwtWake=()=>{if(this.destroyed)return!1;this.dirty=!0;this.last=null;this.frameTime=null;this.layout();if(!this.frame)this.run();return!0;};globalThis.__mwtWakeHost=__mwtWake;this.unbind.push(()=>{__mwtCanvas?.removeEventListener("webglcontextlost",__mwtOnWebglLost);__mwtCanvas?.removeEventListener("webglcontextrestored",__mwtOnWebglRestored);if(globalThis.__mwtWakeHost===__mwtWake)globalThis.__mwtWakeHost=null;});this.layout()`;
  });

  code = code.replace(anchorM1, (_, ...args) => {
    const g = args[args.length - 1];
    return `const __mwtFpsCfg=globalThis.__mwtFpsConfig;let ${g.smoothFlag}=Boolean(__mwtFpsCfg?__mwtFpsCfg.enabled:!0===${g.fpsCfg}.interpolate)&&${g.showFlag}&&this.player.frameRate>0&&this.player.frameRate<=30&&!this.stage3D?.active&&"visible"===document.visibilityState;${g.smoothFlag}!==!!this.smoothing&&(this.smoothing=${g.smoothFlag}?{finishAt:1/0,nextDrawAt:0,rafMs:0,pendingTick:!1,moved:!1}:null,this.dirty=!0);let ${g.drewFlag}=!1;this.stats.extraFrame=!1;let ${g.smoothVar}=this.smoothing,__mwtShouldDraw=!1;if(${g.showFlag}){if(${g.smoothVar}){if(${g.callPlayed}>0)${g.smoothVar}.pendingTick=!0;if(${g.callDelta}>1&&${g.callDelta}<40)${g.smoothVar}.rafMs=${g.smoothVar}.rafMs?${g.smoothVar}.rafMs*.85+${g.callDelta}*.15:${g.callDelta};const __mwtCap=__mwtFpsCfg?("auto"===__mwtFpsCfg.mode?Math.max(30,Number(__mwtFpsCfg.maxAutoFps)||144):Math.max(30,Number(__mwtFpsCfg.targetFps)||60)):60,__mwtStep=1e3/__mwtCap,__mwtRaf=Math.max(3.5,Math.min(20,${g.smoothVar}.rafMs||16.67)),__mwtTol=Math.min(__mwtRaf*.48,__mwtStep*.45);if(0===${g.smoothVar}.nextDrawAt||${g.callNow}-${g.smoothVar}.nextDrawAt>__mwtStep*2)${g.smoothVar}.nextDrawAt=${g.callNow};const __mwtNeed=${g.smoothVar}.pendingTick||this.player.changes!==this.drawn||${g.smoothVar}.moved;if(this.dirty){__mwtShouldDraw=!0;${g.smoothVar}.nextDrawAt=${g.callNow}+__mwtStep}else if(__mwtNeed&&${g.callNow}+__mwtTol>=${g.smoothVar}.nextDrawAt){__mwtShouldDraw=!0;for(;${g.smoothVar}.nextDrawAt<=${g.callNow}+__mwtTol;)${g.smoothVar}.nextDrawAt+=__mwtStep}}else __mwtShouldDraw=this.player.changes!==this.drawn||this.dirty}if(__mwtShouldDraw){try{${g.smoothVar}?this.drawMotion(${g.smoothVar},${g.callNow},${g.callDelta},${g.callPlayed}):this.draw()}catch(${g.errVar}){this.report(${g.errVar})}${g.drewFlag}=!0}`;
  });

  code = code.replace(anchorM2, (_, ...args) => {
    const g = args[args.length - 1];
    return `drawMotion(${g.mSelf},${g.mNow},${g.mDelta},${g.mPlayed}){const __fr=this.player.frameRate||30,__frameMs=1e3/__fr,__alpha=Math.max(0,Math.min(1,(this.player.frameElapsed||0)/__frameMs)),__tick=Boolean(${g.mSelf}.pendingTick||${g.mPlayed}>0);${g.mSelf}.pendingTick=!1;const __moved=this.draw({alpha:__alpha,tick:__tick});${g.mSelf}.moved=Boolean(__moved);${g.mSelf}.finishAt=1/0;this.stats.extraFrame=!__tick}`;
  });

  code = code.replace(anchorO, (_, argVar, textVar, optsVar, wVar, hVar, xVar, yVar, spaceVar, rtlVar, canvasVar, makeCanvasFn) =>
    // 先按原逻辑画白字并读回 RGBA，再把所有不透明字形像素的 RGB 强制刷为纯白 255，彻底免疫系统 Force Dark 反色。
    `rasterize(${argVar},${textVar},${optsVar}){let{width:${wVar},height:${hVar},x:${xVar},y:${yVar},letterSpacing:${spaceVar},rtl:${rtlVar}}=${optsVar},${canvasVar}=${makeCanvasFn}(${argVar},${spaceVar},${rtlVar},${wVar},${hVar});if(!${canvasVar})return null;${canvasVar}.fillStyle="#ffffff",${canvasVar}.textBaseline="alphabetic",${canvasVar}.fillText(${textVar},${xVar},${yVar});let __d=${canvasVar}.getImageData(0,0,${wVar},${hVar}).data;for(let __k=0;__k<__d.length;__k+=4)if(__d[__k+3]){__d[__k]=255;__d[__k+1]=255;__d[__k+2]=255;}return __d}`,
  );

  code = code.replace(anchorP1, 'globalThis.__mwtDpr()!==this.dpr&&this.layout()');
  code = code.replace(anchorP2, 'this.dpr=globalThis.__mwtDpr()');

  code = code.replace(anchorW1, (_, argVar) =>
    `binary;compiled=null;instance=null;constructor(${argVar}){this.binary=${argVar}}`,
  );

  code = code.replace(anchorW2, () =>
    'this.compiled??=globalThis.__mwtGetWasmModule(this.binary)',
  );

  code = code.replace(anchorW3, (_, fnVar, prefix, binExpr, suffix) =>
    `function ${fnVar}(){${prefix}??=globalThis.__mwtGetWasmModule(${binExpr})${suffix}}`,
  );

  code = code.replace(anchorW4, () =>
    'this.wasm=globalThis.__mwtTakeMp3Instance()',
  );

  code = code.replace(anchorW5, () =>
    'this.instance||(this.instance=globalThis.__mwtTakeKeptInstance(this.binary),',
  );

  code = code.replace(anchorW6, (_, argVar, tVar) =>
    // Qg 弹出预热 slot、绑定本次 failure 后直接复用其 exports；原 return 段保留在替换串之后。
    `function(${argVar}){let ${tVar}=globalThis.__mwtTakeRenderSlot(${argVar}).instance.exports;`,
  );

  // S1~S3 + S8~S9: 月球诡异爆炸声根治补丁（真实 Stage 判定、离屏时间轴 StartSound 拦截、首次激活首帧音效延迟补偿、异步过期解码保护）。
  const anchorS1Host =
    /function (?<igFn>\w+)\((?<rtVar>\w+)\)\{let (?<tVar>\w+)=(?<mapVar>\w+)\.get\(\k<rtVar>\);return \k<tVar>\|\|\(\k<tVar>=\{get audio\(\)\{return \k<rtVar>\.audio\},get now\(\)\{return \k<rtVar>\.timers\.now\},get frames\(\)\{return \k<rtVar>\.frames\},get frameRate\(\)\{return \k<rtVar>\.frameRate\},soundClip:(?<scArg>\w+)=>\k<rtVar>\.symbols\.soundClip\(\k<scArg>\),ownMix:(?<omArg>\w+)=>\k<omArg>\.object\?\.\$soundMix,get mixer\(\)\{return (?<idFn>\w+)\(\k<rtVar>\)\},scriptSounds\(\)\{(?<ssBody>[\s\S]{0,260}?)\}\}/;
  const anchorS2Frame =
    /function (?<itFn>\w+)\((?<hostVar>\w+)\)\{return\{frame\((?<clipVar>\w+),(?<frameVar>\w+)\)\{if\(!\k<hostVar>\.audio\)return;let (?<tlVar>\w+)=\k<clipVar>\.timeline,(?<stVar>\w+)=\k<clipVar>\.stream;for\(let (?<itemVar>\w+) of\(\k<stVar>\?\.stream&&\(\k<frameVar>>=\k<stVar>\.stream\.endFrame\?(?<ivFn>\w+)\(\k<hostVar>,\k<stVar>\):\k<stVar>\.stream\.elapsedMs\+=1e3\/\k<hostVar>\.frameRate\),\k<tlVar>\.sounds\.get\(\k<frameVar>\)\?\?\[\]\)\)\{let (?<sndVar>\w+)=(?<lookupFn>function[\s\S]{0,420}?)\}\(\k<clipVar>\.library,\k<itemVar>\);\k<sndVar>&&(?<ikFn>\w+)\(\k<hostVar>,\k<clipVar>,\k<sndVar>,\k<itemVar>\.info\)\}/;
  const anchorS3Goto =
    /else for\(let\{display:(?<dVar>\w+),character:(?<cVar>\w+)\}of (?<fVar>\w+)\)\(0,(?<yuExpr>\w+\.\w+)\)\(\k<dVar>,\k<cVar>,this\.library\);(?<eVar>\w+)!==(?<iVar>\w+)&&this\.frameSounds\(\k<eVar>\)\}/;
  const anchorS3Play =
    /get isPlaying\(\)\{return this\.\$display\.playing\}play\(\)\{this\.\$display\.playing=!0\}stop\(\)\{this\.\$display\.playing=!1\}/;
  const anchorS3Advance =
    /advance\(\)\{if\(this\.fresh\)\{this\.fresh=!1;return\}/;
  const anchorS9Async =
    /(?<promVar>\w+)\.then\((?<sndObj>\w+)=>\{(?<recVar>\w+)\.decoding=!1;let (?<elVar>\w+)=Math\.max\(0,(?<hostVar>\w+)\.now-\k<recVar>\.started\);\k<recVar>\.stopped\|\|(?<clipArg>\w+)&&!\(\k<elVar><\k<recVar>\.duration\)\|\|\(\k<recVar>\.playing=\k<sndObj>\.play\((?<inVar>\w+),(?<loopVar>\w+),(?<iyFn>\w+)\(\k<hostVar>,(?<ownVar>\w+)\),\k<clipArg>\?\{\.\.\.(?<optVar>\w+),atMs:\k<elVar>\}:\k<optVar>\)\)\},/;

  const missingAudio = [];
  if (!anchorS1Host.test(code)) missingAudio.push('S1(iG 音频宿主暴露 isOnStage)');
  if (!anchorS2Frame.test(code)) missingAudio.push('S2(iT.frame 离屏时间轴音效拦截)');
  if (!anchorS3Goto.test(code)) missingAudio.push('S3a(gotoFrame 首帧音效延迟补偿)');
  if (!anchorS3Play.test(code)) missingAudio.push('S3b(MovieClip.play 首帧音效延迟补偿)');
  if (!anchorS3Advance.test(code)) missingAudio.push('S3c(advance 独立自播特效首帧补偿)');
  if (!anchorS9Async.test(code)) missingAudio.push('S9(ix 异步解码过期保护)');
  if (missingAudio.length) {
    throw new Error(`swf2es.js 音频修复锚点未命中：${missingAudio.join('、')}`);
  }

  code = code.replace(anchorS1Host, (_, ...args) => {
    const g = args[args.length - 1];
    const rt = g.rtVar;
    const t = g.tVar;
    return `function ${g.igFn}(${rt}){let ${t}=${g.mapVar}.get(${rt});return ${t}||(${t}={get audio(){return ${rt}.audio},get now(){return ${rt}.timers.now},get frames(){return ${rt}.frames},get frameRate(){return ${rt}.frameRate},soundClip:${g.scArg}=>${rt}.symbols.soundClip(${g.scArg}),ownMix:${g.omArg}=>${g.omArg}.object?.$soundMix,get mixer(){return ${g.idFn}(${rt})},isOnStage(__d){let __st=${rt}.stage;if(!__st)return!1;for(let __n=__d;__n;__n=__n.parent)if(__n===__st)return!0;return!1},scriptSounds(){${g.ssBody}}}`;
  });

  code = code.replace(anchorS2Frame, (_, ...args) => {
    const g = args[args.length - 1];
    const host = g.hostVar;
    const clip = g.clipVar;
    const frm = g.frameVar;
    const tl = g.tlVar;
    const st = g.stVar;
    const item = g.itemVar;
    const snd = g.sndVar;
    // 注意：循环内部原代码 `let e = function(...)` 会遮蔽外层帧号参数 `e`，必须提前缓存 `__mwtFrm`！
    return `function ${g.itFn}(${host}){return{isOnStage(__d){return ${host}.isOnStage?${host}.isOnStage(__d):!0},frame(${clip},${frm}){if(!${host}.audio)return;const __mwtFrm=${frm};let ${tl}=${clip}.timeline,${st}=${clip}.stream;const __onStage=${host}.isOnStage?${host}.isOnStage(${clip}):!0,__pf=globalThis.__mwtPendingF1??(globalThis.__mwtPendingF1=new WeakSet),__ad=globalThis.__mwtAudioDiag??(globalThis.__mwtAudioDiag={suppressedOffstage:0,deferredFlushed:0,staleAsyncDropped:0,onStagePlayed:0});for(let ${item} of(${st}?.stream&&(__mwtFrm>=${st}.stream.endFrame?${g.ivFn}(${host},${st}):${st}.stream.elapsedMs+=1e3/${host}.frameRate),${tl}.sounds.get(__mwtFrm)??[])){let ${snd}=${g.lookupFn}}(${clip}.library,${item});if(!${snd})continue;if(!__onStage){if(1===__mwtFrm&&${item}.info&&!${item}.info.stop)__pf.add(${clip});__ad.suppressedOffstage++;continue}if(1===__mwtFrm)__pf.delete(${clip});__ad.onStagePlayed++;${g.ikFn}(${host},${clip},${snd},${item}.info)}`;
  });

  code = code.replace(anchorS3Goto, (_, ...args) => {
    const g = args[args.length - 1];
    const e = g.eVar;
    const i = g.iVar;
    return `else for(let{display:${g.dVar},character:${g.cVar}}of ${g.fVar})(0,${g.yuExpr})(${g.dVar},${g.cVar},this.library);if(${e}!==${i}){if(1===${e})globalThis.__mwtPendingF1?.delete(this);this.frameSounds(${e})}else if(1===${e}&&this.playing&&this.library?.sounds?.isOnStage?.(this)){const __pf=globalThis.__mwtPendingF1,__ad=globalThis.__mwtAudioDiag;if(__pf&&__pf.has(this)){__pf.delete(this);if(__ad)__ad.deferredFlushed++;this.frameSounds(1)}if(__pf&&this.children&&this.children.length){const __stk=this.children.slice();while(__stk.length){const __ch=__stk.pop();if(!__ch)continue;if(1===__ch.currentFrame&&__pf.has(__ch)){__pf.delete(__ch);if(__ad)__ad.deferredFlushed++;__ch.frameSounds?.(1)}if(__ch.children&&__ch.children.length)for(let __ci=0;__ci<__ch.children.length;__ci++)__stk.push(__ch.children[__ci])}}}}`;
  });

  code = code.replace(anchorS3Play, () =>
    `get isPlaying(){return this.$display.playing}play(){let __d=this.$display;__d.playing=!0;if(1===__d.currentFrame&&__d.library?.sounds?.isOnStage?.(__d)){const __pf=globalThis.__mwtPendingF1;if(__pf&&__pf.has(__d)){__pf.delete(__d);if(globalThis.__mwtAudioDiag)globalThis.__mwtAudioDiag.deferredFlushed++;__d.frameSounds(1)}}}stop(){this.$display.playing=!1}`,
  );

  code = code.replace(anchorS3Advance, () =>
    `advance(){if(1===this.currentFrame&&this.playing&&this.library?.sounds?.isOnStage?.(this)){const __pf=globalThis.__mwtPendingF1;if(__pf&&__pf.has(this)){__pf.delete(this);if(globalThis.__mwtAudioDiag)globalThis.__mwtAudioDiag.deferredFlushed++;this.frameSounds(1)}}if(this.fresh){this.fresh=!1;return}`,
  );

  code = code.replace(anchorS9Async, (_, ...args) => {
    const g = args[args.length - 1];
    const rec = g.recVar;
    const el = g.elVar;
    const host = g.hostVar;
    const own = g.ownVar;
    const clip = g.clipArg;
    const opt = g.optVar;
    return `${g.promVar}.then(${g.sndObj}=>{${rec}.decoding=!1;let ${el}=Math.max(0,${host}.now-${rec}.started);if(${rec}.stopped||${clip}&&!(${el}<${rec}.duration))return;if(!${clip}&&${el}>250&&${host}.isOnStage&&!${host}.isOnStage(${own})){if(globalThis.__mwtAudioDiag)globalThis.__mwtAudioDiag.staleAsyncDropped++;return}${rec}.playing=${g.sndObj}.play(${g.inVar},${g.loopVar},${g.iyFn}(${host},${own}),${clip}?{...${opt},atMs:${el}}:${opt})},`;
  });

  if (code.includes('new WebAssembly.Module')) {
    throw new Error('swf2es.js 仍残留同步 new WebAssembly.Module 调用');
  }
  // Ag(A) 是 codegen 同步兜底函数（主流程走 worker.js 或异步 As(A)），允许保留这 1 处；其余必须全部异步化。
  const leftoverInstances = code
    .replace(/function\s+\w+\(\w+\)\{let\s+\w+=\w+\(\);return\s+\w+\(new WebAssembly\.Instance\(\w+,\w+\.imports\),/g, '')
    .match(/new WebAssembly\.Instance/g);
  if (leftoverInstances && leftoverInstances.length > 0) {
    throw new Error(`swf2es.js 仍残留 ${leftoverInstances.length} 处未异步化的主线程同步 new WebAssembly.Instance 调用`);
  }

  // Q: 改写 swf2es.js 中唯一一处 ES2022 class static{} 块（需 Chrome 94+），等价替换为 ES2015 计算属性 getter，
  // 彻底解决老版本安卓系统 WebView（Chrome 85~93）启动报错 SyntaxError: Unexpected token '{'。
  const anchorQ =
    /static\{Object\.defineProperty\((?<clsVar>\w+)\.prototype,Symbol\.for\("swf2es\.frameHook"\),\{get\(\)\{return!!this\.(?<privVar>#\w+)\?\.playback\?\.onFrame\}\}\)\}/;
  if (!anchorQ.test(code)) {
    throw new Error('swf2es.js 兼容补丁锚点 Q（class static{} 块）未命中');
  }
  code = code.replace(anchorQ, (_, ...args) => {
    const g = args[args.length - 1];
    return `get [Symbol.for("swf2es.frameHook")](){return!!this.${g.privVar}?.playback?.onFrame}`;
  });
  if (/\bstatic\s*\{/.test(code)) {
    throw new Error('swf2es.js 补丁后仍残留 ES2022 static{} 代码块');
  }

  code = `${MWT_ES_COMPAT_PRELUDE}${MWT_WASM_PRELUDE}\n${wasmTableCode}${code}`;

  return {
    code,
    stats: {
      anchorF: true,
      anchorG: true,
      anchorH: true,
      anchorI: true,
      anchorJ: true,
      anchorK: true,
      anchorL: true,
      anchorM: true,
      anchorO: true,
      anchorP: true,
      anchorQ: true,
      anchorW: true,
      anchorN: true,
      anchorS1Host: true,
      anchorS2Frame: true,
      anchorS3Goto: true,
      anchorS3Play: true,
      anchorS9Async: true,
      wasmPrecompile: {
        keptInstances: keptEntries.length,
        renderModules: renderEntry ? 1 : 0,
        mp3Decoders: mp3Entry ? 1 : 0,
        embeddedWasms: wasmEntries.length,
        renderBytes: renderEntry ? renderEntry.bytes : 0,
        mp3Bytes: mp3Entry ? mp3Entry.bytes : 0,
        keptBytes: keptEntries.map(entry => entry.bytes),
        poolSizes: { render: 10, mp3: 8, kept: keptEntries.length },
      },
      bytesBefore: Buffer.byteLength(src, 'utf8'),
      bytesAfter: Buffer.byteLength(code, 'utf8'),
    },
  };
}

/**
 * 对渲染 chunk（含 Positions 场景矩阵插值器）应用 M5 连续插值升级与背景黑墙兼容护盾：
 * R1: renderPositions 将 { alpha, tick } 对象透传给 positions.begin；
 * R2: class io 连续插值器（280px 位移阈值、镜像翻转拦截、极坐标连续插值）；
 * R3~R11: 新建纹理完整性参数、RGBA8 上传检错+重建重试+透明兜底、drop 清尺寸缓存、
 *         兼容模式强制重绑纹理槽位、Multi-Draw/Provoking-Vertex 开关、着色器 highp int。
 * 按内容特征识别，不写死 chunk 文件名；若内容特征命中但锚点未命中则抛错。
 * @param {string} src
 * @returns {{ matched: boolean, code: string, stats: object|null }}
 */
// 音频宿主与时间轴音效修复（S1~S3 + S9）及老内核安卓 WebView 兼容补丁（Q：消除 ES2022 static{} 块 + 补齐 Object.hasOwn / .at / replaceAll）。
export const MWT_ES_COMPAT_PRELUDE =
  '/* mwt-es-compat */\n' +
  '(function(){' +
  'if(!Object.hasOwn){Object.hasOwn=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};}' +
  'var ps=[Array.prototype,String.prototype,' +
  'typeof Int8Array==="function"&&Int8Array.prototype,' +
  'typeof Uint8Array==="function"&&Uint8Array.prototype,' +
  'typeof Uint8ClampedArray==="function"&&Uint8ClampedArray.prototype,' +
  'typeof Int16Array==="function"&&Int16Array.prototype,' +
  'typeof Uint16Array==="function"&&Uint16Array.prototype,' +
  'typeof Int32Array==="function"&&Int32Array.prototype,' +
  'typeof Uint32Array==="function"&&Uint32Array.prototype,' +
  'typeof Float32Array==="function"&&Float32Array.prototype,' +
  'typeof Float64Array==="function"&&Float64Array.prototype];' +
  'for(var i=0;i<ps.length;i++){var p=ps[i];if(p&&!p.at){Object.defineProperty(p,"at",{value:function(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;return(n<0||n>=this.length)?void 0:this[n];},writable:true,configurable:true});}}' +
  'if(!String.prototype.replaceAll){Object.defineProperty(String.prototype,"replaceAll",{value:function(s,r){if(s instanceof RegExp){if(!s.global)throw new TypeError("replaceAll requires global RegExp");return this.replace(s,r);}if(typeof r==="function")return this.replace(new RegExp(String(s).replace(/[.*+?^${}()|[\\]\\\\]/g,"\\\\$&"),"g"),r);return this.split(String(s)).join(String(r));},writable:true,configurable:true});}' +
  '})();\n';

export function patchSwf2esWorkerCompat(src) {
  if (typeof src !== 'string' || src.length === 0) {
    throw new Error('patchSwf2esWorkerCompat: 源码必须是非空字符串');
  }
  if (src.startsWith('/* mwt-es-compat */')) return src;
  return `${MWT_ES_COMPAT_PRELUDE}${src}`;
}

export function patchSwf2esRenderChunk(src) {
  if (typeof src !== 'string' || src.length === 0) {
    throw new Error('patchSwf2esRenderChunk: 源码必须是非空字符串');
  }

  const hasRenderPositions = src.includes('renderPositions(');
  const hasPositionsClass =
    /class\s+\w+\{allowed;samples=new WeakMap;ancestors=\[\];frame=0;halfway=!1;moved=!1;masks=0;constructor\(\w+\)\{this\.allowed=\w+\}begin\(/.test(src) &&
    src.includes('changedBeyondMatrixAt');

  if (!hasRenderPositions || !hasPositionsClass) {
    return { matched: false, code: src, stats: null };
  }

  // R1: renderPositions 将对象参数（{alpha,tick}）透传给 positions.begin，兼容旧 midpoint 布尔语义。
  const anchorR1 =
    /renderPositions\((?<rRoot>\w+),(?<rPos>\w+)\)\{\k<rPos>\?\(this\.positions\|\|\(this\.spans\.drop\(\),this\.positions=new (?<rClass>\w+)\((?<rAllowed>\w+)\)\),this\.positions\.begin\("midpoint"===\k<rPos>\)\):this\.positions=null,/;

  // R2: 捕获整个 class io 的字段/构造/begin/sample 段（保留其后的 maskPlace 原逻辑）。
  const anchorR2 =
    /class\s+(?<ioClass>\w+)\{allowed;samples=new WeakMap;ancestors=\[\];frame=0;halfway=!1;moved=!1;masks=0;constructor\((?<ioArg>\w+)\)\{this\.allowed=\k<ioArg>\}begin\((?<ioBegin>\w+)\)\{[\s\S]*?(?=maskPlace\()/;

  // R3~R11: 背景黑墙多层防线（RGBA8纹理完整性参数、上传前超限拦截、上下文丢失/OOM区分、重建重试、大背景透明兜底、drop清缓存、兼容缓存同步重绑、Multi-Draw/Provoking-Vertex开关、着色器highp int）。
  const anchorR3Upload =
    /this\.sizes\[2\*(?<idVar>\w+)\]=(?<hVar>\w+)\.width,this\.sizes\[2\*\k<idVar>\+1\]=\k<hVar>\.height,(?<glVar>\w+)\.texImage2D\(\k<glVar>\.TEXTURE_2D,0,\k<glVar>\.RGBA8,\k<hVar>\.width,\k<hVar>\.height,0,\k<glVar>\.RGBA,\k<glVar>\.UNSIGNED_BYTE,\k<hVar>\.pixels\),\k<hVar>\.pixels=null,\k<hVar>\.rowsFrom=void 0,\k<hVar>\.rowsTo=void 0/;
  const anchorR7Drop =
    /drop\((?<dropId>\w+)\)\{(?<dropBody>let \w+=this\.gl,[^}]*)this\.textures\[\k<dropId>\]=null\}/;
  const anchorR7Bind1 =
    /for\(let (?<iVar>\w+)=0;\k<iVar><8;\k<iVar>\+\+\)this\.runUnits&1<<\k<iVar>&&\((?<stVar>\w+)\.bindTexture\(8\+\k<iVar>,this\.gpu\.textures\[this\.unitIds\[\k<iVar>\]\]\),\k<stVar>\.bindSampler\(8\+\k<iVar>,this\.gpu\.sampler\(this\.unitSampling\[\k<iVar>\]\)\)\);/g;
  const anchorR7Bind2 =
    /for\(let (?<iVar>\w+)=0;\k<iVar><8;\k<iVar>\+\+\)if\((?<uVar>\w+)&1<<\k<iVar>\)\{let (?<tVar>\w+)=this\.prepared\?this\.runs\[(?<gVar>\w+)\+2\*\k<iVar>\]:this\.unitIds\[\k<iVar>\],(?<sVar>\w+)=this\.prepared\?this\.runs\[\k<gVar>\+2\*\k<iVar>\+1\]:this\.unitSampling\[\k<iVar>\];(?<stVar>\w+)\.bindTexture\(8\+\k<iVar>,this\.gpu\.textures\[\k<tVar>\]\),\k<stVar>\.bindSampler\(8\+\k<iVar>,this\.gpu\.sampler\(\k<sVar>\)\)\}/;
  const anchorR8Multi =
    /this\.multi=(?<glVar>\w+)\.getExtension\("WEBGL_multi_draw"\);/;
  const anchorR8MultiFallback =
    /this\.multi=null,(?<tVar>\w+)=\(0,(?<aVar>\w+)\.R7\)/;
  const anchorR11Provoking =
    /let (?<pvVar>\w+)=(?<glVar>\w+)\.getExtension\("WEBGL_provoking_vertex"\);\k<pvVar>\?\.provokingVertexWEBGL\(\k<pvVar>\.FIRST_VERTEX_CONVENTION_WEBGL\)/;
  const anchorR9ShaderX =
    /#version 300 es\nprecision highp float;\nin vec4 vColor;\nin vec2 vTexel;/;
  const anchorR9ShaderK =
    /#version 300 es\nprecision highp float;\nin vec3 vUVT;/;

  const missing = [];
  if (!anchorR1.test(src)) missing.push('R1(renderPositions begin 入参透传)');
  if (!anchorR2.test(src)) missing.push('R2(class io 连续插值器)');
  if (!anchorR3Upload.test(src)) missing.push('R3/R4/R5(RGBA8上传检错、超限拦截与透明兜底)');
  if (!anchorR7Drop.test(src)) missing.push('R7c(drop 释放同步清尺寸缓存)');
  if ((src.match(anchorR7Bind1) || []).length < 1) missing.push('R7b1(兼容同步重绑槽位1)');
  if (!anchorR7Bind2.test(src)) missing.push('R7b2(兼容同步重绑槽位2)');
  if (!anchorR8Multi.test(src)) missing.push('R8(WEBGL_multi_draw 兼容开关)');
  if (!anchorR8MultiFallback.test(src)) missing.push('R8f(WEBGL_multi_draw 编译回退状态同步)');
  if (!anchorR11Provoking.test(src)) missing.push('R11(WEBGL_provoking_vertex 兼容开关与诊断采集)');
  if (!anchorR9ShaderX.test(src)) missing.push('R9x(主填充片元着色器 highp int)');
  if (!anchorR9ShaderK.test(src)) missing.push('R9k(网格片元着色器 highp int)');
  if (missing.length) {
    throw new Error(`渲染 chunk 锚点未命中：${missing.join('、')}；请检查 swf2es 版本或 chunk 内容是否变化`);
  }

  const r2Match = anchorR2.exec(src);
  const r2Original = r2Match[0];

  const matrixMatch = /\[([A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*)\]/.exec(r2Original);
  if (!matrixMatch) {
    throw new Error('渲染 chunk 锚点 R2 未找到矩阵常量属性表达式（如 eJ.G2）');
  }
  const matrixProp = matrixMatch[1];

  const linearMatch = /(\(0,\w+\.\w+\))\(\w+,\w+\)/.exec(r2Original);
  const sameLinearCallee = linearMatch ? linearMatch[1] : null;

  const orthMatch = /function (\w+)\(\w+\)\{return Math\.abs\(\w+\.a\*\w+\.c\+\w+\.b\*\w+\.d\)<=1e-4\*Math\.abs\(\w+\.a\*\w+\.d-\w+\.b\*\w+\.c\)\}/.exec(src);
  if (!orthMatch) {
    throw new Error('渲染 chunk 锚点 R2 未找到正交校验辅助函数（orthogonal）');
  }
  const orthFn = orthMatch[1];

  const sameLinearExpr = sameLinearCallee
    ? `${sameLinearCallee}(__prev,__l)`
    : '(__prev.a===__l.a&&__prev.b===__l.b&&__prev.c===__l.c&&__prev.d===__l.d)';

  const newClass = `class ${r2Match.groups.ioClass}{
allowed;samples=new WeakMap;ancestors=[];frame=0;halfway=!1;moved=!1;masks=0;logicEpoch=0;alpha=1;tick=!1;
constructor(${r2Match.groups.ioArg}){this.allowed=${r2Match.groups.ioArg}}
begin(${r2Match.groups.ioBegin}){
  if(${r2Match.groups.ioBegin}&&"object"==typeof ${r2Match.groups.ioBegin}){
    this.tick=Boolean(${r2Match.groups.ioBegin}.tick);
    if(this.tick)this.logicEpoch++;
    this.alpha=Math.max(0,Math.min(1,Number(${r2Match.groups.ioBegin}.alpha)||0));
    this.halfway=this.alpha<.999;
  }else{
    this.tick=!0;
    this.logicEpoch++;
    this.alpha=${r2Match.groups.ioBegin} ? .5 : 1;
    this.halfway=Boolean(${r2Match.groups.ioBegin});
  }
  this.frame++;
  this.moved=!1;
  this.masks=0;
}
sample(e,t,s,i,r){
  let __n=e.parent?.serial;
  if(void 0===__n)return null;
  let __l=e[${matrixProp}],__a=e.changedBeyondMatrixAt,__o=this.samples.get(e);
  if(!__o){
    this.samples.set(e,{parent:__n,stamp:__a,epoch:this.logicEpoch,prev:__l,curr:__l,canInterp:!1,sameLinear:!0,frame:this.frame,moving:!1,a:1,b:0,c:0,d:1,tx:0,ty:0});
    return null;
  }
  if(__o.frame===this.frame)return __o.moving?__o:null;
  __o.frame=this.frame;
  __o.moving=!1;
  if(__o.epoch!==this.logicEpoch){
    let __contig=__o.epoch===this.logicEpoch-1&&__o.parent===__n&&__o.stamp===__a,__prev=__o.curr;
    __o.prev=__prev;
    __o.curr=__l;
    __o.parent=__n;
    __o.stamp=__a;
    __o.epoch=this.logicEpoch;
    __o.canInterp=!1;
    __o.sameLinear=!0;
    if(__contig&&__prev!==__l&&this.allowed(e)){
      let __dx=__l.tx-__prev.tx,__dy=__l.ty-__prev.ty,__same=${sameLinearExpr};
      if(!(__same&&0===__dx&&0===__dy)){
        let __sx=t*__dx+i*__dy,__sy=s*__dx+r*__dy;
        if(__sx*__sx+__sy*__sy<=78400){
          let __detP=__prev.a*__prev.d-__prev.b*__prev.c,__detC=__l.a*__l.d-__l.b*__l.c;
          if(__detP*__detC>0){
            if(__same){
              __o.canInterp=!0;
              __o.sameLinear=!0;
            }else if(${orthFn}(__prev)&&${orthFn}(__l)){
              let __ok=!0;
              for(let __col=0;__col<2&&__ok;__col++){
                let __x0=0===__col?__prev.a:__prev.c,__y0=0===__col?__prev.b:__prev.d,__x1=0===__col?__l.a:__l.c,__y1=0===__col?__l.b:__l.d,__m0=Math.hypot(__x0,__y0),__m1=Math.hypot(__x1,__y1);
                if(!(__m0>0&&__m1>0)){__ok=!1;break}
                let __ratio=__m1/__m0,__cos=(__x0*__x1+__y0*__y1)/(__m0*__m1);
                if(__ratio<2/3||__ratio>1.5||__cos<Math.sqrt(3)/2)__ok=!1;
              }
              if(__ok){__o.canInterp=!0;__o.sameLinear=!1}
            }
          }
        }
      }
    }
  }
  if(!__o.canInterp||__o.parent!==__n||__o.stamp!==__a)return null;
  this.moved=!0;
  if(this.alpha>=.999)return null;
  let __al=this.alpha,__p=__o.prev,__c=__o.curr;
  __o.tx=__p.tx+(__c.tx-__p.tx)*__al;
  __o.ty=__p.ty+(__c.ty-__p.ty)*__al;
  if(__o.sameLinear){
    __o.a=__c.a;
    __o.b=__c.b;
    __o.c=__c.c;
    __o.d=__c.d;
  }else{
    for(let __col=0;__col<2;__col++){
      let __x0=0===__col?__p.a:__p.c,__y0=0===__col?__p.b:__p.d,__x1=0===__col?__c.a:__c.c,__y1=0===__col?__c.b:__c.d,__m0=Math.hypot(__x0,__y0),__m1=Math.hypot(__x1,__y1),__mm=__m0+(__m1-__m0)*__al,__a0=Math.atan2(__y0,__x0),__a1=Math.atan2(__y1,__x1),__da=__a1-__a0;
      if(__da>Math.PI)__da-=2*Math.PI;
      else if(__da<-Math.PI)__da+=2*Math.PI;
      let __ang=__a0+__da*__al,__xx=Math.cos(__ang)*__mm,__yy=Math.sin(__ang)*__mm;
      if(0===__col){__o.a=__xx;__o.b=__yy}
      else{__o.c=__xx;__o.d=__yy}
    }
  }
  __o.moving=!0;
  return __o;
}
`;

  let code = src;

  code = code.replace(anchorR1, (_, ...args) => {
    const g = args[args.length - 1];
    return `renderPositions(${g.rRoot},${g.rPos}){${g.rPos}?(this.positions||(this.spans.drop(),this.positions=new ${g.rClass}(${g.rAllowed})),this.positions.begin("object"==typeof ${g.rPos}?${g.rPos}:"midpoint"===${g.rPos})):this.positions=null,`;
  });

  code = code.replace(anchorR2, () => newClass);

  // R3 + R4 + R5: 仅针对 RGBA8 普通位图全量分配分支（不碰 RGBA32F 浮点纹理、不碰每帧 texSubImage2D 局部更新）：
  // 1) 上下文丢失直接中止，避免误判 NO_ERROR；2) 显式写入 RGBA8 完整 mipmap/filter 参数；
  // 3) 上传前拦截超过 MAX_TEXTURE_SIZE 的纹理（计 O，跳过无效重试）；
  // 4) 排空并记录旧错误，区分 OOM(0x0505)/CONTEXT_LOST(0x9242)/普通错误；
  // 5) 重试仍失败时上传 1x1 透明兜底并温和预警（不踢出关卡、不阻断操作）。
  code = code.replace(anchorR3Upload, (_, ...args) => {
    const g = args[args.length - 1];
    const gl = g.glVar;
    const id = g.idVar;
    const h = g.hVar;
    return `{const __dg=globalThis.__mwtGfxDiag,__setParams=()=>{${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_MIN_FILTER,${gl}.LINEAR);${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_MAG_FILTER,${gl}.LINEAR);${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_WRAP_S,${gl}.CLAMP_TO_EDGE);${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_WRAP_T,${gl}.CLAMP_TO_EDGE);${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_BASE_LEVEL,0);${gl}.texParameteri(${gl}.TEXTURE_2D,${gl}.TEXTURE_MAX_LEVEL,0);},__logErr=(__c,__op)=>{if(!__dg)return;__dg.uploadErrors=(__dg.uploadErrors||0)+1;__dg.lastErrorCode=__c;__dg.lastFailedSize=${h}.width+"x"+${h}.height;if(Array.isArray(__dg.recentErrors)){__dg.recentErrors.push(__op+":"+${h}.width+"x"+${h}.height+":0x"+(__c>>>0).toString(16).toUpperCase());if(__dg.recentErrors.length>5)__dg.recentErrors.shift();}},__fallback1x1=()=>{try{${gl}.texImage2D(${gl}.TEXTURE_2D,0,${gl}.RGBA8,1,1,0,${gl}.RGBA,${gl}.UNSIGNED_BYTE,new Uint8Array(4));}catch{}if(!${gl}.isContextLost()&&${gl}.getError()===0){if(__dg){__dg.fallbackTransparent=(__dg.fallbackTransparent||0)+1;try{globalThis.__mwtOnTextureWarning?.(__dg);}catch{}}}};if(${gl}.isContextLost()){this.sizes[2*${id}]=-1;this.sizes[2*${id}+1]=-1;if(__dg)__dg.contextLostCount=(__dg.contextLostCount||0)+1;}else{__setParams();const __maxT=(__dg&&__dg.simulateMaxTextureSize>0)?__dg.simulateMaxTextureSize:((__dg&&__dg.maxTextureSize>0)?__dg.maxTextureSize:(${gl}.getParameter(${gl}.MAX_TEXTURE_SIZE)||4096)),__maxDim=Math.max(${h}.width,${h}.height),__oversize=${h}.width>__maxT||${h}.height>__maxT,__isBgCandidate=__oversize||__maxDim>=800,__sim=Boolean(__dg&&__dg.simulateFailMinWidth>0&&__maxDim>=__dg.simulateFailMinWidth),__chk=__sim||this.sizes[2*${id}]<0||__maxDim>=512;if(__oversize){this.sizes[2*${id}]=-1;this.sizes[2*${id}+1]=-1;if(__dg)__dg.oversizeCount=(__dg.oversizeCount||0)+1;__logErr(0x0501,"oversize");if(__isBgCandidate)__fallback1x1();}else{if(__chk){for(let __k=0;__k<4;__k++){const __st=${gl}.getError();if(__st===0)break;if(__dg){__dg.staleGlErrors=(__dg.staleGlErrors||0)+1;__dg.lastStaleGlError=__st;__dg.lastStaleGlSize=${h}.width+"x"+${h}.height;}}}let __err=0;if(__sim){__err=0x0501;}else{try{${gl}.texImage2D(${gl}.TEXTURE_2D,0,${gl}.RGBA8,${h}.width,${h}.height,0,${gl}.RGBA,${gl}.UNSIGNED_BYTE,${h}.pixels);}catch{__err=0x0505;}if(__chk&&__err===0)__err=${gl}.getError();}if(__err===0&&!${gl}.isContextLost()){this.sizes[2*${id}]=${h}.width;this.sizes[2*${id}+1]=${h}.height;}else if(${gl}.isContextLost()||__err===0x9242){this.sizes[2*${id}]=-1;this.sizes[2*${id}+1]=-1;if(__dg)__dg.contextLostCount=(__dg.contextLostCount||0)+1;}else{this.sizes[2*${id}]=-1;this.sizes[2*${id}+1]=-1;__logErr(__err,"upload");if(__err===0x0505){if(__isBgCandidate)__fallback1x1();}else{const __old=this.textures[${id}];if(__old&&__old!==this.lines){try{this.state.dropTexture(__old);${gl}.deleteTexture(__old);}catch{}}const __rt=${gl}.createTexture();if(!__rt){this.textures[${id}]=null;}else{this.textures[${id}]=__rt;this.state.bindTexture(1,__rt);this.state.activeTexture(1);__setParams();let __err2=__err;if(__dg)__dg.uploadRetries=(__dg.uploadRetries||0)+1;if(!(__dg&&__dg.simulateAlwaysFail)){for(let __k=0;__k<4&&${gl}.getError()!==0;__k++);try{${gl}.texImage2D(${gl}.TEXTURE_2D,0,${gl}.RGBA8,${h}.width,${h}.height,0,${gl}.RGBA,${gl}.UNSIGNED_BYTE,${h}.pixels);__err2=${gl}.getError();}catch{__err2=0x0505;}}else{__err2=0x0501;}if(__err2===0&&!${gl}.isContextLost()){this.sizes[2*${id}]=${h}.width;this.sizes[2*${id}+1]=${h}.height;if(__dg)__dg.uploadRecovered=(__dg.uploadRecovered||0)+1;}else if(!${gl}.isContextLost()&&__isBgCandidate){__fallback1x1();}}}}}}${h}.pixels=null;${h}.rowsFrom=void 0;${h}.rowsTo=void 0;}`;
  });

  // R7c: drop 释放纹理时同步清 sizes 缓存。
  code = code.replace(anchorR7Drop, (_, ...args) => {
    const g = args[args.length - 1];
    return `drop(${g.dropId}){${g.dropBody}this.textures[${g.dropId}]=null,this.sizes&&(this.sizes[2*${g.dropId}]=-1,this.sizes[2*${g.dropId}+1]=-1)}`;
  });

  // R7b: 兼容模式下先清除该槽位缓存，再经原有 state.bindTexture / state.bindSampler 同步重绑，确保 GPU 实际状态与缓存 100% 一致。
  let r7b1Count = 0;
  code = code.replace(anchorR7Bind1, (_, ...args) => {
    r7b1Count++;
    const g = args[args.length - 1];
    const i = g.iVar;
    const st = g.stVar;
    return `for(let ${i}=0;${i}<8;${i}++)if(this.runUnits&1<<${i}){if(globalThis.__mwtGfxCompat?.forceRebind){${st}.textures[8+${i}]=void 0;${st}.samplers[8+${i}]=void 0;${st}.unit=-1;}${st}.bindTexture(8+${i},this.gpu.textures[this.unitIds[${i}]]);${st}.bindSampler(8+${i},this.gpu.sampler(this.unitSampling[${i}]));}`;
  });

  code = code.replace(anchorR7Bind2, (_, ...args) => {
    const g = args[args.length - 1];
    const i = g.iVar;
    const u = g.uVar;
    const t = g.tVar;
    const s = g.sVar;
    const gg = g.gVar;
    const st = g.stVar;
    return `for(let ${i}=0;${i}<8;${i}++)if(${u}&1<<${i}){let ${t}=this.prepared?this.runs[${gg}+2*${i}]:this.unitIds[${i}],${s}=this.prepared?this.runs[${gg}+2*${i}+1]:this.unitSampling[${i}];if(globalThis.__mwtGfxCompat?.forceRebind){${st}.textures[8+${i}]=void 0;${st}.samplers[8+${i}]=void 0;${st}.unit=-1;}${st}.bindTexture(8+${i},this.gpu.textures[${t}]);${st}.bindSampler(8+${i},this.gpu.sampler(${s}));}`;
  });

  // R8: WEBGL_multi_draw 兼容开关 + 诊断写入（含编译失败自动降级同步）。
  code = code.replace(anchorR8Multi, (_, ...args) => {
    const g = args[args.length - 1];
    return `this.multi=globalThis.__mwtGfxCompat?.disableMultiDraw?null:${g.glVar}.getExtension("WEBGL_multi_draw");if(globalThis.__mwtGfxDiag)globalThis.__mwtGfxDiag.multiDraw=Boolean(this.multi);`;
  });
  code = code.replace(anchorR8MultiFallback, (_, ...args) => {
    const g = args[args.length - 1];
    return `this.multi=null,globalThis.__mwtGfxDiag&&(globalThis.__mwtGfxDiag.multiDraw=!1),${g.tVar}=(0,${g.aVar}.R7)`;
  });

  // R11: WEBGL_provoking_vertex 兼容开关 + GPU/MAX_TEXTURE_SIZE 诊断采集。
  code = code.replace(anchorR11Provoking, (_, ...args) => {
    const g = args[args.length - 1];
    const pv = g.pvVar;
    const gl = g.glVar;
    return `let ${pv}=globalThis.__mwtGfxCompat?.disableProvokingVertex?null:${gl}.getExtension("WEBGL_provoking_vertex");(globalThis.__mwtGfxDiag&&(()=>{const __d=globalThis.__mwtGfxDiag;__d.provokingVertex=Boolean(${pv});__d.maxTextureSize=Number(${gl}.getParameter(${gl}.MAX_TEXTURE_SIZE))||0;try{const __di=${gl}.getExtension("WEBGL_debug_renderer_info"),__r=${gl}.getParameter(__di?__di.UNMASKED_RENDERER_WEBGL:${gl}.RENDERER);__d.renderer=String(__r??"");}catch{try{__d.renderer=String(${gl}.getParameter(${gl}.RENDERER)??"");}catch{}}})(),${pv}?.provokingVertexWEBGL(${pv}.FIRST_VERTEX_CONVENTION_WEBGL))`;
  });

  // R9: 主填充与网格片元着色器补全 precision highp int;。
  code = code.replace(anchorR9ShaderX, m => m.replace('precision highp float;\n', 'precision highp float;\nprecision highp int;\n'));
  code = code.replace(anchorR9ShaderK, m => m.replace('precision highp float;\n', 'precision highp float;\nprecision highp int;\n'));

  return {
    matched: true,
    code,
    stats: {
      anchorR1: true,
      anchorR2: true,
      anchorR3Upload: true,
      anchorR7Drop: true,
      anchorR7Bind1Count: r7b1Count,
      anchorR7Bind2: true,
      anchorR8Multi: true,
      anchorR8MultiFallback: true,
      anchorR9ShaderHighpInt: true,
      anchorR11Provoking: true,
      matrixProp,
      orthogonalHelper: orthFn,
      sameLinearHelper: sameLinearCallee || 'inline',
      bytesBefore: Buffer.byteLength(src, 'utf8'),
      bytesAfter: Buffer.byteLength(code, 'utf8'),
    },
  };
}

/**
 * 对 swf2es.js 源码执行通用引擎修复（F~M）与单文件离线 A~E 锚点补丁。
 * 关键锚点 A/B/C/D/F/M 任一未命中都会抛错，防止静默产出坏包。
 * @param {string} src
 * @returns {{ code: string, stats: object }}
 */
export function patchSwf2esSource(src) {
  if (typeof src !== 'string' || src.length === 0) {
    throw new Error('patchSwf2esSource: 源码必须是非空字符串');
  }

  const runtimePatched = patchSwf2esRuntimeFixes(src);
  const baseSrc = runtimePatched.code;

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
  if (!anchorA.test(baseSrc)) missing.push('A(import.meta.url 自动路径推导)');
  if (!anchorB.test(baseSrc)) missing.push('B(chunk 动态 import)');
  if (!anchorC.test(baseSrc)) missing.push('C(chunks/ 前缀)');
  if (!anchorD.test(baseSrc)) missing.push('D(workerUrl 钩子)');
  if (missing.length) {
    throw new Error(`swf2es.js 关键锚点未命中：${missing.join('、')}；请检查 swf2es 版本是否变化`);
  }

  let code = baseSrc;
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
    anchorF: runtimePatched.stats.anchorF,
    anchorG: runtimePatched.stats.anchorG,
    anchorH: runtimePatched.stats.anchorH,
    anchorI: runtimePatched.stats.anchorI,
    anchorJ: runtimePatched.stats.anchorJ,
    anchorK: runtimePatched.stats.anchorK,
    anchorL: runtimePatched.stats.anchorL,
    anchorM: runtimePatched.stats.anchorM,
    anchorO: runtimePatched.stats.anchorO,
    anchorP: runtimePatched.stats.anchorP,
    anchorQ: runtimePatched.stats.anchorQ,
    anchorW: runtimePatched.stats.anchorW,
    anchorN: runtimePatched.stats.anchorN,
    wasmPrecompile: runtimePatched.stats.wasmPrecompile,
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
    const swf2esPkgDir = resolveDependencyDir('swf2es');
    const distDir = path.join(swf2esPkgDir, 'dist');
    const src = readFileSync(path.join(distDir, 'swf2es.js'), 'utf8');
    const { code, stats } = patchSwf2esSource(src);
    if (code.includes('import.meta.url')) throw new Error('补丁后仍残留 import.meta.url');
    if (code.includes('new WebAssembly.Module')) throw new Error('补丁后仍残留同步 new WebAssembly.Module');
    const patchedPrefix = `${MWT_ES_COMPAT_PRELUDE}${MWT_WASM_PRELUDE}`;
    const patchedBody = code.startsWith(patchedPrefix) ? code.slice(patchedPrefix.length) : code;
    const leftoverMainInstances = patchedBody
      .replace(/function\s+\w+\(\w+\)\{let\s+\w+=\w+\(\);return\s+\w+\(new WebAssembly\.Instance\(\w+,\w+\.imports\),/g, '')
      .match(/new WebAssembly\.Instance/g);
    if (leftoverMainInstances && leftoverMainInstances.length > 0) {
      throw new Error(`补丁后主体仍残留 ${leftoverMainInstances.length} 处同步 new WebAssembly.Instance`);
    }
    if (/\bstatic\s*\{/.test(code)) throw new Error('补丁后仍残留 ES2022 static{} 代码块');
    if (!code.includes('__mwtPrewarmWasm')) throw new Error('补丁后缺少 WASM 异步预热入口');
    if (!stats.anchorW) throw new Error('WASM 预热补丁统计缺失（anchorW）');
    if (stats.anchorN !== true) throw new Error('WASM 预热补丁统计缺失（anchorN）');
    if (stats.anchorO !== true) throw new Error('设备字体字形纯白化补丁统计缺失（anchorO）');
    if (stats.anchorP !== true) throw new Error('手机端渲染倍率封顶补丁统计缺失（anchorP）');
    if (stats.anchorQ !== true) throw new Error('老内核 WebView static{} 兼容补丁统计缺失（anchorQ）');
    if (!stats.wasmPrecompile || stats.wasmPrecompile.embeddedWasms !== 5) {
      throw new Error('内嵌静态 WASM 数量应恰好为 5');
    }
    if (stats.wasmPrecompile.keptInstances !== 3 || stats.wasmPrecompile.renderModules !== 1 || stats.wasmPrecompile.mp3Decoders !== 1) {
      throw new Error('内嵌静态 WASM 分类结果异常（应 kept=3 / render=1 / mp3=1）');
    }

    const wasm = readFileSync(path.join(distDir, 'codegen.wasm'));
    const stripped = stripWasmDebugSections(wasm);

    const chunksDir = path.join(distDir, 'chunks');
    const chunkFiles = readdirSync(chunksDir).filter(name => name.endsWith('.js'));
    let renderChunkHits = 0;
    for (const chunkName of chunkFiles) {
      const chunkSrc = readFileSync(path.join(chunksDir, chunkName), 'utf8');
      const renderPatched = patchSwf2esRenderChunk(chunkSrc);
      if (!renderPatched.matched) continue;
      renderChunkHits++;
      if (renderPatched.code === chunkSrc) {
        throw new Error(`渲染 chunk 未被修改：${chunkName}`);
      }
      const st = renderPatched.stats;
      if (
        !st?.anchorR1 || !st?.anchorR2 ||
        !st?.anchorR3Upload || !st?.anchorR7Drop ||
        !(st?.anchorR7Bind1Count > 0) || !st?.anchorR7Bind2 ||
        !st?.anchorR8Multi || !st?.anchorR11Provoking || !st?.anchorR9ShaderHighpInt
      ) {
        throw new Error(`渲染 chunk 补丁统计不完整：${chunkName}`);
      }
    }
    if (renderChunkHits !== 1) {
      throw new Error(`渲染 chunk 命中数量应恰好为 1，实际 ${renderChunkHits} 个`);
    }

    console.log('[patch-swf2es] 自测通过');
    console.log(JSON.stringify(stats, null, 2));
    console.log(`[patch-swf2es] 渲染 chunk 自测通过：命中 ${renderChunkHits} 个`);
    console.log(`[patch-swf2es] codegen.wasm: ${wasm.length} -> ${stripped.length} bytes`);
  } catch (err) {
    console.error('[patch-swf2es] 自测失败：', err?.message || err);
    process.exitCode = 1;
  }
}
