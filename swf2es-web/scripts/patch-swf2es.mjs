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
 * 对 swf2es.js 源码应用通用引擎修复（多文件版与单文件版共用）。
 * F: 修复 SWF 中 DefineShape 先于 DefineBits 定义（前向引用贴图）导致渲染纯红块的问题。
 * G: 修复 DefineEditText HTML 中 Flash CS 软换行标签 <sbr /> 被静默忽略导致长文本不换行的问题。
 * H: 修复 Flash 合成字体名（*_XXpt_st、微软雅黑 Bold 等）与中文字体回退链，避免误退到 Times New Roman。
 * I: 修复设备字体单行紧凑框（如 16~18px 战斗 HUD 数字/标签）底部轻微裁切问题。
 * J: 修复内嵌字库（embedFonts=true）缺字时静默丢弃字符或发糊的问题：先在同 SWF 其他内嵌矢量字库中查找对应矢量字形（确保「限时闯关 00:11:47」整句全矢量高清），仍缺字时再回退系统字体。
 * K: 修复后台/切屏返回后的时钟跳变追帧风暴，并在可见时重置时钟、重新布局与唤醒主循环。
 * L: 在播放器构造时挂载 WebGL 上下文丢失/恢复监听与宿主唤醒钩子，并随 unbind 清理。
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

  const missing = [];
  if (!anchorF.test(src)) missing.push('F(readLibrary 前向位图补齐)');
  if (!anchorG.test(src)) missing.push('G(setHtml <sbr /> 软换行)');
  if (!anchorH.test(src)) missing.push('H(cssFont 中文字体映射与兜底)');
  if (!anchorI.test(src)) missing.push('I(textClipBottom 设备字体防裁切)');
  if (!anchorJ.test(src)) missing.push('J(measure 内嵌字库缺字回退系统字体)');
  if (!anchorK.test(src)) missing.push('K(时钟跳变钳制与后台返回唤醒)');
  if (!anchorL.test(src)) missing.push('L(WebGL 上下文丢失恢复与宿主唤醒钩子)');
  if (missing.length) {
    throw new Error(`swf2es.js 运行时修复锚点未命中：${missing.join('、')}；请检查 swf2es 版本是否变化`);
  }

  let code = src;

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
    return `shown=()=>{"visible"===document.visibilityState&&(this.dirty=!0,this.last=null,this.frameTime=null,this.layout(),!this.destroyed&&!this.frame&&this.run())};tick=${g.tickArg}=>{if(this.destroyed)return;this.frame=requestAnimationFrame(this.tick);let ${g.tickFast}=null!==this.frameTime&&${g.tickArg}-this.frameTime<${g.frameThreshold};this.frameTime=${g.tickArg},this.step(${g.tickArg},!0),${g.tickFast}&&(this.framed=performance.now())};idle=()=>{let ${g.idleNow}=performance.now(),${g.idleDue}=${g.idleNow}-this.framed>=${g.frameThreshold};this.pump=setTimeout(this.idle,${g.idleDue}?1e3/(this.player.frameRate||24):${g.frameThreshold}),${g.idleDue}&&this.step(${g.idleNow},!1)};step(${g.stepNow},${g.stepFlag}){let ${g.stepTime}=null===this.last?${g.stepNow}:Math.max(${g.stepNow},this.last),${g.stepDelta}=null===this.last?0:Math.min(100,${g.stepTime}-this.last);this.last=${g.stepTime},`;
  });

  code = code.replace(anchorL, (_, ...args) => {
    const g = args[args.length - 1];
    return `document.addEventListener("visibilitychange",this.shown),this.unbind.push(()=>document.removeEventListener("visibilitychange",this.shown)),this.resize=new ResizeObserver(()=>this.layout()),this.resize.observe(${g.canvasVar});const __mwtCanvas=this.view?.canvas,__mwtOnWebglLost=ev=>{ev.preventDefault?.();this.dirty=!0;this.last=null;globalThis.__mwtOnWebglLost?.();},__mwtOnWebglRestored=()=>{this.dirty=!0;this.last=null;this.layout();!this.destroyed&&!this.frame&&this.run();globalThis.__mwtOnWebglRestored?.();};__mwtCanvas?.addEventListener("webglcontextlost",__mwtOnWebglLost);__mwtCanvas?.addEventListener("webglcontextrestored",__mwtOnWebglRestored);const __mwtWake=()=>{if(this.destroyed)return!1;this.dirty=!0;this.last=null;this.frameTime=null;this.layout();if(!this.frame)this.run();return!0;};globalThis.__mwtWakeHost=__mwtWake;this.unbind.push(()=>{__mwtCanvas?.removeEventListener("webglcontextlost",__mwtOnWebglLost);__mwtCanvas?.removeEventListener("webglcontextrestored",__mwtOnWebglRestored);if(globalThis.__mwtWakeHost===__mwtWake)globalThis.__mwtWakeHost=null;});this.layout()`;
  });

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
      bytesBefore: Buffer.byteLength(src, 'utf8'),
      bytesAfter: Buffer.byteLength(code, 'utf8'),
    },
  };
}

/**
 * 对 swf2es.js 源码执行通用引擎修复（F）与单文件离线 A~E 锚点补丁。
 * 关键锚点 A/B/C/D/F 任一未命中都会抛错，防止静默产出坏包。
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
