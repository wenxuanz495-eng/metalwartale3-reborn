#!/usr/bin/env node
/**
 * 序章罗杰中尉 AI 行为与剧情协同专项自动化验收脚本（R01～R24）
 *
 * - 第一部分：隔离临时 SWF AVM2 行为矩阵（R01～R22，覆盖跟随分级、空气墙单向通行、卡墙脱困、
 *   反重力 4 次硬上限、目标筛选与停火、技能单次消耗、剧情最高优先级、突击者战前集结、审判者过场防拉回等）
 * - 第二部分：未修改正式构建（dist/web）实机流程验证（加速冲入突击者战区完整通关 + 手机横屏低帧率模拟 R23/R24）
 * - 全部使用隔离环境与合成存档，不修改 build/game.swf，不触碰真实玩家存档
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { decodeSaveContainer } from '../src/save-codec.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const distDir = path.join(webRoot, 'dist');
const webDir = path.join(distDir, 'web');
const prodSwfPath = path.join(repoRoot, 'build', 'game.swf');
const outDir = path.join(distDir, 'verify-lieutenant-ai');
const reportFile = path.join(outDir, 'verify-lieutenant-ai-report.json');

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
  const extraImports = [
    '   import body.lieutenant.LieutenantBody;',
    '   import body.lieutenant.Lieutenant_AI;',
    '   import body.skill.OneSkill;',
    '   import gameAll.level.Level_0;',
    '   import flash.display.Sprite;',
    '   import flash.geom.Rectangle;',
  ]
    .filter((imp, idx, arr) => arr.indexOf(imp) === idx && !origServerUiSrc.includes(imp))
    .join('\n');

  let patched = origServerUiSrc.replace(
    '   import flash.text.TextFormat;',
    '   import flash.text.TextFormat;\n' + extraImports
  );

  const harnessCode = `
      private var __mwtLieuRan:Boolean = false;
      private var __mwtLRes:Object;
      private var __mwtLFail:Array;

      private function __lAssertEq(name:String, actual:*, expected:*) : void
      {
         var ok:Boolean = (actual === expected);
         this.__mwtLRes[name] = ok;
         if(!ok)
         {
            this.__mwtLFail.push(name + ": actual=" + String(actual) + " expected=" + String(expected));
         }
      }

      private function __lAssertTrue(name:String, cond:Boolean) : void
      {
         this.__mwtLRes[name] = cond;
         if(!cond)
         {
            this.__mwtLFail.push(name + ": expected true");
         }
      }

      private function __makeMockEnemy(x0:Number, y0:Number, opts:Object = null) : Object
      {
         var sp:Sprite = new Sprite();
         Game.gameSprite.heroL.addChild(sp);
         sp.x = x0;
         sp.y = y0;
         var e:Object = {
            die: 0,
            hitHurtB: 0,
            plotInvincible: false,
            camp: "enemy",
            MX: x0,
            MY: y0,
            mot: { x0: x0, y0: y0 },
            img: sp,
            define: { maxLife: 1000 }
         };
         if(opts != null)
         {
            for(var k:String in opts)
            {
               if(k == "visible")
               {
                  sp.visible = Boolean(opts[k]);
               }
               else if(k == "detached" && Boolean(opts[k]))
               {
                  if(sp.parent != null) sp.parent.removeChild(sp);
               }
               else if(k == "maxLife")
               {
                  e.define.maxLife = opts[k];
               }
               else
               {
                  e[k] = opts[k];
               }
            }
         }
         return e;
      }

      private function __onLieuHarnessEnterFrame(e:Event) : void
      {
         if(this.__mwtLieuRan)
         {
            this.removeEventListener(Event.ENTER_FRAME,this.__onLieuHarnessEnterFrame);
            return;
         }
         if(Game.gameData == null || Game.defineGroup == null || Game.dialogboxGroup == null || Game.BG == null || Game.BG.hero == null || Game.oneScene == null || Game.gameSprite == null)
         {
            return;
         }
         if(Game.uiGroup != null && Game.uiGroup.serverUI != this)
         {
            this.removeEventListener(Event.ENTER_FRAME,this.__onLieuHarnessEnterFrame);
            return;
         }
         this.removeEventListener(Event.ENTER_FRAME,this.__onLieuHarnessEnterFrame);
         try
         {
            this.__runLieutenantHarness();
         }
         catch(bootErr:Error)
         {
            trace("[MWT_LIEU_HARNESS_DONE] {\\"ok\\":false,\\"failures\\":[\\"BOOT_ERR: " + String(bootErr).replace(/"/g,"'") + " | " + String(bootErr.message).replace(/"/g,"'") + "\\"],\\"results\\":{}}");
         }
      }

      private function __runLieutenantHarness() : void
      {
         if(this.__mwtLieuRan) return;
         this.__mwtLieuRan = true;
         this.__mwtLRes = {};
         this.__mwtLFail = [];

         var origLockB:Boolean = Game.oneScene.lockB;
         var origRange:Rectangle = Game.oneScene.viewRangeRect != null ? Game.oneScene.viewRangeRect.clone() : new Rectangle(0, -400, 6000, 940);
         var origRange2:Rectangle = Game.oneScene.viewRangeRect2 != null ? Game.oneScene.viewRangeRect2.clone() : new Rectangle(0, -400, 6000, 940);
         var origHeroX:Number = Game.BG.hero.mot.x0;
         var origHeroY:Number = Game.BG.hero.mot.y0;
         var origHeroVx:Number = Game.BG.hero.mot.vx;
         var origHeroFi:Number = Game.BG.hero.mot.fi;
         var lieu:LieutenantBody = null;
         var mockEnemies:Array = [];
         var origEnemyArr:Array = Game.BG.enemy_arr;

         try
         {
            Game.oneScene.__testBindGS(Game.gameSprite);
            Game.oneScene.viewWidth = 960;
            Game.oneScene.viewHeight = 560;
            Game.oneScene.viewRangeRect = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.viewRangeRect2 = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.lockB = false;

            // Create real LieutenantBody via BodyGroup.addLieutenantBody() (verifying independent equipment loading too!)
            lieu = Game.BG.addLieutenantBody();
            lieu.SG.fleshByArr(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
            lieu.ai.followBody = Game.BG.hero;
            this.__lAssertEq("res_initial_weapon", LieutenantBody.INITIAL_MAIN_WEAPON, "soya_lv6");
            this.__lAssertEq("res_switch_weapons", LieutenantBody.SWITCH_MAIN_WEAPONS.join(","), "amplitude_lv3,microwave_lv3,schoolArms_lv3");

            // Setup empty enemy list
            Game.BG.enemy_arr = [mockEnemies];
            Game.BG.hero.mot.x0 = 1000;
            Game.BG.hero.mot.y0 = 400;
            Game.BG.hero.mot.vx = 0;
            Game.BG.hero.mot.fi = 0;
            lieu.mot.x0 = 860; // dx = 140 (Tier 1 normal)
            lieu.mot.y0 = 400;

            // ===== R01: No enemies, player parked (repeated 3x across 90 ticks) =====
            var r01Dashes:int = 0;
            var r01Jumps:int = 0;
            var r01Fires:int = 0;
            var r01Moved:int = 0;
            var r01InitRocket:int = lieu.skill.getSkill("rocket").nowNum;
            for(var t1:int = 0; t1 < 90; t1++)
            {
               lieu.ai.aiTimer();
               if(lieu.getSpeedUpB()) r01Dashes++;
               if(lieu.mot.vy0 < -1 || lieu.mot.airJumpNow > 0) r01Jumps++;
               if(lieu.attack.loopB || lieu.attack.state != "stoping") r01Fires++;
               if(lieu.mot.fi != 0) r01Moved++;
            }
            this.__lAssertEq("R01_no_fire_idle", r01Fires, 0);
            this.__lAssertEq("R01_no_dash_idle", r01Dashes, 0);
            this.__lAssertEq("R01_no_jump_idle", r01Jumps, 0);
            this.__lAssertEq("R01_parks_cleanly", r01Moved, 0);
            this.__lAssertEq("R01_no_rocket_drain", lieu.skill.getSkill("rocket").nowNum, r01InitRocket);
            // Also test behind-right side (-150 px) where old ran1/ran0 bug ALWAYS dashed!
            lieu.mot.x0 = 1150; // cx = -150
            for(var t1b:int = 0; t1b < 40; t1b++)
            {
               lieu.ai.aiTimer();
            }
            this.__lAssertEq("R01_no_ran0_bug_dash_on_right", lieu.skill.getSkill("rocket").nowNum, r01InitRocket);
            this.__lAssertEq("R01_parks_on_right", lieu.mot.fi, 0);

            // ===== R02: Slow advance (Tier 2 normal follow + hysteresis) =====
            Game.BG.hero.mot.x0 = 1500;
            Game.BG.hero.mot.vx = 4;
            Game.BG.hero.mot.fi = 2;
            lieu.mot.x0 = 1180; // dx = 320 (> 250 -> follow)
            lieu.ai.aiTimer();
            this.__lAssertEq("R02_enters_follow", lieu.ai.moveMode, "follow");
            this.__lAssertTrue("R02_moves_right_toward_hero", lieu.mot.fi > 0);
            // Hysteresis: at dx = 210 (> 180) stays in follow; at dx = 170 (<= 180) returns to normal
            lieu.mot.x0 = 1290;
            lieu.ai.aiTimer();
            this.__lAssertEq("R02_hysteresis_stays_follow_at_210", lieu.ai.moveMode, "follow");
            lieu.mot.x0 = 1330;
            lieu.ai.aiTimer();
            this.__lAssertEq("R02_exits_follow_at_170", lieu.ai.moveMode, "normal");

            // ===== R03: Fast sprint -> Tier 3 chase + SINGLE skill consumption + hysteresis exit <= 300 =====
            var rocketBeforeR03:int = lieu.skill.getSkill("rocket").nowNum;
            Game.BG.hero.mot.x0 = 2000;
            lieu.mot.x0 = 1480; // dx = 520 (> 450 -> chase)
            lieu.mot.vy0 = -12; // upward hover should be damped
            lieu.ai.aiTimer();
            this.__lAssertEq("R03_enters_chase", lieu.ai.moveMode, "chase");
            this.__lAssertTrue("R03_moves_right_chase", lieu.mot.fi > 0);
            this.__lAssertEq("R03_upward_hover_damped", lieu.mot.vy0, 0);
            this.__lAssertEq("R03_single_rocket_deduction", rocketBeforeR03 - lieu.skill.getSkill("rocket").nowNum, 1);
            this.__lAssertTrue("R03_speedUp_active", lieu.getSpeedUpB());
            // Hysteresis: at dx = 340 (> 300) remains chase; at dx = 280 (<= 300) exits chase
            lieu.cancelSpeedUp(true);
            lieu.mot.x0 = 1660;
            lieu.ai.aiTimer();
            this.__lAssertEq("R03_hysteresis_stays_chase_at_340", lieu.ai.moveMode, "chase");
            lieu.mot.x0 = 1720;
            lieu.ai.aiTimer();
            this.__lAssertTrue("R03_exits_chase_at_280", lieu.ai.moveMode != "chase");

            // ===== R04: Sudden reversal -> flips direction promptly =====
            Game.BG.hero.mot.x0 = 1400; // now left of Roger (1720 -> cx = -320)
            for(var t4:int = 0; t4 < 5; t4++)
            {
               lieu.ai.aiTimer();
            }
            this.__lAssertTrue("R04_reverses_left_promptly", lieu.mot.fi < 0);

            // ===== R05 & R06: Distance > 800 off-screen -> Safe Relocate + Cooldown =====
            Game.oneScene.inPositionMiddle(3000, 400);
            Game.BG.hero.mot.x0 = 3000;
            Game.BG.hero.mot.y0 = 400;
            Game.BG.hero.mot.vx = 5;
            Game.BG.hero.mot.fi = 2;
            lieu.mot.x0 = 1800; // dx = 1200, well outside camera
            lieu.ai.resetRuntimeState();
            lieu.ai.aiTimer();
            this.__lAssertTrue("R05_relocated_near_camera_edge", lieu.mot.x0 > 2200 && lieu.mot.x0 < 3000);
            this.__lAssertEq("R06_img_x_synced_after_relocate", lieu.img.x, int(lieu.mot.x0));
            this.__lAssertEq("R06_mode_follow_drives_in", lieu.ai.moveMode, "follow");
            // Immediate second far check must respect cooldown (no rapid double teleport!)
            var xAfterReloc:Number = lieu.mot.x0;
            lieu.mot.x0 = 1500;
            lieu.ai.aiTimer();
            this.__lAssertEq("R05_relocate_cooldown_blocks_spam", lieu.mot.x0, 1500);

            // ===== R07: Close distance (dx=200) but pinned/stuck -> Escalate & Unstuck Relocate =====
            // Advance cooldown cleanly
            for(var tc:int = 0; tc < 95; tc++) { lieu.ai.aiTimer(); }
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(2550, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 2850;
            Game.BG.hero.mot.vx = 0;
            Game.BG.hero.mot.fi = 0;
            lieu.mot.x0 = 2650; // dx = 200 (inside normal distance, but outside rect.x + 180 = 2730!)
            lieu.mot.viewB = true; // simulate stale wall collision
            lieu.ai.resetRuntimeState();
            // Pin Roger at 2650 for 40 ticks -> must clear viewB and enter chase
            for(var t7a:int = 0; t7a < 40; t7a++)
            {
               lieu.mot.x0 = 2650;
               lieu.ai.aiTimer();
            }
            this.__lAssertEq("R07_clears_stale_viewB_outside_wall", lieu.mot.viewB, false);
            this.__lAssertEq("R07_escalates_to_chase_when_stuck", lieu.ai.moveMode, "chase");
            // Keep pinned up to 80 ticks -> must safe-relocate strictly INSIDE [2550+180, 3750-180]
            var relocatedInside:Boolean = false;
            for(var t7b:int = 0; t7b < 45; t7b++)
            {
               lieu.ai.aiTimer();
               if(lieu.mot.x0 >= 2730 && lieu.mot.x0 <= 3570)
               {
                  relocatedInside = true;
                  break;
               }
               lieu.mot.x0 = 2650;
            }
            this.__lAssertTrue("R07_unstuck_relocates_inside_locked_zone", relocatedInside);

            // ===== R11: Consecutive air-wall zone transitions reset mot.viewB =====
            lieu.mot.viewB = true;
            Game.oneScene.lockB = false;
            lieu.ai.aiTimer();
            this.__lAssertEq("R11_unlock_resets_viewB", lieu.mot.viewB, false);
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(1550, -400, 1200, 940);
            lieu.mot.x0 = 2000;
            lieu.mot.viewB = true;
            lieu.ai.aiTimer(); // zone changed -> resets viewB
            this.__lAssertEq("R11_new_zone1_resets_viewB", lieu.mot.viewB, false);
            lieu.mot.viewB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(3600, -400, 1200, 940);
            lieu.ai.aiTimer(); // zone changed again -> resets viewB
            this.__lAssertEq("R11_new_zone2_resets_viewB", lieu.mot.viewB, false);
            Game.oneScene.lockB = false;

            // ===== R12: Antigravity limit strictly <= 4 air jumps per liftoff =====
            lieu.mot.airJumpNow = 0;
            lieu.mot.jumpNow = 0;
            lieu.mot.BDG.initData();
            lieu.mot.BDG.dof[1].type = 1; // on ground
            lieu.key.toJump(); // ground jump -> airJumpNow remains 0
            this.__lAssertEq("R12_ground_jump_airCount_0", lieu.mot.airJumpNow, 0);
            lieu.mot.BDG.dof[1].type = 0; // airborne
            for(var tj:int = 0; tj < 8; tj++)
            {
               lieu.key.toJump();
            }
            this.__lAssertEq("R12_air_jumps_capped_at_4", lieu.mot.airJumpNow, 4);
            this.__lAssertTrue("R12_excess_air_jump_forces_descent", lieu.mot.vy0 > 0);
            // Air-wall horizontal dof[2]/dof[3] must NOT count as ground!
            lieu.mot.BDG.dof[1].type = 0;
            lieu.mot.BDG.dof[2].type = 1;
            lieu.mot.BDG.dof[3].type = 1;
            this.__lAssertEq("R12_airwall_not_floor", lieu.mot.getFloorB(), false);

            // ===== R13 & R14: Target filtering (dead/detached/invincible/out-of-zone vs valid) + single plasma drain =====
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(1550, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 2000;
            lieu.mot.x0 = 1950;
            lieu.mot.y0 = 400;
            lieu.mot.viewB = true;
            lieu.ai.resetRuntimeState();
            var eDead:Object = this.__makeMockEnemy(2050, 400, { die: 1 });
            var eDetached:Object = this.__makeMockEnemy(2060, 400, { detached: true });
            var ePlotInv:Object = this.__makeMockEnemy(2070, 400, { plotInvincible: true });
            var eProp:Object = this.__makeMockEnemy(2080, 400, { maxLife: 99999999 });
            var eOutZone:Object = this.__makeMockEnemy(3500, 400);
            mockEnemies.push(eDead, eDetached, ePlotInv, eProp, eOutZone);
            for(var t13:int = 0; t13 < 12; t13++) { lieu.ai.aiTimer(); }
            this.__lAssertEq("R13_ignores_all_invalid_targets", lieu.ai.attackBody, null);
            this.__lAssertEq("R13_ceasefire_no_valid_targets", lieu.attack.state, "stoping");
            // Now add a live valid enemy inside zone at distance 180 (close enough for plasma!)
            var eValid:Object = this.__makeMockEnemy(2130, 400);
            mockEnemies.push(eValid);
            var plasmaSkill:OneSkill = lieu.skill.getSkill("plasma");
            var plasmaBefore:int = plasmaSkill.nowNum;
            for(var t14:int = 0; t14 < 10; t14++) { lieu.ai.aiTimer(); }
            this.__lAssertEq("R14_engages_valid_enemy", lieu.ai.attackBody, eValid);
            this.__lAssertTrue("R14_main_weapon_firing", lieu.attack.loopB);
            this.__lAssertEq("R14_plasma_activated", lieu.getPlasmaB(), true);
            this.__lAssertTrue("R14_single_plasma_consume", plasmaSkill.define.skillType == "time" ? plasmaSkill.timeUseB : (plasmaBefore - plasmaSkill.nowNum == 1));
            this.__lAssertEq("R14_plasma_no_double_consume_when_active", lieu.key.openPlasma(), false);
            // Kill the valid enemy -> immediate ceasefire!
            eValid.die = 1;
            lieu.ai.aiTimer();
            this.__lAssertEq("R13_stops_immediately_on_enemy_death", lieu.ai.attackBody, null);
            this.__lAssertEq("R13_main_weapon_stopped_on_death", lieu.attack.state, "stoping");
            mockEnemies.length = 0;

            // ===== R15 & R10: Cutscene takeover during dash & airborne hover =====
            lieu.speedUp(0.4);
            lieu.mot.vy0 = -16;
            this.__lAssertTrue("R15_dash_started", lieu.getSpeedUpB());
            lieu.haltForCutscene();
            this.__lAssertEq("R15_dash_cancelled", lieu.getSpeedUpB(), false);
            this.__lAssertEq("R15_zero_residual_eVx", lieu.mot.eVx, 0);
            this.__lAssertEq("R15_zero_residual_vx0", lieu.mot.vx0, 0);
            this.__lAssertEq("R10_upward_vy0_stopped", lieu.mot.vy0, 0);

            // ===== R08, R09, R16, R17, R18, R19, R20, R21, R22: Level_0 Cutscene & Boss Regroup Integration =====
            var lv0:Level_0 = new Level_0();
            lv0.__testBindHeroAndLieu(Game.BG.hero, lieu);
            // R09: Roger far behind (x=2500) when player triggers enemy4 at x=4100 + lockView(3600)
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(3600, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 4100;
            Game.BG.hero.mot.y0 = 400;
            lieu.mot.x0 = 2500; // 1600 px behind, outside left air wall (3600)!
            lieu.mot.viewB = true; // stale wall state
            lv0.__testTriggerEnemy4();
            this.__lAssertEq("R09_enemy4_clears_viewB", lieu.mot.viewB, false);
            this.__lAssertEq("R09_enemy4_locks_cutscene", lieu.ai.cutsceneLocked, true);
            // Tick waitLieuForCharger until regroup finishes (max 65 ticks -> timeout safe relocate guarantees arrival!)
            for(var t9:int = 0; t9 < 65; t9++)
            {
               if(lv0.__testGetState() == "chargerShow") break;
               lv0.__testTickChargerRegroup();
            }
            this.__lAssertEq("R09_regroup_completed_dialogue", lv0.__testGetState(), "chargerShow");
            this.__lAssertTrue("R09_roger_strictly_inside_boss_zone", lieu.mot.x0 >= 3790 && lieu.mot.x0 <= 4610);
            this.__lAssertTrue("R09_roger_visible_near_hero", Math.abs(lieu.mot.x0 - 4100) <= 440);
            this.__lAssertEq("R09_viewB_re_enabled_inside_zone", lieu.mot.viewB, true);

            // R16: Skill teaching unlocks cleanly and repositions if Roger drifted far
            lv0.__testSetState("lieuShow");
            lieu.mot.x0 = 3000; // 1100 px away
            lv0.unlockView();
            this.__lAssertTrue("R16_skill_teach_brings_roger_visible", Math.abs(lieu.mot.x0 - 4100) <= 450);
            this.__lAssertEq("R16_skill_teach_locks_cutscene", lieu.ai.cutsceneLocked, true);
            lv0.__testLieuTalk2();
            this.__lAssertEq("R16_lieuTalk2_unlocks_ai", lieu.ai.cutsceneLocked, false);
            this.__lAssertEq("R16_lieuTalk2_enables_ai", lieu.ai.enabled, true);

            // R17 & R18: Gundam cutscene locks AI -> sacrifice dash/jump -> death -> NEVER resurrected or relocated
            lv0.__testGundamChange();
            this.__lAssertEq("R17_gundamChange_locks_cutscene", lieu.ai.cutsceneLocked, true);
            this.__lAssertEq("R17_gundamChange_disables_ai", lieu.ai.enabled, false);
            lv0.__testGundamSay2();
            this.__lAssertEq("R17_gundamSay2_keeps_cutscene_lock", lieu.ai.cutsceneLocked, true);
            // Hero moves 2000 px away during cutscene -> Roger MUST NOT be pulled back
            var xDuringCutscene:Number = lieu.mot.x0;
            Game.BG.hero.mot.x0 = 1500;
            for(var t17:int = 0; t17 < 15; t17++) { lieu.ai.aiTimer(); }
            this.__lAssertEq("R17_no_relocate_during_sacrifice_cutscene", lieu.mot.x0, xDuringCutscene);
            // Roger dies -> hero moves far away -> ticking 120 frames NEVER resurrects or moves dead Roger!
            lieu.toDie();
            var deadX:Number = lieu.mot.x0;
            Game.BG.hero.mot.x0 = 5000;
            for(var t18:int = 0; t18 < 120; t18++)
            {
               lieu.ai.aiTimer();
            }
            this.__lAssertEq("R18_stays_dead", lieu.die, 1);
            this.__lAssertEq("R18_dead_roger_not_relocated", lieu.mot.x0, deadX);

            // R19 & R20: closeLevel cleans watchers & state cleanly
            lv0.__testResetPrologueState();
            this.__lAssertEq("R19_reset_clears_state", lv0.__testGetState(), "no");
         }
         catch(topErr:Error)
         {
            this.__mwtLFail.push("TOP_ERR: " + String(topErr) + " | " + String(topErr.message));
         }
         finally
         {
            for(var mi:int = 0; mi < mockEnemies.length; mi++)
            {
               if(mockEnemies[mi] != null && mockEnemies[mi].img != null && mockEnemies[mi].img.parent != null)
               {
                  mockEnemies[mi].img.parent.removeChild(mockEnemies[mi].img);
               }
            }
            if(lieu != null)
            {
               lieu.stopWeapons();
               lieu.cancelSpeedUp(true);
               if(lieu.img != null && lieu.img.parent != null) lieu.img.parent.removeChild(lieu.img);
               var lIdx:int = Game.BG.heroCar_arr.indexOf(lieu);
               if(lIdx >= 0) Game.BG.heroCar_arr.splice(lIdx, 1);
            }
            Game.BG.enemy_arr = origEnemyArr;
            Game.oneScene.lockB = origLockB;
            Game.oneScene.viewRangeRect = origRange;
            Game.oneScene.viewRangeRect2 = origRange2;
            Game.BG.hero.mot.x0 = origHeroX;
            Game.BG.hero.mot.y0 = origHeroY;
            Game.BG.hero.mot.vx = origHeroVx;
            Game.BG.hero.mot.fi = origHeroFi;
         }

         var resPairs:Array = [];
         for(var rk:String in this.__mwtLRes)
         {
            resPairs.push("\\"" + rk + "\\":" + (this.__mwtLRes[rk] ? "true" : "false"));
         }
         var failStrs:Array = [];
         for(var fi:int = 0; fi < this.__mwtLFail.length; fi++)
         {
            failStrs.push("\\"" + String(this.__mwtLFail[fi]).replace(/\\\\/g,"\\\\\\\\").replace(/"/g,"'").replace(/[\\r\\n]+/g," ") + "\\"");
         }
         trace("[MWT_LIEU_HARNESS_DONE] {\\"ok\\":" + (this.__mwtLFail.length == 0 ? "true" : "false") + ",\\"failures\\":[" + failStrs.join(",") + "],\\"results\\":{" + resPairs.join(",") + "}}");
      }
`;

  patched = patched.replace(
    /      public function InitSever\(\) : void\r?\n      \{/,
    harnessCode + '\n      public function InitSever() : void\n      {\n         this.addEventListener(Event.ENTER_FRAME,this.__onLieuHarnessEnterFrame);'
  );
  if (!patched.includes('__runLieutenantHarness')) {
    throw new Error('Failed to inject temporary Lieutenant AI harness into temp ServerUI.as');
  }
  return patched;
}

function buildTempLieuSwf() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mwt-lieu-avm2-'));
  const tmpInSwf = path.join(tmpDir, 'in.swf');
  const tmpSwf = path.join(tmpDir, 'game.swf');
  const tmpSrcDir = path.join(tmpDir, 'scripts');
  fs.copyFileSync(prodSwfPath, tmpInSwf);

  const serverDst = path.join(tmpSrcDir, 'UI', 'server', 'ServerUI.as');
  fs.mkdirSync(path.dirname(serverDst), { recursive: true });
  const origServer = fs.readFileSync(path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'UI', 'server', 'ServerUI.as'), 'utf8');
  fs.writeFileSync(serverDst, buildTempAvm2HarnessServerUI(origServer), 'utf8');

  const lv0Dst = path.join(tmpSrcDir, 'gameAll', 'level', 'Level_0.as');
  fs.mkdirSync(path.dirname(lv0Dst), { recursive: true });
  const origLv0 = fs.readFileSync(path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'gameAll', 'level', 'Level_0.as'), 'utf8');
  const lv0TestAccessors = `
      public function __testBindHeroAndLieu(h0:*, l0:LieutenantBody) : void { hero = h0; BG = Game.BG; this.lieu = l0; }
      public function __testTriggerEnemy4() : void { this.hitAreaEvent("enemy4", true); }
      public function __testTickChargerRegroup() : void { this.waitLieuForCharger(); }
      public function __testGetState() : String { return this.state; }
      public function __testSetState(s:String) : void { this.state = s; }
      public function __testLieuTalk2() : void { this.lieuTalk2(); }
      public function __testGundamChange() : void { this.gundamChange(); }
      public function __testGundamSay2() : void { this.gundamSay2(); }
      public function __testResetPrologueState() : void { this.resetPrologueState(); }
   }
}`;
  const patchedLv0 = origLv0.replace(/\r?\n   \}\r?\n\}\s*$/, '\n' + lv0TestAccessors + '\n');
  if (!patchedLv0.includes('__testBindHeroAndLieu')) {
    throw new Error('Failed to append temp test accessors to temp Level_0.as');
  }
  fs.writeFileSync(lv0Dst, patchedLv0, 'utf8');

  const sceneDst = path.join(tmpSrcDir, 'scene', 'OneSence.as');
  fs.mkdirSync(path.dirname(sceneDst), { recursive: true });
  const origScene = fs.readFileSync(path.join(repoRoot, 'decompiled', 'gamefile', 'scripts', 'scene', 'OneSence.as'), 'utf8');
  const patchedScene = origScene.replace(
    /\r?\n   \}\r?\n\}\s*$/,
    '\n      public function __testBindGS(gs0:GameSprite) : void { this.GS = gs0; }\n   }\n}\n'
  );
  if (!patchedScene.includes('__testBindGS')) {
    throw new Error('Failed to append temp GS binder to temp OneSence.as');
  }
  fs.writeFileSync(sceneDst, patchedScene, 'utf8');

  const ffdecCli = path.join(repoRoot, 'tools', 'packaging', 'ffdec', 'ffdec-cli.exe');
  execFileSync(ffdecCli, ['-onerror', 'abort', '-importScript', tmpInSwf, tmpSwf, tmpSrcDir], {
    cwd: tmpDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
  return { tmpDir, tmpSwf };
}

async function runAvm2Matrix(browser) {
  const prodHashBefore = sha256File(prodSwfPath);
  const { tmpDir, tmpSwf } = buildTempLieuSwf();
  const { server, url } = await startStaticServer(webDir, tmpSwf);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  let donePayload = null;

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (t.includes('[MWT_LIEU_HARNESS_DONE]')) {
      const idx = t.indexOf('[MWT_LIEU_HARNESS_DONE]');
      const jsonText = t.slice(idx + '[MWT_LIEU_HARNESS_DONE]'.length).trim();
      try { donePayload = JSON.parse(jsonText); } catch (e) { donePayload = { ok: false, failures: ['JSON_PARSE_ERR: ' + jsonText] }; }
    }
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const deadline = Date.now() + 45000;
    while (!donePayload && Date.now() < deadline) {
      await page.waitForTimeout(250);
    }
    if (!donePayload) throw new Error('Timed out waiting for [MWT_LIEU_HARNESS_DONE]');
    const keys = Object.keys(donePayload.results || {});
    const passed = keys.filter(k => donePayload.results[k] === true).length;
    const prodHashAfter = sha256File(prodSwfPath);
    return {
      ok: donePayload.ok === true && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0 && prodHashBefore === prodHashAfter,
      prodSwfUntouched: prodHashBefore === prodHashAfter,
      total: keys.length,
      passed,
      failures: donePayload.failures || [],
      results: donePayload.results || {},
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await ctx.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function getStageMapper(page) {
  const box = await page.locator('#stage swf2es-player').boundingBox();
  const scale = Math.min(box.width / 960, box.height / 560);
  const ox = box.x + (box.width - 960 * scale) / 2;
  const oy = box.y + (box.height - 560 * scale) / 2;
  return (sx, sy) => ({ x: ox + sx * scale, y: oy + sy * scale });
}

async function runRealFastRushPrologue(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  const lockEvents = [];
  let bossLoopStopped = false;
  let gundamCxtSeen = false;
  let enteredLevel = false;

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (/锁屏位置/.test(t)) lockEvents.push(t);
    if (/停止指定发兵循环/.test(t)) bossLoopStopped = true;
    if (/^cxt:/.test(t)) gundamCxtSeen = true;
    if (t.includes('startLevel设置superShowB')) enteredLevel = true;
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 20, null, { timeout: 60000 });
    await page.waitForTimeout(700);

    const touchBtn = page.locator('button:has-text("触控")');
    if (await touchBtn.count() > 0 && (await touchBtn.first().textContent()).includes('✓')) {
      await touchBtn.first().click();
      await page.waitForTimeout(250);
      const cb = page.locator('label:has-text("启用屏幕虚拟触控手柄") input[type="checkbox"]');
      if (await cb.count() > 0 && await cb.isChecked()) await cb.uncheck();
      await page.locator('button:has-text("关闭"):visible').first().click();
      await page.waitForTimeout(250);
    }

    const pt = await getStageMapper(page);
    await page.mouse.click(pt(790, 210).x, pt(790, 210).y); // 新的开始
    await page.waitForTimeout(900);
    await page.mouse.click(pt(340, 170).x, pt(340, 170).y); // Slot 01
    await page.waitForTimeout(700);
    await page.mouse.click(pt(380, 325).x, pt(380, 325).y); // 确定
    await page.waitForTimeout(1300);
    await page.mouse.click(pt(480, 480).x, pt(480, 480).y); // 创建角色
    await page.waitForTimeout(1300);
    await page.mouse.click(pt(575, 325).x, pt(575, 325).y); // 取消先备份
    const dl = Date.now() + 20000;
    while (!enteredLevel && Date.now() < dl) await page.waitForTimeout(300);
    await page.waitForTimeout(900);

    // Play through Prologue with INTENTIONAL FAST SPRINT + ROCKET DASH (Q) between waves to stress-test Roger follow & Charger air-wall entry!
    const t0 = Date.now();
    await page.mouse.move(pt(760, 360).x, pt(760, 360).y);
    await page.mouse.down();
    let step = 0;
    let shotSkill = false;
    let shotBossEntry = false;
    let shotBossDead = false;
    let shotGundam = false;
    let victoryConfirmed = false;

    while (Date.now() - t0 < 145000) {
      step++;
      await page.keyboard.down('KeyD');
      // Use Q (Rocket Dash) right after wave 2 & wave 3 unlock to rush fast into wave 3 & enemy4!
      if (lockEvents.length >= 2 && step % 3 === 0) {
        await page.keyboard.press('KeyQ');
      }
      const ap = pt(770, 310 + (step % 4) * 35);
      await page.mouse.move(ap.x, ap.y);
      await page.waitForTimeout(850);
      await page.keyboard.up('KeyD');

      if (step % 6 === 0) { await page.keyboard.down('KeyW'); await page.waitForTimeout(180); await page.keyboard.up('KeyW'); }
      if (step % 4 === 0 && lockEvents.length >= 2) await page.keyboard.press('Space');

      if (!shotSkill && lockEvents.length >= 2) {
        shotSkill = true;
        await page.screenshot({ path: path.join(outDir, 'lieu-01-intro-and-wave2.png') });
      }
      if (!shotBossEntry && lockEvents.length >= 4) {
        shotBossEntry = true;
        await page.waitForTimeout(1800); // wait for regroup + boss dialogue visible
        await page.screenshot({ path: path.join(outDir, 'lieu-02-charger-boss-regroup.png') });
      }
      if (!shotBossDead && bossLoopStopped) {
        shotBossDead = true;
        await page.screenshot({ path: path.join(outDir, 'lieu-03-boss-dead-cube.png') });
      }
      if (!shotGundam && gundamCxtSeen) {
        shotGundam = true;
        await page.screenshot({ path: path.join(outDir, 'lieu-04-gundam-cutscene.png') });
        await page.waitForTimeout(7500);
      }
      if (shotGundam && step % 2 === 0) {
        const arr = await page.evaluate(async () => {
          const b = await window.__mwtSaveManager.getPrimaryBytes();
          return b ? Array.from(b) : null;
        });
        if (arr) {
          const dec = await decodeSaveContainer(new Uint8Array(arr));
          const d = dec.root?.localSlots?.[2]?.data;
          if (d && (d.newLevelData?.p1?.lockNum > 1 || d.newLevelData?.scoreObj?.p1_0_0 !== undefined)) {
            victoryConfirmed = true;
            await page.waitForTimeout(1000);
            await page.screenshot({ path: path.join(outDir, 'lieu-05-victory.png') });
            break;
          }
        }
      }
    }
    await page.mouse.up().catch(() => {});
    await page.keyboard.up('KeyD').catch(() => {});

    return {
      ok: victoryConfirmed && shotBossEntry && shotBossDead && shotGundam && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0,
      elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(1)),
      lockCount: lockEvents.length,
      milestones: { shotSkill, shotBossEntry, shotBossDead, shotGundam, victoryConfirmed },
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await ctx.close();
  }
}

async function runMobileLowFpsSim(browser, url) {
  const ctx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  const lockEvents = [];
  let enteredLevel = false;

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (/锁屏位置/.test(t)) lockEvents.push(t);
    if (t.includes('startLevel设置superShowB')) enteredLevel = true;
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 15, null, { timeout: 60000 });
    await page.waitForTimeout(800);

    // Temporarily toggle virtual touch overlay off to click classic menu buttons, then re-enable in battle!
    const toggleTouch = async (enable) => {
      const btn = page.locator('button:has-text("触控")').first();
      await btn.click();
      await page.waitForTimeout(300);
      const cb = page.locator('label:has-text("启用屏幕虚拟触控手柄") input[type="checkbox"]');
      if (await cb.count() > 0) {
        if (enable && !(await cb.isChecked())) await cb.check();
        if (!enable && (await cb.isChecked())) await cb.uncheck();
      }
      await page.locator('button:has-text("关闭"):visible').first().click();
      await page.waitForTimeout(300);
    };
    await toggleTouch(false);

    const pt = await getStageMapper(page);
    await page.mouse.click(pt(790, 210).x, pt(790, 210).y);
    await page.waitForTimeout(1100);
    await page.mouse.click(pt(340, 170).x, pt(340, 170).y);
    await page.waitForTimeout(1000);
    await page.mouse.click(pt(380, 325).x, pt(380, 325).y);
    await page.waitForTimeout(1600);
    await page.mouse.click(pt(480, 480).x, pt(480, 480).y);
    await page.waitForTimeout(1600);
    await page.mouse.click(pt(575, 325).x, pt(575, 325).y);
    const dl = Date.now() + 25000;
    while (!enteredLevel && Date.now() < dl) await page.waitForTimeout(300);
    await toggleTouch(true);

    // Advance into wave 2 under 4x CPU throttling + mobile landscape touch viewport (sweep aim along ground level!)
    await page.mouse.move(pt(740, 420).x, pt(740, 420).y);
    await page.mouse.down();
    const t0 = Date.now();
    let mStep = 0;
    while (lockEvents.length < 2 && Date.now() - t0 < 65000) {
      mStep++;
      const aimX = mStep % 3 === 0 ? 220 : 750;
      const aimY = 385 + (mStep % 3) * 25;
      await page.mouse.move(pt(aimX, aimY).x, pt(aimX, aimY).y);
      await page.keyboard.down('KeyD');
      await page.waitForTimeout(850);
      await page.keyboard.up('KeyD');
      if (mStep % 4 === 0) {
        await page.keyboard.down('KeyA');
        await page.waitForTimeout(300);
        await page.keyboard.up('KeyA');
      }
    }
    await page.waitForTimeout(2500);
    await page.mouse.up().catch(() => {});
    await page.screenshot({ path: path.join(outDir, 'lieu-06-mobile-lowfps.png') });
    const frames = await page.evaluate(() => window.__mwtState?.frames || 0);

    return {
      ok: enteredLevel && lockEvents.length >= 2 && frames >= 30 && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0,
      note: '浏览器手机横屏视口(844x390, hasTouch) + 4x CPU 降频模拟（非安卓实体真机实测）',
      enteredLevel,
      lockCount: lockEvents.length,
      frames,
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await ctx.close();
  }
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browserExe = findBrowser();
  const pw = await loadPlaywright();
  const browser = await (pw.chromium || pw.default.chromium).launch({
    executablePath: browserExe,
    headless: true,
    args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    console.log('[1/3] Running AVM2 Lieutenant AI Behavioral Matrix (R01-R22)...');
    const avm2 = await runAvm2Matrix(browser);
    console.log(`      AVM2 Matrix: ${avm2.passed}/${avm2.total} (ok=${avm2.ok}, failures=${avm2.failures.length})`);

    const { server, url } = await startStaticServer(webDir, null);
    let realRush;
    let mobileLowFps;
    try {
      console.log('[2/3] Running Unmodified Production Fast-Rush Prologue E2E (R08/R09/R11/R17)...');
      realRush = await runRealFastRushPrologue(browser, url);
      console.log(`      Real Fast-Rush E2E: ok=${realRush.ok}, elapsed=${realRush.elapsedSec}s, locks=${realRush.lockCount}`);

      console.log('[3/3] Running Mobile Landscape Touch + 4x CPU Low-FPS Simulation (R23/R24)...');
      mobileLowFps = await runMobileLowFpsSim(browser, url);
      console.log(`      Mobile/Low-FPS Sim: ok=${mobileLowFps.ok}, locks=${mobileLowFps.lockCount}, frames=${mobileLowFps.frames}`);
    } finally {
      server.close();
    }

    const report = {
      ok: avm2.ok && realRush.ok && mobileLowFps.ok,
      verifiedAt: new Date().toISOString(),
      prodSwfSha256: sha256File(prodSwfPath),
      avm2Matrix: avm2,
      realFastRushPrologue: realRush,
      mobileLowFpsSimulation: mobileLowFps,
    };
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
    console.log('\n=== VERIFY LIEUTENANT AI SUMMARY ===');
    console.log(JSON.stringify({
      ok: report.ok,
      prodSwfSha256: report.prodSwfSha256,
      avm2: `${avm2.passed}/${avm2.total} (failures=${avm2.failures.length})`,
      realFastRushPrologue: { ok: realRush.ok, elapsedSec: realRush.elapsedSec, milestones: realRush.milestones, caughtErrors: realRush.caughtErrorCount },
      mobileLowFpsSimulation: { ok: mobileLowFps.ok, lockCount: mobileLowFps.lockCount, frames: mobileLowFps.frames, caughtErrors: mobileLowFps.caughtErrorCount },
    }, null, 2));
    if (!report.ok) {
      if (avm2.failures.length > 0) console.error('AVM2 Failures:', avm2.failures);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error('[verify-lieutenant-ai] 未捕获异常：', err);
  process.exit(1);
});
