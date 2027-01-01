#!/usr/bin/env node
/**
 * 元旦及序章公共修复专项自动化回归（双模式 + 真实 AVM2 字节码测试 + 负向异常注入）
 *
 * - 全部使用隔离合成存档，绝不碰真实玩家存档
 * - 负向异常注入仅在 os.tmpdir() 临时 SWF 副本中运行并在 finally 自动清理，绝不进入仓库源码或最终 game.swf
 * - 同时统计 pageErrors、consoleErrors 与 AS3 被捕获异常 caughtErrorCount（[MWT_CAUGHT_ERROR]）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  encodeMinimalTestSaveV2,
  decodeSaveContainer,
  encodeSavePayload,
} from '../src/save-codec.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const distDir = path.join(webRoot, 'dist');
const webDir = path.join(distDir, 'web');
const singleFile = path.join(distDir, 'MWT3-swf2es-single.html');
const prodSwfPath = path.join(repoRoot, 'build', 'game.swf');
const outDir = path.join(distDir, 'verify-prologue-newyear');
const reportFile = path.join(outDir, 'verify-prologue-newyear-report.json');

const CAUGHT_ERROR_RE = /\[MWT_CAUGHT_ERROR\]|\[(XTimer|FunGroup|DieDelayGroup)\]\s*(回调异常|bodyDie\s*异常)/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.swf': 'application/x-shockwave-flash',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json; charset=utf-8',
};

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function findBrowser() {
  const candidates = [
    process.env.MWT_BROWSER_EXE,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('未找到可用 Edge / Chrome 浏览器，请设置 MWT_BROWSER_EXE');
}

async function loadPlaywright() {
  const roots = [
    process.env.MWT_WEB_TOOLS ? path.join(process.env.MWT_WEB_TOOLS, 'swf2es-packages') : null,
    path.resolve(repoRoot, '..', '..', '..', 'web-tools', 'swf2es-packages'),
    path.resolve(repoRoot, '..', '..', 'web-tools', 'swf2es-packages'),
    path.resolve(webRoot, 'node_modules'),
  ].filter(Boolean);
  for (const r of roots) {
    const p = path.join(r, 'node_modules', 'playwright-core', 'index.js');
    if (fs.existsSync(p)) return import(pathToFileURL(p).href);
    const p2 = path.join(r, 'playwright-core', 'index.js');
    if (fs.existsSync(p2)) return import(pathToFileURL(p2).href);
  }
  return import('playwright-core');
}

function startStaticServer(rootDir, swfOverridePath = null) {
  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    if (urlObj.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (urlObj.pathname.startsWith('/api/bgm')) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, tracks: [], items: [] }));
      return;
    }
    let rel = decodeURIComponent(urlObj.pathname).replace(/^\/+/, '');
    if (!rel) rel = 'index.html';
    if (swfOverridePath && rel === 'game.swf') {
      const buf = fs.readFileSync(swfOverridePath);
      console.log(`[temp-server] served override game.swf (${buf.length} bytes)`);
      res.writeHead(200, { 'Content-Type': 'application/x-shockwave-flash', 'Cache-Control': 'no-store' });
      res.end(buf);
      return;
    }
    const target = path.resolve(rootDir, rel);
    if (!target.startsWith(path.resolve(rootDir)) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(target).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port, url: `http://127.0.0.1:${port}/` });
    });
  });
}

function buildTempAvm2HarnessServerUI(origServerUiSrc) {
  // Inject a temporary test-only harness into a TEMP copy of ServerUI.as in os.tmpdir().
  // It exercises the REAL, UNMODIFIED compiled GiftData, Level_0, XTimer, FunGroup, DieDelayGroup classes.
  const extraImports = [
    '   import gameAll.data.GiftData;',
    '   import gameAll.data.ArmsItemsData;',
    '   import gameAll.data.ArmsItemsDataGroup;',
    '   import gameAll.level.Level_0;',
    '   import other.XTimer;',
    '   import other.FunGroup;',
    '   import enemy._die.DieDelayGroup;',
    '   import enemy._die.DieDelay;',
    '   import enemy._die.EnemyDialogue;',
    '   import flash.utils.getTimer;',
    '   import UI.union.UnionTask;',
    '   import gameAll.data.GoodsItemsData;',
    '   import gameAll.data.GoodsItemsDataGroup;',
    '   import data.StringDate;',
    '   import flash.utils.ByteArray;',
    '   import flash.display.MovieClip;',
    '   import flash.display.SimpleButton;',
    '   import flash.text.TextField;',
    '   import flash.events.MouseEvent;',
  ]
    .filter((imp, idx, arr) => arr.indexOf(imp) === idx && !origServerUiSrc.includes(imp))
    .join('\n');

  let patched = origServerUiSrc.replace(
    '   import flash.text.TextFormat;',
    '   import flash.text.TextFormat;\n' + extraImports
  );

  const harnessCode = `
      private var __mwtHarnessRan:Boolean = false;
      private var __mwtRes:Object;
      private var __mwtFail:Array;

      private function __assertEq(name:String, actual:*, expected:*) : void
      {
         var ok:Boolean = (actual === expected);
         this.__mwtRes[name] = ok;
         if(!ok)
         {
            this.__mwtFail.push(name + ": actual=" + String(actual) + " expected=" + String(expected));
         }
      }

      private function __assertTrue(name:String, cond:Boolean) : void
      {
         this.__mwtRes[name] = cond;
         if(!cond)
         {
            this.__mwtFail.push(name + ": expected true");
         }
      }

      private function __makeFreshGroups() : void
      {
         Game.gameData.armsItems = new ArmsItemsDataGroup();
         Game.gameData.subItems = new ArmsItemsDataGroup();
         var starter:ArmsItemsData = Game.gameData.armsItems.addItems("soya_lv1");
         if(starter != null)
         {
            Game.gameData.armsItems.bag_to_equip(starter.site, 0);
         }
      }

      private function __countFamily(grp:ArmsItemsDataGroup, fam:String) : int
      {
         var c:int = 0;
         var idx:int = 0;
         for(idx = 0; idx < grp.arr.length; idx++)
         {
            if(ArmsItemsData(grp.arr[idx]).getID() == fam) c++;
         }
         for(idx = 0; idx < grp.equArr.length; idx++)
         {
            if(ArmsItemsData(grp.equArr[idx]).getID() == fam) c++;
         }
         return c;
      }

      private function __setSaveDateFromMs(ms:Number) : void
      {
         var d:Date = new Date(ms);
         Game.timeDate.getSaveDate.fullYear = d.fullYear;
         Game.timeDate.getSaveDate.month = d.month;
         Game.timeDate.getSaveDate.date = d.date;
         Game.timeDate.getSaveDate.hours = d.hours;
         Game.timeDate.getSaveDate.minutes = d.minutes;
         Game.timeDate.getSaveDate.seconds = d.seconds;
      }

      private function __propCount(label:String) : int
      {
         return Game.gameData.propsItems != null ? Game.gameData.propsItems.getNumByBase(label) : 0;
      }

      private function __fillPropsBag(grp:GoodsItemsDataGroup, targetUsedSlots:int) : void
      {
         var seq:int = 0;
         while(grp.arr.length < targetUsedSlots && seq < 500)
         {
            seq++;
            var dummy:GoodsItemsData = new GoodsItemsData();
            dummy.name = "__mwt_filler_" + seq;
            dummy.cnName = "测试占位" + seq;
            dummy.type = "props";
            dummy.nowNum = 1;
            if(grp.addItemsData(dummy, 1, false) == null)
            {
               break;
            }
         }
      }

      private function __onHarnessEnterFrame(e:Event) : void
      {
         if(this.__mwtHarnessRan)
         {
            this.removeEventListener(Event.ENTER_FRAME,this.__onHarnessEnterFrame);
            return;
         }
         if(Game.gameData == null || Game.timeDate == null || Game.timeDate.getSaveDate == null || Game.defineGroup == null || Game.dialogboxGroup == null || Game.eventGroup == null || Game.BG == null || Game.BG.hero == null || Game.uiGroup == null || Game.uiGroup.unionUI == null || Game.uiGroup.unionUI.CUnionTask == null || Game.itemsDefineGroup == null || Game.goodsDefineGroup == null)
         {
            return;
         }
         if(Game.uiGroup != null && Game.uiGroup.serverUI != this)
         {
            this.removeEventListener(Event.ENTER_FRAME,this.__onHarnessEnterFrame);
            return;
         }
         this.removeEventListener(Event.ENTER_FRAME,this.__onHarnessEnterFrame);
         try
         {
            if(Game.timeDate.getSaveDate.fullYear < 2000)
            {
               Game.timeDate.getSaveDate.inData_byStr(Game.timeDate.getLocalTimeStr());
            }
            this.__runPrologueNewyearHarness();
         }
         catch(bootHarnessErr:Error)
         {
            trace("[MWT_PROLOGUE_HARNESS_DONE] {\\"ok\\":false,\\"failures\\":[\\"BOOT_ERR: " + String(bootHarnessErr).replace(/"/g,"'") + " | " + String(bootHarnessErr.message).replace(/"/g,"'") + "\\"],\\"results\\":{}}");
         }
      }

      private function __runPrologueNewyearHarness() : void
      {
         if(this.__mwtHarnessRan)
         {
            return;
         }
         this.__mwtHarnessRan = true;
         this.__mwtRes = {};
         this.__mwtFail = [];
         var results:Object = this.__mwtRes;
         var failures:Array = this.__mwtFail;

         try
         {
            // ========== 1. GiftData Tests ==========
            var gd:GiftData = new GiftData();
            var nullObj:Object = {
               oneYuanB:false,
               saveDataVersion:1.15,
               unlock_arr:[],
               turntableflag:null,
               snowyuanshiflag:null,
               unioncontriG:null,
               unioncontriM:null,
               unionBuild:null,
               TechBuild:null,
               unioncontriGift:null,
               unionShoped:null,
               unionCityFighted:null,
               starShoped:null,
               starMBCompensated:null,
               growShoped:null,
               prize51:null,
               prize51_2:null,
               unionTask:null,
               unionTaskGeted:null,
               unionFightPrize:null
            };
            gd.inData_byObj(nullObj);
            this.__assertEq("gd_null_turntable", gd.GetTurntableCount(), 0);
            this.__assertEq("gd_null_snow", gd.GetSnowYuanshiCount(), 0);
            this.__assertEq("gd_null_contriG", gd.GetUnionContriG(), 0);
            this.__assertEq("gd_null_contriM", gd.GetUnionContriM(), 0);
            this.__assertEq("gd_null_contriGift", gd.GetUnionContriGift(), 0);
            this.__assertEq("gd_null_city", gd.GetUnionCityFightID(1), 0);
            this.__assertEq("gd_null_unionShop", gd.GetUnionShopedByID(1), 0);
            this.__assertEq("gd_null_prize51", gd.GetPrize51ByID(1), 0);
            this.__assertEq("gd_null_prize51_2", gd.GetPrize51_2ByID(1), 0);
            this.__assertEq("gd_null_unionBuild", gd.GetUnionBuildByID(1, true), 0);
            this.__assertEq("gd_null_techBuild", gd.GetTechBuildByID(1, false), 0);
            this.__assertEq("gd_null_unionTask_id", gd.getNowUnionTaskID(), 1);
            this.__assertEq("gd_null_unionTask_byId", gd.GetUnionTaskByID(1), "1:0:0");
            this.__assertEq("gd_null_taskGeted", gd.GetUnionTaskGeted(), 0);
            this.__assertEq("gd_null_fightPrize", gd.GetUnionFightGeted("p1"), false);

            // Force raw null directly on properties to test null.split guard even bypassing inData_byObj
            gd.turntableflag = null;
            gd.unionTask = null;
            gd.starShoped = null;
            gd.prize51_2 = null;
            gd.unionFightPrize = null;
            this.__assertEq("gd_rawNull_turntable", gd.GetTurntableCount(), 0);
            this.__assertEq("gd_rawNull_unionTask", gd.getNowUnionTaskID(), 1);
            this.__assertEq("gd_rawNull_starShoped", gd.GetStarShopedByID(1), 0);
            this.__assertEq("gd_rawNull_prize51_2", gd.GetPrize51_2ByID(1), 0);
            this.__assertEq("gd_rawNull_fightPrize", gd.GetUnionFightGeted("p1"), false);

            // Cross-year same-month-same-day (2026 same month/date) & direct WRITE without prior Get*
            var nowMs:Number = Game.timeDate.getSaveDate.getDateClass().getTime() + getTimer();
            var nowD:Date = new Date(nowMs);
            var lastYearD:Date = new Date(nowD.fullYear - 1, nowD.month, nowD.date, 12, 0, 0);
            var lastYearMs:Number = lastYearD.getTime();
            var yesterdayMs:Number = nowMs - 86400000;

            gd.turntableflag = lastYearMs + "_5";
            this.__assertEq("gd_crossYear_read_reset", gd.GetTurntableCount(), 0);

            // Cross-midnight direct WRITE (without calling Get* first!)
            gd.turntableflag = yesterdayMs + "_7";
            gd.AddTurntable();
            this.__assertEq("gd_crossMidnight_addTurntable", gd.GetTurntableCount(), 1);

            gd.snowyuanshiflag = yesterdayMs + "_6";
            gd.AddSnowYuanshi();
            this.__assertEq("gd_crossMidnight_addSnow", gd.GetSnowYuanshiCount(), 1);

            gd.unioncontriG = yesterdayMs + "_4";
            gd.AddUnionContriG();
            this.__assertEq("gd_crossMidnight_addContriG", gd.GetUnionContriG(), 1);

            gd.unioncontriM = yesterdayMs + "_4";
            gd.AddUnionContriM();
            this.__assertEq("gd_crossMidnight_addContriM", gd.GetUnionContriM(), 1);

            gd.unioncontriGift = yesterdayMs + "_3";
            gd.AddUnionContriGift();
            this.__assertEq("gd_crossMidnight_addContriGift", gd.GetUnionContriGift(), 1);

            gd.unionTaskGeted = yesterdayMs + "_8";
            gd.AddUnionTaskGeted();
            this.__assertEq("gd_crossMidnight_addTaskGeted", gd.GetUnionTaskGeted(), 1);

            gd.unionCityFighted = yesterdayMs + "_1:5|2:3";
            gd.AddUnionCityFightId(1);
            this.__assertEq("gd_crossMidnight_addCity_id1", gd.GetUnionCityFightID(1), 1);
            this.__assertEq("gd_crossMidnight_addCity_id2_cleared", gd.GetUnionCityFightID(2), 0);

            gd.unionShoped = yesterdayMs + "_3:9";
            gd.AddUnionShopedByID(3);
            this.__assertEq("gd_crossMidnight_addUnionShop", gd.GetUnionShopedByID(3), 1);

            gd.prize51 = yesterdayMs + "_2:4";
            gd.AddPrize51ByID(2);
            this.__assertEq("gd_crossMidnight_addPrize51", gd.GetPrize51ByID(2), 1);

            gd.unionBuild = yesterdayMs + "_1:4:2";
            gd.AddUnionBuildByID(1, true);
            this.__assertEq("gd_crossMidnight_addUnionBuild_norm", gd.GetUnionBuildByID(1, true), 1);
            this.__assertEq("gd_crossMidnight_addUnionBuild_extra", gd.GetUnionBuildByID(1, false), 0);

            gd.TechBuild = yesterdayMs + "_1:3:5";
            gd.AddTechBuildByID(1, false);
            this.__assertEq("gd_crossMidnight_addTechBuild_extra", gd.GetTechBuildByID(1, false), 1);
            this.__assertEq("gd_crossMidnight_addTechBuild_norm", gd.GetTechBuildByID(1, true), 0);

            // Permanent fields MUST NOT reset across year/midnight
            gd.starShoped = lastYearMs + "_1:3|2:1";
            this.__assertEq("gd_perm_starShoped_read", gd.GetStarShopedByID(1), 3);
            gd.AddStarShopedByID(1);
            this.__assertEq("gd_perm_starShoped_inc", gd.GetStarShopedByID(1), 4);
            this.__assertEq("gd_perm_starShoped_keep2", gd.GetStarShopedByID(2), 1);

            gd.starMBCompensated = lastYearMs + "_5:1";
            this.__assertEq("gd_perm_starComp_read", gd.GetStarMBCompensatedByID(5), 1);
            gd.AddStarMBCompensatedByID(5);
            this.__assertEq("gd_perm_starComp_idempotent", gd.GetStarMBCompensatedByID(5), 1);

            gd.growShoped = lastYearMs + "_4:2";
            this.__assertEq("gd_perm_growShoped_read", gd.GetGrowShopedByID(4), 2);
            gd.AddGrowShopedByID(4);
            this.__assertEq("gd_perm_growShoped_inc", gd.GetGrowShopedByID(4), 3);

            gd.prize51_2 = "7:3|bad|8:1";
            this.__assertEq("gd_perm_prize51_2_read", gd.GetPrize51_2ByID(7), 3);
            gd.AddPrize51_2ByID(7);
            this.__assertEq("gd_perm_prize51_2_inc", gd.GetPrize51_2ByID(7), 4);

            gd.unionFightPrize = "rewardA|";
            this.__assertEq("gd_perm_fightPrize_read", gd.GetUnionFightGeted("rewardA"), true);

            // UnionTask matrix: valid, partial corruption, duplicate IDs, empty/garbage/truncated, all-completed, claimed no-revert
            var todayTs:Number = nowMs - 1000;
            gd.unionTask = todayTs + "_";
            this.__assertEq("gd_task_empty_recovers_1", gd.getNowUnionTaskID(), 1);
            this.__assertEq("gd_task_empty_byId1", gd.GetUnionTaskByID(1), "1:0:0");

            gd.unionTask = todayTs + "_garbage|1:0|2:abc:1|99:1:0|0:1:0|3:-2:1|4:1:9";
            this.__assertEq("gd_task_allCorrupt_recovers_1_not_neg1", gd.getNowUnionTaskID(), 1);

            gd.unionTask = todayTs + "_1:5:2|bad|2:3:1|3:0|99:1:1|4:-5:1|5:1:9";
            this.__assertEq("gd_task_partialCorrupt_nowId", gd.getNowUnionTaskID(), 2);
            this.__assertEq("gd_task_partialCorrupt_keep1_claimed", gd.GetUnionTaskByID(1), "1:5:2");
            this.__assertEq("gd_task_partialCorrupt_keep2_progress", gd.GetUnionTaskByID(2), "2:3:1");
            this.__assertEq("gd_task_partialCorrupt_heal3", gd.GetUnionTaskByID(3), "3:0:0");

            // Duplicate task IDs: keep claimed state (2) and max goal
            gd.unionTask = todayTs + "_1:0:0|1:5:2|2:1:0|2:4:1";
            this.__assertEq("gd_task_dup_keep1_claimed", gd.GetUnionTaskByID(1), "1:5:2");
            this.__assertEq("gd_task_dup_keep2_higher", gd.GetUnionTaskByID(2), "2:4:1");
            this.__assertEq("gd_task_dup_nowId", gd.getNowUnionTaskID(), 2);

            // Claimed state (2) MUST NOT be reverted by SetUnionTaskState
            gd.SetUnionTaskState(1, 0);
            this.__assertEq("gd_task_noRevert_to0", gd.GetUnionTaskByID(1), "1:5:2");
            gd.SetUnionTaskState(1, 1);
            this.__assertEq("gd_task_noRevert_to1", gd.GetUnionTaskByID(1), "1:5:2");

            // All 10 valid tasks completed -> returns -1
            gd.unionTask = todayTs + "_1:5:2|2:5:2|3:5:2|4:5:2|5:5:2|6:5:2|7:5:2|8:5:2|9:5:2|10:5:2";
            this.__assertEq("gd_task_allDone_returns_neg1", gd.getNowUnionTaskID(), -1);

            // checkIsCheat: clock rollback (future timestamp)
            var futureTs:Number = nowMs + 86400000;
            gd.turntableflag = futureTs + "_2";
            this.__assertEq("gd_cheat_rollback_get", gd.GetTurntableCount(), 999);
            gd.AddTurntable();
            this.__assertEq("gd_cheat_rollback_write_blocked", gd.turntableflag, futureTs + "_2");
            gd.unionTask = futureTs + "_1:0:0";
            this.__assertEq("gd_cheat_rollback_task_id", gd.getNowUnionTaskID(), -2);
            this.__assertEq("gd_cheat_rollback_taskGeted_blocked", gd.GetUnionTaskGeted(), 999);
            this.__assertEq("gd_cheat_rollback_task_byId", gd.GetUnionTaskByID(1), "");

            // checkIsCheat: timezone change check preserved (via temp-only accessor on temp GiftData copy)
            this.__assertEq("gd_cheat_normal_time", gd.checkIsCheat(nowMs - 1000, nowMs), false);
            this.__assertEq("gd_cheat_rollback_direct", gd.checkIsCheat(nowMs + 1000, nowMs), true);
            var origTz:Number = gd.__testGetInitTz();
            gd.__testSetInitTz(origTz + 60);
            gd.turntableflag = todayTs + "_2";
            this.__assertEq("gd_cheat_timezone_change_detected", gd.GetTurntableCount(), 999);
            gd.__testSetInitTz(origTz);

            // ========== 1B. UnionTask Actual-Reward & UI Guard Tests (U1-U8) ==========
            var origGD:GiftData = Game.gameData.giftData;
            var origProps:GoodsItemsDataGroup = Game.gameData.propsItems;
            var origHasUnion:Boolean = Game.uiGroup.unionUI.IsHasUnion;
            var origSD:StringDate = Game.timeDate.getSaveDate.copy();
            var ut:UnionTask = null;
            var ubox:MovieClip = null;
            try
            {
               Game.uiGroup.unionUI.IsHasUnion = true;
               ut = Game.uiGroup.unionUI.CUnionTask;
               ubox = Game.uiGroup.unionUI.mc_box;
               var ugd:GiftData = new GiftData();
               Game.gameData.giftData = ugd;
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               var yesterdayTs:Number = nowMs - 86400000;
               var all10DonePayload:String = "1:80:2|2:160:2|3:10:2|4:320:2|5:8:2|6:16:2|7:240:2|8:32:2|9:640:2|10:64:2";

               // U1 未完成任务拦截（真实点击 + 道具计数）
               ugd.unionTask = todayTs + "_1:50:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u1_btn_over_disabled", (ubox["btn_over"] as SimpleButton).mouseEnabled, false);
               this.__assertEq("ut_u1_btn_prize_disabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u1_no_GCoin_card_1", this.__propCount("GCoin_card_1"), 0);
               this.__assertEq("ut_u1_no_exp_card_1", this.__propCount("exp_card_1"), 0);
               this.__assertEq("ut_u1_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u1_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u1_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u1_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u1_task1_unchanged", ugd.GetUnionTaskByID(1), "1:50:0");

               // U2 单项任务正常领取 + 连点/重复领取防重（真实道具增量）
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u2_btn_over_enabled", (ubox["btn_over"] as SimpleButton).mouseEnabled, true);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u2_GCoin_card_1_plus5", this.__propCount("GCoin_card_1"), 5);
               this.__assertEq("ut_u2_exp_card_1_plus2", this.__propCount("exp_card_1"), 2);
               this.__assertEq("ut_u2_justice2_badge_plus2", this.__propCount("justice2_badge"), 2);
               this.__assertEq("ut_u2_task1_claimed", ugd.GetUnionTaskByID(1), "1:80:2");
               this.__assertEq("ut_u2_now_task_2", ugd.getNowUnionTaskID(), 2);
               this.__assertEq("ut_u2_btn_over_disabled_after", (ubox["btn_over"] as SimpleButton).mouseEnabled, false);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u2_reclaim_direct_blocked", ugd.tryClaimUnionTask(1, 80), false);
               this.__assertEq("ut_u2_reclaim_GCoin_card_1_same", this.__propCount("GCoin_card_1"), 5);
               this.__assertEq("ut_u2_reclaim_exp_card_1_same", this.__propCount("exp_card_1"), 2);
               this.__assertEq("ut_u2_reclaim_justice2_badge_same", this.__propCount("justice2_badge"), 2);

               // U3 核心漏洞场景：任务时间异常（未来时间戳）+ unionTaskGeted 为空/正常
               ugd.unionTask = futureTs + "_1:0:0";
               ugd.unionTaskGeted = "";
               this.__assertEq("ut_u3_now_task_anomaly_neg2", ugd.getNowUnionTaskID(), -2);
               this.__assertEq("ut_u3_geted_cheat_999", ugd.GetUnionTaskGeted(), 999);
               this.__assertEq("ut_u3_canClaim_over_false", ugd.canClaimUnionTaskOverPrize(), false);
               ut.Init();
               this.__assertTrue("ut_u3_title_has_system_time", (ubox["txt_title"] as TextField).text.indexOf("系统时间") >= 0);
               this.__assertTrue("ut_u3_title_not_all_done", (ubox["txt_title"] as TextField).text.indexOf("今日公会任务已经全部完成") < 0);
               this.__assertEq("ut_u3_btn_prize_disabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);
               this.__assertEq("ut_u3_btn_over_hidden", (ubox["btn_over"] as SimpleButton).visible, false);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               ut.AddTaskGoal(2, 10);
               this.__assertEq("ut_u3_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u3_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u3_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u3_justice2_badge_still2", this.__propCount("justice2_badge"), 2);
               this.__assertEq("ut_u3_unionTaskGeted_untouched", ugd.unionTaskGeted, "");
               this.__assertEq("ut_u3_unionTask_untouched", ugd.unionTask, futureTs + "_1:0:0");

               // U4 全部 10 个任务正常完成 → 正常领取总奖励 + 已领取/连点防重（真实道具增量）
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u4_title_all_done", (ubox["txt_title"] as TextField).text, "今日公会任务已经全部完成!");
               this.__assertEq("ut_u4_btn_prize_enabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, true);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u4_superalloyStone_plus5", this.__propCount("superalloyStone"), 5);
               this.__assertEq("ut_u4_achieve_card_1_plus20", this.__propCount("achieve_card_1"), 20);
               this.__assertEq("ut_u4_GCoin_card_2_plus20", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u4_justice2_badge_plus20", this.__propCount("justice2_badge"), 22);
               this.__assertEq("ut_u4_over_geted_1", ugd.GetUnionTaskGeted(), 1);
               this.__assertEq("ut_u4_btn_prize_disabled_after", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u4_reclaim_superalloyStone_same", this.__propCount("superalloyStone"), 5);
               this.__assertEq("ut_u4_reclaim_achieve_card_1_same", this.__propCount("achieve_card_1"), 20);
               this.__assertEq("ut_u4_reclaim_GCoin_card_2_same", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u4_reclaim_justice2_badge_same", this.__propCount("justice2_badge"), 22);
               this.__assertEq("ut_u4_reclaim_geted_still1", ugd.GetUnionTaskGeted(), 1);

               // U5 界面打开后系统时间回拨（总奖励 + 单项任务双测）
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u5a_btn_prize_enabled_before", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, true);
               this.__setSaveDateFromMs(nowMs - 86400000);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               ut.Init();
               this.__assertEq("ut_u5a_rollback_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u5a_rollback_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u5a_rollback_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u5a_rollback_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertTrue("ut_u5a_title_has_system_time", (ubox["txt_title"] as TextField).text.indexOf("系统时间") >= 0);
               this.__assertEq("ut_u5a_btn_prize_disabled_after", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);

               Game.timeDate.getSaveDate.inData_byObj(origSD);
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u5b_btn_over_enabled_before", (ubox["btn_over"] as SimpleButton).mouseEnabled, true);
               this.__setSaveDateFromMs(nowMs - 86400000);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               ut.Init();
               this.__assertEq("ut_u5b_rollback_no_GCoin_card_1", this.__propCount("GCoin_card_1"), 0);
               this.__assertEq("ut_u5b_rollback_no_exp_card_1", this.__propCount("exp_card_1"), 0);
               this.__assertEq("ut_u5b_rollback_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertTrue("ut_u5b_title_has_system_time", (ubox["txt_title"] as TextField).text.indexOf("系统时间") >= 0);
               Game.timeDate.getSaveDate.inData_byObj(origSD);

               // U6 界面打开后跨午夜进入次日（总奖励 + 单项任务双测）
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u6a_btn_prize_enabled_before", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, true);
               this.__setSaveDateFromMs(nowMs + 86400000);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u6a_nextday_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u6a_nextday_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u6a_nextday_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u6a_nextday_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u6a_nextday_now_task_1", ugd.getNowUnionTaskID(), 1);
               this.__assertEq("ut_u6a_nextday_task1_reset", ugd.GetUnionTaskByID(1), "1:0:0");

               Game.timeDate.getSaveDate.inData_byObj(origSD);
               ugd.unionTask = todayTs + "_1:80:2|2:160:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               this.__assertEq("ut_u6b_btn_over_enabled_before", (ubox["btn_over"] as SimpleButton).mouseEnabled, true);
               this.__setSaveDateFromMs(nowMs + 86400000);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u6b_nextday_no_GCoin_card_1", this.__propCount("GCoin_card_1"), 0);
               this.__assertEq("ut_u6b_nextday_no_exp_card_1", this.__propCount("exp_card_1"), 0);
               this.__assertEq("ut_u6b_nextday_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u6b_nextday_now_task_1", ugd.getNowUnionTaskID(), 1);
               this.__assertEq("ut_u6b_nextday_task1_reset", ugd.GetUnionTaskByID(1), "1:0:0");
               Game.timeDate.getSaveDate.inData_byObj(origSD);

               // U7 unionTask 正常全完成但 unionTaskGeted 处于未来时间异常
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = futureTs + "_0";
               ut.Init();
               this.__assertEq("ut_u7_btn_prize_disabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);
               this.__assertTrue("ut_u7_title_has_system_time", (ubox["txt_title"] as TextField).text.indexOf("系统时间") >= 0);
               this.__assertTrue("ut_u7_title_not_all_done", (ubox["txt_title"] as TextField).text.indexOf("今日公会任务已经全部完成") < 0);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u7_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u7_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u7_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u7_no_justice2_badge", this.__propCount("justice2_badge"), 0);

               // U8 跨午夜次日正常重置后可正常领取新一日总奖励（不丢失新记录、不卡死旧记录）
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd.unionTaskGeted = yesterdayTs + "_1";
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ut.Init();
               this.__assertEq("ut_u8_btn_prize_enabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, true);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u8_superalloyStone_plus5", this.__propCount("superalloyStone"), 5);
               this.__assertEq("ut_u8_achieve_card_1_plus20", this.__propCount("achieve_card_1"), 20);
               this.__assertEq("ut_u8_GCoin_card_2_plus20", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u8_justice2_badge_plus20", this.__propCount("justice2_badge"), 20);
               this.__assertEq("ut_u8_over_geted_1", ugd.GetUnionTaskGeted(), 1);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u8_reclaim_superalloyStone_same", this.__propCount("superalloyStone"), 5);
               this.__assertEq("ut_u8_reclaim_achieve_card_1_same", this.__propCount("achieve_card_1"), 20);
               this.__assertEq("ut_u8_reclaim_GCoin_card_2_same", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u8_reclaim_justice2_badge_same", this.__propCount("justice2_badge"), 20);
               this.__assertEq("ut_u8_reclaim_geted_still1", ugd.GetUnionTaskGeted(), 1);

               // U9 背包已满（0 空位、无同类可堆叠道具）：拦截发奖，不发部分奖励，不登记已领取
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum);
               this.__assertEq("ut_u9_bag_surplus_0", Game.gameData.propsItems.getSurplus(), 0);
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u9a_full_no_GCoin_card_1", this.__propCount("GCoin_card_1"), 0);
               this.__assertEq("ut_u9a_full_no_exp_card_1", this.__propCount("exp_card_1"), 0);
               this.__assertEq("ut_u9a_full_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u9a_full_task1_unclaimed", ugd.GetUnionTaskByID(1), "1:80:0");
               this.__assertEq("ut_u9a_full_len_unchanged", Game.gameData.propsItems.arr.length, Game.gameData.propsItems.bagMaxNum);

               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u9b_full_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u9b_full_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u9b_full_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u9b_full_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u9b_full_over_unclaimed", ugd.GetUnionTaskGeted(), 0);
               this.__assertEq("ut_u9b_full_len_unchanged", Game.gameData.propsItems.arr.length, Game.gameData.propsItems.bagMaxNum);

               // U10 部分空位测试（空位不足 -> 0 部分发奖且不登记；叠加已有可堆叠后空位刚好够 -> 完整发放）
               // U10a: 总奖励需 4 槽，背包仅剩 2 空位 -> 拦截且 0 部分发放
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum - 2);
               this.__assertEq("ut_u10a_surplus_2", Game.gameData.propsItems.getSurplus(), 2);
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u10a_no_superalloyStone", this.__propCount("superalloyStone"), 0);
               this.__assertEq("ut_u10a_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u10a_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u10a_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u10a_over_unclaimed", ugd.GetUnionTaskGeted(), 0);
               this.__assertEq("ut_u10a_surplus_still_2", Game.gameData.propsItems.getSurplus(), 2);

               // U10b: 总奖励已有 1 种可堆叠（superalloyStone x3），还需 3 新槽，但只剩 2 空位 -> 仍拦截且已有道具数量不变
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               Game.gameData.propsItems.addItems("superalloyStone", 3);
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum - 2);
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u10b_existing_stone_unchanged", this.__propCount("superalloyStone"), 3);
               this.__assertEq("ut_u10b_no_achieve_card_1", this.__propCount("achieve_card_1"), 0);
               this.__assertEq("ut_u10b_no_GCoin_card_2", this.__propCount("GCoin_card_2"), 0);
               this.__assertEq("ut_u10b_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u10b_over_unclaimed", ugd.GetUnionTaskGeted(), 0);

               // U10c: 总奖励已有 2 种可堆叠（superalloyStone x3, achieve_card_1 x4），只需 2 新槽，剩 2 空位 -> 刚好够，完整发放！
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               Game.gameData.propsItems.addItems("superalloyStone", 3);
               Game.gameData.propsItems.addItems("achieve_card_1", 4);
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum - 2);
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u10c_stone_8", this.__propCount("superalloyStone"), 8);
               this.__assertEq("ut_u10c_achieve_24", this.__propCount("achieve_card_1"), 24);
               this.__assertEq("ut_u10c_gcoin2_20", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u10c_badge_20", this.__propCount("justice2_badge"), 20);
               this.__assertEq("ut_u10c_over_claimed_1", ugd.GetUnionTaskGeted(), 1);
               this.__assertEq("ut_u10c_bag_full_now", Game.gameData.propsItems.getSurplus(), 0);

               // U10d: 单项任务需 3 槽，背包仅剩 2 空位 -> 拦截且 0 部分发放、未标记完成
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum - 2);
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u10d_no_GCoin_card_1", this.__propCount("GCoin_card_1"), 0);
               this.__assertEq("ut_u10d_no_exp_card_1", this.__propCount("exp_card_1"), 0);
               this.__assertEq("ut_u10d_no_justice2_badge", this.__propCount("justice2_badge"), 0);
               this.__assertEq("ut_u10d_task1_unclaimed", ugd.GetUnionTaskByID(1), "1:80:0");

               // U11 背包 0 空位但本次奖励全部可堆叠到已有道具 -> 成功发放且数量精确叠加
               // U11a: 单项任务全可堆叠
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               Game.gameData.propsItems.addItems("GCoin_card_1", 2);
               Game.gameData.propsItems.addItems("exp_card_1", 3);
               Game.gameData.propsItems.addItems("justice2_badge", 4);
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum);
               this.__assertEq("ut_u11a_surplus_0", Game.gameData.propsItems.getSurplus(), 0);
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u11a_gcoin1_7", this.__propCount("GCoin_card_1"), 7);
               this.__assertEq("ut_u11a_exp1_5", this.__propCount("exp_card_1"), 5);
               this.__assertEq("ut_u11a_badge_6", this.__propCount("justice2_badge"), 6);
               this.__assertEq("ut_u11a_task1_claimed", ugd.GetUnionTaskByID(1), "1:80:2");
               this.__assertEq("ut_u11a_len_stays_max", Game.gameData.propsItems.arr.length, Game.gameData.propsItems.bagMaxNum);

               // U11b: 总奖励全可堆叠
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               Game.gameData.propsItems.addItems("superalloyStone", 1);
               Game.gameData.propsItems.addItems("achieve_card_1", 2);
               Game.gameData.propsItems.addItems("GCoin_card_2", 3);
               Game.gameData.propsItems.addItems("justice2_badge", 4);
               this.__fillPropsBag(Game.gameData.propsItems, Game.gameData.propsItems.bagMaxNum);
               this.__assertEq("ut_u11b_surplus_0", Game.gameData.propsItems.getSurplus(), 0);
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u11b_stone_6", this.__propCount("superalloyStone"), 6);
               this.__assertEq("ut_u11b_achieve_22", this.__propCount("achieve_card_1"), 22);
               this.__assertEq("ut_u11b_gcoin2_23", this.__propCount("GCoin_card_2"), 23);
               this.__assertEq("ut_u11b_badge_24", this.__propCount("justice2_badge"), 24);
               this.__assertEq("ut_u11b_over_claimed_1", ugd.GetUnionTaskGeted(), 1);
               this.__assertEq("ut_u11b_len_stays_max", Game.gameData.propsItems.arr.length, Game.gameData.propsItems.bagMaxNum);

               // U12 保存后重新读档（真实 AMF ByteArray 序列化 + GiftData.inData_byObj 反序列化）防重复领奖测试
               // U12a: 单项任务领完 -> 保存读档 -> 防重领
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd.unionTask = todayTs + "_1:80:0|2:0:0|3:0:0|4:0:0|5:0:0|6:0:0|7:0:0|8:0:0|9:0:0|10:0:0";
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               var ba1:ByteArray = new ByteArray();
               ba1.writeObject({
                  oneYuanB: false,
                  saveDataVersion: 1.15,
                  unlock_arr: [],
                  unionTask: ugd.unionTask,
                  unionTaskGeted: ugd.unionTaskGeted
               });
               ba1.position = 0;
               var reloaded1:GiftData = new GiftData();
               reloaded1.inData_byObj(ba1.readObject());
               Game.gameData.giftData = reloaded1;
               ut.Init();
               this.__assertEq("ut_u12a_reload_task1_claimed", reloaded1.GetUnionTaskByID(1), "1:80:2");
               this.__assertEq("ut_u12a_reload_now_task2", reloaded1.getNowUnionTaskID(), 2);
               this.__assertEq("ut_u12a_reload_tryClaim1_false", reloaded1.tryClaimUnionTask(1, 80), false);
               (ubox["btn_over"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u12a_reload_gcoin1_still_5", this.__propCount("GCoin_card_1"), 5);
               this.__assertEq("ut_u12a_reload_exp1_still_2", this.__propCount("exp_card_1"), 2);
               this.__assertEq("ut_u12a_reload_badge_still_2", this.__propCount("justice2_badge"), 2);

               // U12b: 总奖励领完 -> 保存读档 -> 防重领
               Game.gameData.propsItems = new GoodsItemsDataGroup();
               ugd = new GiftData();
               Game.gameData.giftData = ugd;
               ugd.unionTask = todayTs + "_" + all10DonePayload;
               ugd.unionTaskGeted = "";
               ut.Init();
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               var ba2:ByteArray = new ByteArray();
               ba2.writeObject({
                  oneYuanB: false,
                  saveDataVersion: 1.15,
                  unlock_arr: [],
                  unionTask: ugd.unionTask,
                  unionTaskGeted: ugd.unionTaskGeted
               });
               ba2.position = 0;
               var reloaded2:GiftData = new GiftData();
               reloaded2.inData_byObj(ba2.readObject());
               Game.gameData.giftData = reloaded2;
               ut.Init();
               this.__assertEq("ut_u12b_reload_geted_1", reloaded2.GetUnionTaskGeted(), 1);
               this.__assertEq("ut_u12b_reload_btn_disabled", (ubox["btn_getprize"] as SimpleButton).mouseEnabled, false);
               (ubox["btn_getprize"] as SimpleButton).dispatchEvent(new MouseEvent(MouseEvent.CLICK));
               this.__assertEq("ut_u12b_reload_stone_still_5", this.__propCount("superalloyStone"), 5);
               this.__assertEq("ut_u12b_reload_achieve_still_20", this.__propCount("achieve_card_1"), 20);
               this.__assertEq("ut_u12b_reload_gcoin2_still_20", this.__propCount("GCoin_card_2"), 20);
               this.__assertEq("ut_u12b_reload_badge_still_20", this.__propCount("justice2_badge"), 20);
            }
            finally
            {
               Game.timeDate.getSaveDate.inData_byObj(origSD);
               Game.gameData.giftData = origGD;
               Game.gameData.propsItems = origProps;
               Game.uiGroup.unionUI.IsHasUnion = origHasUnion;
               if(ut != null)
               {
                  ut.Release();
               }
               if(ubox != null)
               {
                  ubox.gotoAndStop(1);
               }
            }

            // ========== 2. Level_0 Prologue Modified Plan B Tests ==========
            // Save original Game.gameData refs and restore after testing
            var origLevel:int = Game.gameData.level;
            var origLockNum:int = Game.gameData.newLevelData.p1.lockNum;
            var origScoreObj:Object = Game.gameData.newLevelData.scoreObj;
            var origModPro:Boolean = Game.gameData.modUnlockPrologue;
            var origModAll:Boolean = Game.gameData.modUnlockAll;
            var origModPass:Boolean = Game.gameData.modAllLevelsPassed;
            var origSkills:Array = Game.gameData.playerData.getFullSkillArr().concat();
            var origArms:ArmsItemsDataGroup = Game.gameData.armsItems;
            var origSubs:ArmsItemsDataGroup = Game.gameData.subItems;

            // Scenario 1: Novice LV.3 (level=2), skills [0,0,0,0,0], no fireFairy, mid-exit & re-enter
            this.__makeFreshGroups();
            Game.gameData.level = 2;
            Game.gameData.newLevelData.p1.lockNum = 1;
            Game.gameData.newLevelData.scoreObj = {};
            Game.gameData.modUnlockPrologue = false;
            Game.gameData.modUnlockAll = false;
            Game.gameData.modAllLevelsPassed = false;
            Game.gameData.playerData.setFullSkillArr([0,0,0,0,0]);
            var lv:Level_0 = new Level_0();
            var isReplay1:Boolean = lv.__testCheckReplay();
            this.__assertEq("lv0_s1_lv3_notReplay", isReplay1, false);
            lv.__testSetReplay(isReplay1);
            lv.__testSkillShow();
            var sk1:Array = Game.gameData.playerData.getFullSkillArr();
            this.__assertEq("lv0_s1_skills_activated", sk1.join(","), "1,1,1,0,0");
            lv.__testGetItms();
            this.__assertEq("lv0_s1_fireFairy_count", this.__countFamily(Game.gameData.armsItems, "fireFairy"), 1);
            this.__assertTrue("lv0_s1_fireFairy_in_slot1", Game.gameData.armsItems.getEquipBySite(1) != null && Game.gameData.armsItems.getEquipBySite(1).getID() == "fireFairy");

            // Scenario 3: Already got fireFairy_lv1, exits / dies & restarts before clearing
            var lv3:Level_0 = new Level_0();
            var isReplay3:Boolean = lv3.__testCheckReplay();
            lv3.__testSetReplay(isReplay3);
            this.__assertEq("lv0_s3_stillNotReplay", isReplay3, false);
            lv3.__testGetItms();
            this.__assertEq("lv0_s3_noDuplicate_fireFairy", this.__countFamily(Game.gameData.armsItems, "fireFairy"), 1);
            this.__assertEq("lv0_s3_beforeExit_noElec", this.__countFamily(Game.gameData.subItems, "elecGun"), 0);
            lv3.__testGrantExitWeapon();
            this.__assertEq("lv0_s3_afterExit_elecCount", this.__countFamily(Game.gameData.subItems, "elecGun"), 1);
            this.__assertTrue("lv0_s3_elec_in_slot0", Game.gameData.subItems.getEquipBySite(0) != null && Game.gameData.subItems.getEquipBySite(0).getID() == "elecGun");
            // Calling exit weapon grant again does not duplicate elecGun
            lv3.__testGrantExitWeapon();
            this.__assertEq("lv0_s3_noDuplicate_elecGun", this.__countFamily(Game.gameData.subItems, "elecGun"), 1);

            // Scenario 2: Novice LV.3 with skills already [3,2,1,4,5], no fireFairy, death-restart
            this.__makeFreshGroups();
            Game.gameData.level = 2;
            Game.gameData.newLevelData.p1.lockNum = 1;
            Game.gameData.newLevelData.scoreObj = {};
            Game.gameData.playerData.setFullSkillArr([3,2,1,4,5]);
            var lv2:Level_0 = new Level_0();
            lv2.__testSetReplay(lv2.__testCheckReplay());
            this.__assertEq("lv0_s2_lv3_notReplay", lv2.__testGetReplay(), false);
            lv2.__testSkillShow();
            this.__assertEq("lv0_s2_skills_notDowngraded", Game.gameData.playerData.getFullSkillArr().join(","), "3,2,1,4,5");
            lv2.__testGetItms();
            this.__assertEq("lv0_s2_fireFairy_granted", this.__countFamily(Game.gameData.armsItems, "fireFairy"), 1);

            // Scenario 4: Already-cleared player who SOLD both fireFairy & elecGun replays prologue
            this.__makeFreshGroups();
            Game.gameData.level = 10;
            Game.gameData.newLevelData.p1.lockNum = 5;
            Game.gameData.newLevelData.scoreObj = { p1_0_0: 3 };
            var lv4:Level_0 = new Level_0();
            lv4.__testSetReplay(lv4.__testCheckReplay());
            this.__assertEq("lv0_s4_cleared_isReplay", lv4.__testGetReplay(), true);
            lv4.__testGetItms();
            lv4.__testGrantExitWeapon();
            this.__assertEq("lv0_s4_sold_fireFairy_notRegranted", this.__countFamily(Game.gameData.armsItems, "fireFairy"), 0);
            this.__assertEq("lv0_s4_sold_elecGun_notRegranted", this.__countFamily(Game.gameData.subItems, "elecGun"), 0);

            // Scenario 5a: Enhanced fireFairy in non-default slot 3 + other enhanced weapon in slot 1 + enhanced elecGun in slot 2 + FULL bag
            this.__makeFreshGroups();
            Game.gameData.level = 2;
            Game.gameData.newLevelData.p1.lockNum = 1;
            Game.gameData.newLevelData.scoreObj = {};
            var otherW:ArmsItemsData = Game.gameData.armsItems.addItems("soya_lv1");
            otherW.strengLevel = 12;
            Game.gameData.armsItems.bag_to_equip(otherW.site, 1);
            var enhFire:ArmsItemsData = Game.gameData.armsItems.addItems("fireFairy_lv1");
            enhFire.strengLevel = 9;
            var enhFireId:String = enhFire.id;
            Game.gameData.armsItems.bag_to_equip(enhFire.site, 3);
            var enhElec:ArmsItemsData = Game.gameData.subItems.addItems("elecGun_lv1");
            enhElec.strengLevel = 7;
            var enhElecId:String = enhElec.id;
            Game.gameData.subItems.bag_to_equip(enhElec.site, 2);
            while(Game.gameData.armsItems.arr.length < Game.gameData.armsItems.bagMaxNum)
            {
               Game.gameData.armsItems.addItems("soya_lv1");
            }
            var lv5:Level_0 = new Level_0();
            lv5.__testSetReplay(false);
            lv5.__testGetItms();
            lv5.__testGrantExitWeapon();
            this.__assertEq("lv0_s5a_fireCount_stays1", this.__countFamily(Game.gameData.armsItems, "fireFairy"), 1);
            this.__assertEq("lv0_s5a_enhFire_site3_intact", Game.gameData.armsItems.getEquipBySite(3).id, enhFireId);
            this.__assertEq("lv0_s5a_enhFire_streng9_intact", Game.gameData.armsItems.getEquipBySite(3).strengLevel, 9);
            this.__assertEq("lv0_s5a_slot1_other_streng12_intact", Game.gameData.armsItems.getEquipBySite(1).strengLevel, 12);
            this.__assertEq("lv0_s5a_bag_stays72", Game.gameData.armsItems.arr.length, 72);
            this.__assertEq("lv0_s5a_elecCount_stays1", this.__countFamily(Game.gameData.subItems, "elecGun"), 1);
            this.__assertEq("lv0_s5a_enhElec_site2_id_intact", Game.gameData.subItems.getEquipBySite(2).id, enhElecId);
            this.__assertEq("lv0_s5a_enhElec_site2_streng7_intact", Game.gameData.subItems.getEquipBySite(2).strengLevel, 7);

            // Scenario 5b: Full bag WITHOUT fireFairy/elecGun -> addItems returns null, ZERO existing items deleted
            this.__makeFreshGroups();
            while(Game.gameData.armsItems.arr.length < Game.gameData.armsItems.bagMaxNum)
            {
               Game.gameData.armsItems.addItems("soya_lv1");
            }
            while(Game.gameData.subItems.arr.length < Game.gameData.subItems.bagMaxNum)
            {
               Game.gameData.subItems.addItems("elecGun_lv1");
            }
            // Replace subItems with non-elec full bag (use snake_lv1)
            Game.gameData.subItems = new ArmsItemsDataGroup();
            while(Game.gameData.subItems.arr.length < Game.gameData.subItems.bagMaxNum)
            {
               Game.gameData.subItems.addItems("snake_lv1");
            }
            var bagFirstId:String = ArmsItemsData(Game.gameData.armsItems.arr[0]).id;
            var subFirstId:String = ArmsItemsData(Game.gameData.subItems.arr[0]).id;
            var lv5b:Level_0 = new Level_0();
            lv5b.__testSetReplay(false);
            lv5b.__testGetItms();
            lv5b.__testGrantExitWeapon();
            this.__assertEq("lv0_s5b_fullBag_arms_noDelete", Game.gameData.armsItems.arr.length, 72);
            this.__assertEq("lv0_s5b_fullBag_arms_firstIntact", ArmsItemsData(Game.gameData.armsItems.arr[0]).id, bagFirstId);
            this.__assertEq("lv0_s5b_fullBag_subs_noDelete", Game.gameData.subItems.arr.length, 72);
            this.__assertEq("lv0_s5b_fullBag_subs_firstIntact", ArmsItemsData(Game.gameData.subItems.arr[0]).id, subFirstId);

            // Softlock recovery: magic_cube == null AND gundam == null both trigger scheduleFinaleSequence
            var lvSoft:Level_0 = new Level_0();
            lvSoft.__testClearGundamAndCube();
            lvSoft.__testGundamShow();
            this.__assertEq("lv0_softlock_gundamNull_scheduled", lvSoft.__testIsFinaleScheduled(), true);
            lvSoft.__testFinishFinaleRecovery();
            this.__assertTrue("lv0_softlock_finishRecovery_noThrow", true);

            // Restore Game.gameData
            Game.gameData.level = origLevel;
            Game.gameData.newLevelData.p1.lockNum = origLockNum;
            Game.gameData.newLevelData.scoreObj = origScoreObj;
            Game.gameData.modUnlockPrologue = origModPro;
            Game.gameData.modUnlockAll = origModAll;
            Game.gameData.modAllLevelsPassed = origModPass;
            Game.gameData.playerData.setFullSkillArr(origSkills);
            Game.gameData.armsItems = origArms;
            Game.gameData.subItems = origSubs;

            // ========== 3. XTimer / FunGroup / DieDelayGroup Guard & Negative Fault-Injection Tests ==========
            // 3a. XTimer cancel + stopB + negative fault injection
            var xt:XTimer = new XTimer(1);
            var xtLog:Array = [];
            var xtCb2:Function = function():void { xtLog.push("cb2_should_not_run"); };
            var xtCb1:Function = function():void { xtLog.push("cb1"); xt.removeFun(xtCb2); };
            var xtCb3:Function = function():void { xtLog.push("cb3"); };
            xt.addFun(xtCb1);
            xt.addFun(xtCb2);
            xt.addFun(xtCb3);
            xt.FTimer();
            this.__assertEq("xt_cancel_sibling_skipped", xtLog.join(","), "cb1,cb3");

            var xt2:XTimer = new XTimer(1);
            var xt2Log:Array = [];
            xt2.addFun(function():void { xt2Log.push("stop"); xt2.stopB = true; });
            xt2.addFun(function():void { xt2Log.push("afterStop_bad"); });
            xt2.FTimer();
            this.__assertEq("xt_stopB_halts_immediately", xt2Log.join(","), "stop");

            var xtErr:XTimer = new XTimer(1);
            var xtAfterErr:Boolean = false;
            xtErr.addFun(function():void { throw new Error("INJECTED_XTIMER_ERR"); });
            xtErr.addFun(function():void { xtAfterErr = true; });
            xtErr.FTimer();
            this.__assertEq("xt_negInjection_continues_next", xtAfterErr, true);

            // 3b. FunGroup ClearAllFun + enabled=false + negative fault injection
            var fg:FunGroup = new FunGroup();
            var fgLog:Array = [];
            fg.addFun(function():void { fgLog.push("clear"); fg.ClearAllFun(); });
            fg.addFun(function():void { fgLog.push("afterClear_bad"); });
            fg.addOnceFun(function():void { fgLog.push("onceAfterClear_bad"); }, 0);
            fg.FTimer2();
            this.__assertEq("fg_clearAll_halts_immediately", fgLog.join(","), "clear");

            var fgDis:FunGroup = new FunGroup();
            var fgDisLog:Array = [];
            fgDis.addFun(function():void { fgDisLog.push("disable"); fgDis.enabled = false; });
            fgDis.addOnceFun(function():void { fgDisLog.push("onceAfterDisable_bad"); }, 0);
            fgDis.FTimer2();
            this.__assertEq("fg_disable_halts_immediately", fgDisLog.join(","), "disable");

            var fgErr:FunGroup = new FunGroup();
            var fgSecondOnceRan:Boolean = false;
            fgErr.addFun(function():void { throw new Error("INJECTED_FUNGROUP_LIST_ERR"); });
            fgErr.addOnceFun(function():void { throw new Error("INJECTED_FUNGROUP_ONCE_ERR"); }, 0);
            fgErr.addOnceFun(function():void { fgSecondOnceRan = true; }, 0);
            fgErr.FTimer2();
            fgErr.FTimer2();
            this.__assertEq("fg_negInjection_advances_onceQueue", fgSecondOnceRan, true);

            // 3c. DieDelayGroup remove-before-execute + null guards + negative fault injection
            var ddg:DieDelayGroup = new DieDelayGroup();
            ddg.addDialogue(null, null);
            ddg.addFisrtDialogue(null, null);
            ddg.flipToHero(null);
            var ddNull:DieDelay = new DieDelay();
            ddNull.lighting_mc = null;
            ddNull.tt = 0;
            ddNull.max_t = 10;
            ddg.arr.push(ddNull);
            ddg.pause();
            ddg.resume();
            ddg.arr.length = 0;
            // Expired DieDelay with bad target triggers bodyDie error ONCE and is removed BEFORE bodyDie -> zero duplicate settlement!
            var ddExp:DieDelay = new DieDelay();
            ddExp.tt = 99;
            ddExp.max_t = 1;
            ddExp.b0 = {};
            ddg.arr.push(ddExp);
            ddg.dieDelayTimer();
            this.__assertEq("ddg_expired_removed_before_bodyDie", ddg.arr.length, 0);
            // Second tick should NOT re-settle
            ddg.dieDelayTimer();
            this.__assertEq("ddg_no_duplicate_settlement", ddg.arr.length, 0);
         }
         catch(topErr:Error)
         {
            failures.push("TOP_LEVEL_ERR: " + String(topErr) + " | " + String(topErr.message) + " | " + String(topErr.getStackTrace()));
         }

         var resPairs:Array = [];
         for(var rk:String in results)
         {
            resPairs.push("\\"" + rk + "\\":" + (results[rk] ? "true" : "false"));
         }
         var failStrs:Array = [];
         for(var fi:int = 0; fi < failures.length; fi++)
         {
            failStrs.push("\\"" + String(failures[fi]).replace(/\\\\/g,"\\\\\\\\").replace(/"/g,"'").replace(/[\\r\\n]+/g," ") + "\\"");
         }
         trace("[MWT_PROLOGUE_HARNESS_DONE] {\\"ok\\":" + (failures.length == 0 ? "true" : "false") + ",\\"failures\\":[" + failStrs.join(",") + "],\\"results\\":{" + resPairs.join(",") + "}}");
      }
`;

  // Hook into ServerUI.InitSever() (runs at boot) via ENTER_FRAME once Game.gameData & Game.timeDate are ready
  patched = patched.replace(
    /      public function InitSever\(\) : void\r?\n      \{/,
    harnessCode + '\n      public function InitSever() : void\n      {\n         this.addEventListener(Event.ENTER_FRAME,this.__onHarnessEnterFrame);'
  );
  if (!patched.includes('__runPrologueNewyearHarness')) {
    throw new Error('Failed to inject temporary AVM2 test harness into temp ServerUI.as');
  }
  return patched;
}

function buildTempTestSwf() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mwt-prologue-avm2-'));
  const tmpInSwf = path.join(tmpDir, 'in.swf');
  const tmpSwf = path.join(tmpDir, 'game.swf');
  const tmpSrcDir = path.join(tmpDir, 'scripts');
  fs.copyFileSync(prodSwfPath, tmpInSwf);

  // 1. Temp-only ServerUI.as hosting the test harness
  const serverUiDst = path.join(tmpSrcDir, 'UI', 'server', 'ServerUI.as');
  fs.mkdirSync(path.dirname(serverUiDst), { recursive: true });
  const origServerSrc = fs.readFileSync(
    path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'UI', 'server', 'ServerUI.as'),
    'utf8'
  );
  fs.writeFileSync(serverUiDst, buildTempAvm2HarnessServerUI(origServerSrc), 'utf8');

  // 2. Temp-only public test accessors on temp Level_0.as (zero changes to production logic!)
  const level0Dst = path.join(tmpSrcDir, 'gameAll', 'level', 'Level_0.as');
  fs.mkdirSync(path.dirname(level0Dst), { recursive: true });
  const origLevel0 = fs.readFileSync(
    path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'gameAll', 'level', 'Level_0.as'),
    'utf8'
  );
  const level0Accessors = `
      public function __testCheckReplay() : Boolean { return this.checkReplayPrologue(); }
      public function __testSetReplay(v:Boolean) : void { this.replayMode = v; }
      public function __testGetReplay() : Boolean { return this.replayMode; }
      public function __testSkillShow() : void { this.skillShow(); }
      public function __testGetItms() : void { this.getItms(); }
      public function __testGrantExitWeapon() : void { this.grantPrologueExitWeapon(); }
      public function __testClearGundamAndCube() : void { this.gundam = null; this.magic_cube = null; this.finaleScheduled = false; }
      public function __testGundamShow() : void { this.gundamShow(); }
      public function __testIsFinaleScheduled() : Boolean { return this.finaleScheduled; }
      public function __testFinishFinaleRecovery() : void { this.finishFinaleRecovery(); }
   }
}`;
  const patchedLevel0 = origLevel0.replace(/\r?\n   \}\r?\n\}\s*$/, '\n' + level0Accessors + '\n');
  if (!patchedLevel0.includes('__testCheckReplay')) {
    throw new Error('Failed to append temp test accessors to temp Level_0.as');
  }
  fs.writeFileSync(level0Dst, patchedLevel0, 'utf8');

  // 3. Temp-only timezone accessor on temp GiftData.as (for checkIsCheat timezone verification)
  const giftDst = path.join(tmpSrcDir, 'gameAll', 'data', 'GiftData.as');
  fs.mkdirSync(path.dirname(giftDst), { recursive: true });
  const origGift = fs.readFileSync(
    path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'gameAll', 'data', 'GiftData.as'),
    'utf8'
  );
  const giftAccessors = `
      public function __testGetInitTz() : Number { return this._initTimeZone; }
      public function __testSetInitTz(v:Number) : void { this._initTimeZone = v; }
   }
}`;
  const patchedGift = origGift.replace(/\r?\n   \}\r?\n\}\s*$/, '\n' + giftAccessors + '\n');
  if (!patchedGift.includes('__testGetInitTz')) {
    throw new Error('Failed to append temp timezone accessor to temp GiftData.as');
  }
  fs.writeFileSync(giftDst, patchedGift, 'utf8');

  const ffdecCli = path.join(repoRoot, 'tools', 'packaging', 'ffdec', 'ffdec-cli.exe');
  const ffdecOut = execFileSync(ffdecCli, ['-onerror', 'abort', '-importScript', tmpInSwf, tmpSwf, tmpSrcDir], {
    cwd: tmpDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!fs.existsSync(tmpSwf)) {
    throw new Error('FFDec temp harness did not output game.swf:\n' + ffdecOut);
  }
  return { tmpDir, tmpSwf };
}

async function runProdDualModeCheck(context, { mode, url, shotPrefix }) {
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const text = msg.text();
    if (msg.type() === 'error') consoleErrors.push(text);
    if (CAUGHT_ERROR_RE.test(text)) caughtErrors.push({ type: msg.type(), text });
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(
      () => window.__mwtState && window.__mwtState.started === true && window.__mwtState.frames >= 15 && window.__mwtSaveManager,
      null,
      { timeout: 60000 }
    );

    // Import isolated synthetic save containing null/cross-year/corrupt GiftData + LV.3 un-cleared prologue
    const lastYearTs = Date.now() - 365 * 86400 * 1000;
    const todayTs = Date.now() - 5000;
    const baseBytes = await encodeMinimalTestSaveV2([
      { index: 2, name: '序章回归测试', level: 2, money: 500, gold: 100 },
    ]);
    const decoded = await decodeSaveContainer(baseBytes);
    const slotData = decoded.root.localSlots[2].data;
    slotData.newLevelData = { p1: { lockNum: 1 }, p2: { lockNum: 0 }, scoreObj: {} };
    slotData.giftData = {
      ...(slotData.giftData || {}),
      turntableflag: null,
      snowyuanshiflag: `${lastYearTs}_5`,
      unionTask: `${todayTs}_1:5:2|bad|2:3:1|3:0|99:1:1`,
      starShoped: `${lastYearTs}_1:3`,
      prize51_2: '7:4',
      unionFightPrize: 'rewardA|',
    };
    const synBytes = await encodeSavePayload(decoded.root);

    const importOk = await page.evaluate(async (arr) => {
      const bytes = new Uint8Array(arr);
      await window.__mwtSaveManager.importBytes(bytes, { reason: 'prologue-regression-synthetic' });
      const exported = await window.__mwtSaveManager.getPrimaryBytes();
      return exported && exported.length === bytes.length;
    }, Array.from(synBytes));

    await page.waitForTimeout(1200);
    const shotPath = path.join(outDir, `${shotPrefix}-title.png`);
    await page.screenshot({ path: shotPath, fullPage: true });

    const state = await page.evaluate(() => ({
      mode: window.__mwtState?.mode,
      frames: window.__mwtState?.frames,
      missing: window.__mwtState?.missing || [],
      errors: window.__mwtState?.errors || [],
    }));

    return {
      ok:
        importOk &&
        state.mode === mode &&
        state.frames >= 15 &&
        state.missing.length === 0 &&
        state.errors.length === 0 &&
        pageErrors.length === 0 &&
        consoleErrors.length === 0 &&
        caughtErrors.length === 0,
      mode,
      importOk,
      state,
      pageErrors,
      consoleErrors,
      caughtErrors,
      caughtErrorCount: caughtErrors.length,
      screenshot: shotPath,
    };
  } finally {
    if (!page.isClosed()) await page.close().catch(() => {});
  }
}

async function runAvm2HarnessCheck(context) {
  const prodHashBefore = sha256File(prodSwfPath);
  const { tmpDir, tmpSwf } = buildTempTestSwf();
  const { server, url } = await startStaticServer(webDir, tmpSwf);
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  let harnessPayload = null;

  let allLogCount = 0;
  const sampleLogs = [];
  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const text = msg.text();
    allLogCount++;
    if (sampleLogs.length < 40) sampleLogs.push(`[${msg.type()}] ${text.slice(0, 160)}`);
    if (text.includes('MWT_HARNESS') || text.includes('MWT_PROLOGUE') || text.includes('MWT_CAUGHT_ERROR')) {
      console.log('[avm2-console]', text.slice(0, 300));
    }
    if (msg.type() === 'error') consoleErrors.push(text);
    if (CAUGHT_ERROR_RE.test(text)) {
      caughtErrors.push({ type: msg.type(), text });
    }
    const marker = '[MWT_PROLOGUE_HARNESS_DONE] ';
    const idx = text.indexOf(marker);
    if (idx >= 0) {
      try {
        harnessPayload = JSON.parse(text.slice(idx + marker.length));
      } catch (e) {
        harnessPayload = { ok: false, parseError: String(e), raw: text };
      }
    }
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const deadline = Date.now() + 25000;
    while (!harnessPayload && Date.now() < deadline) {
      await page.waitForTimeout(150);
    }
    const framesAtHarnessDone = await page.evaluate(() => Number(window.__mwtState?.frames || 0));
    await page.waitForTimeout(1200);
    const framesAfterInjection = await page.evaluate(() => Number(window.__mwtState?.frames || 0));
    const framesDeltaAfterInjection = framesAfterInjection - framesAtHarnessDone;
    const prodHashAfter = sha256File(prodSwfPath);

    const expectedMatchers = [
      { key: 'xtimer', re: /\[MWT_CAUGHT_ERROR\]\[XTimer\].*INJECTED_XTIMER_ERR/, expected: 1 },
      { key: 'funGroupList', re: /\[MWT_CAUGHT_ERROR\]\[FunGroup\].*INJECTED_FUNGROUP_LIST_ERR/, expected: 2 },
      { key: 'funGroupOnce', re: /\[MWT_CAUGHT_ERROR\]\[FunGroup\].*INJECTED_FUNGROUP_ONCE_ERR/, expected: 1 },
      { key: 'dieDelayBodyDie', re: /\[MWT_CAUGHT_ERROR\]\[DieDelayGroup\]\s*bodyDie 异常:/, expected: 1 },
    ];
    const countsByType = { xtimer: 0, funGroupList: 0, funGroupOnce: 0, dieDelayBodyDie: 0 };
    const unexpectedCaughtErrors = [];
    for (const entry of caughtErrors) {
      const matched = expectedMatchers.find(m => m.re.test(entry.text));
      if (matched) {
        countsByType[matched.key] += 1;
      } else {
        unexpectedCaughtErrors.push(entry);
      }
    }
    const exactCountsMatch =
      countsByType.xtimer === 1 &&
      countsByType.funGroupList === 2 &&
      countsByType.funGroupOnce === 1 &&
      countsByType.dieDelayBodyDie === 1 &&
      unexpectedCaughtErrors.length === 0 &&
      caughtErrors.length === 5;
    const mainLoopGrowingAfterInjection = framesAtHarnessDone >= 1 && framesDeltaAfterInjection >= 15;
    const checkCount = harnessPayload?.results ? Object.keys(harnessPayload.results).length : 0;
    const passedCount = harnessPayload?.results ? Object.values(harnessPayload.results).filter(Boolean).length : 0;

    return {
      ok:
        Boolean(harnessPayload?.ok) &&
        pageErrors.length === 0 &&
        consoleErrors.length === 0 &&
        mainLoopGrowingAfterInjection &&
        prodHashBefore === prodHashAfter &&
        exactCountsMatch,
      prodSwfUntouched: prodHashBefore === prodHashAfter,
      prodSwfSha256: prodHashAfter,
      framesAtHarnessDone,
      framesAfterInjection,
      framesDeltaAfterInjection,
      mainLoopGrowingAfterInjection,
      as3Assertions: {
        total: checkCount,
        passed: passedCount,
        failures: harnessPayload?.failures || (harnessPayload ? [] : ['Harness timed out without emitting [MWT_PROLOGUE_HARNESS_DONE]']),
        results: harnessPayload?.results || {},
      },
      negativeFaultInjection: {
        caughtErrorCount: caughtErrors.length,
        expectedTotal: 5,
        countsByType,
        expectedByType: { xtimer: 1, funGroupList: 2, funGroupOnce: 1, dieDelayBodyDie: 1 },
        unexpectedCaughtErrors,
        exactCountsMatch,
        samples: caughtErrors,
      },
      pageErrors,
      consoleErrors,
      allLogCount,
      sampleLogs,
    };
  } finally {
    if (!page.isClosed()) await page.close().catch(() => {});
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections?.();
    });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const executablePath = findBrowser();
  const playwright = await loadPlaywright();
  const chromium = playwright.chromium || playwright.default?.chromium;
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const report = {
    ok: false,
    verifiedAt: new Date().toISOString(),
    browser: executablePath,
    prodSwfSha256: sha256File(prodSwfPath),
    prodMulti: null,
    prodSingle: null,
    avm2BehavioralAndNegativeSuite: null,
  };

  try {
    // 1. Production Multi-file E2E
    const multiSrv = await startStaticServer(webDir);
    try {
      report.prodMulti = await runProdDualModeCheck(context, {
        mode: 'multi',
        url: multiSrv.url,
        shotPrefix: 'prod-multi',
      });
    } finally {
      await new Promise(resolve => {
        multiSrv.server.close(resolve);
        multiSrv.server.closeAllConnections?.();
      });
    }

    // 2. Production Single-file E2E
    report.prodSingle = await runProdDualModeCheck(context, {
      mode: 'single',
      url: pathToFileURL(singleFile).href,
      shotPrefix: 'prod-single',
    });

    // 3. Isolated Temp-SWF Real-AVM2 Behavioral + Negative Fault-Injection Suite
    report.avm2BehavioralAndNegativeSuite = await runAvm2HarnessCheck(context);

    report.ok = Boolean(
      report.prodMulti?.ok &&
      report.prodSingle?.ok &&
      report.avm2BehavioralAndNegativeSuite?.ok
    );
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify({
    ok: report.ok,
    prodSwfSha256: report.prodSwfSha256,
    prodMulti: {
      ok: report.prodMulti?.ok,
      frames: report.prodMulti?.state?.frames,
      pageErrors: report.prodMulti?.pageErrors?.length,
      consoleErrors: report.prodMulti?.consoleErrors?.length,
      caughtErrorCount: report.prodMulti?.caughtErrorCount,
    },
    prodSingle: {
      ok: report.prodSingle?.ok,
      frames: report.prodSingle?.state?.frames,
      pageErrors: report.prodSingle?.pageErrors?.length,
      consoleErrors: report.prodSingle?.consoleErrors?.length,
      caughtErrorCount: report.prodSingle?.caughtErrorCount,
    },
    avm2Suite: {
      ok: report.avm2BehavioralAndNegativeSuite?.ok,
      prodSwfUntouched: report.avm2BehavioralAndNegativeSuite?.prodSwfUntouched,
      assertions: `${report.avm2BehavioralAndNegativeSuite?.as3Assertions?.passed}/${report.avm2BehavioralAndNegativeSuite?.as3Assertions?.total}`,
      failures: report.avm2BehavioralAndNegativeSuite?.as3Assertions?.failures,
      negativeCaughtErrorCount: report.avm2BehavioralAndNegativeSuite?.negativeFaultInjection?.caughtErrorCount,
    },
    reportFile,
  }, null, 2));

  if (!report.ok) process.exitCode = 1;
}

main().catch(err => {
  console.error('[verify-prologue-newyear] 未捕获异常：', err?.stack || err);
  process.exitCode = 1;
});
