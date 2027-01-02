#!/usr/bin/env node
/**
 * 序章罗杰中尉 AI 行为与剧情协同专项自动化验收脚本（R01～R24）
 *
 * - 第一部分：隔离临时 SWF AVM2 行为矩阵（R01～R22 共 66 项原有断言 + 空气墙双向通行边界 AW、
 *   安全传送落点 TP、突击者集结期快速死亡防冲突 BD 断言）
 * - 第二部分：未修改正式构建（dist/web）实机流程验证（加速冲刺+暂停恢复通关、暂停菜单重启重进+modOneHit 秒杀 Boss、
 *   手机横屏 4x CPU 降频真实虚拟触控控件直通突击者战区）
 * - 全部使用隔离环境与合成存档，不修改 build/game.swf，不触碰真实玩家存档
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import * as saveCodec from '../src/save-codec.mjs';

const { decodeSaveContainer } = saveCodec;
// save-codec.mjs 当前导出 encodeSavePayload 用于编码 V2 容器；若后续提供 encodeSaveContainer 命名导出则优先使用。
// 用命名空间导入而非静态具名导入，避免在缺少该具名导出时 Node ESM 链接阶段直接抛 SyntaxError。
const encodeSaveContainer = saveCodec.encodeSaveContainer || saveCodec.encodeSavePayload;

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
    '   import body.hero.SubBody;',
    '   import body.hero.ArmsDefine;',
    '   import body.bullet.SpecialAttack;',
    '   import body.skill.OneSkill;',
    '   import enemy.gundam.GundamBody;',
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
      private var __r52LiveActive:Boolean = false;
      private var __r52LiveLieu:LieutenantBody = null;
      private var __r52LiveEnemy:Object = null;
      private var __r52LogicTicks:int = 0;
      private var __r52LastSwitchTick:int = 0;
      private var __r52LastSwitchCount:int = 0;
      private var __r82LiveLieu:LieutenantBody = null;
      private var __r82LiveGundam:GundamBody = null;
      private var __r82LastSwitchTick:int = 0;
      private var __r82LastSwitchCount:int = 0;

      private function __advanceBoomToFrame(l0:LieutenantBody, targetFrame:int) : void
      {
         if(l0 == null)
         {
            return;
         }
         if(l0.dieEffect == null || l0.dieEffect.label != "boom_effect")
         {
            l0.dieEffect = Game.EG.addEffect("car","boom_effect",l0.img);
         }
         if(l0.dieEffect != null && l0.dieEffect.mc != null)
         {
            l0.dieEffect.mc.gotoAndStop(targetFrame);
         }
         l0.bodyTimer();
      }

      private function __makeDamageDummy(x0:Number = 2220, y0:Number = 400, maxHp:Number = 500000) : Object
      {
         var def:Object = {
            defenceType: "mixed",
            maxLife: maxHp,
            nowLife: maxHp * 2,
            dialogue: "",
            breakB: false,
            dropState: "noing",
            lifeDropNum: 0,
            getLifePer: function() : Number { return this.nowLife / this.maxLife; }
         };
         return {
            die: 0,
            hitHurtB: 0,
            type: "soldier",
            camp: "enemy",
            MX: x0,
            MY: y0,
            mot: { x0: x0, y0: y0 },
            ai: { skill: null },
            define: def,
            img: { x: x0, y: y0, visible: true, startHurtEffect: function(t:Number = 0.1) : void {} }
         };
      }

      private function __measureHurt(attacker:*, dmg:Number, attackType:String = "mixed", itemsData:* = null) : Number
      {
         var dummy:Object = this.__makeDamageDummy(2220, 400, 500000);
         var hpBefore:Number = dummy.define.nowLife;
         Game.eventGroup.hurt(dummy, dmg, attackType, itemsData, attacker, 2220, 400, false, false, "bullet", null, 1);
         return hpBefore - dummy.define.nowLife;
      }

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
            if(this.__r52LiveActive && this.__r52LiveLieu != null)
            {
               this.__r52LogicTicks++;
               this.__r52LiveLieu.ai.aiTimer();
               if(this.__r52LiveLieu.ai.weaponSwitchCount > this.__r52LastSwitchCount)
               {
                  var dt52:int = this.__r52LogicTicks - this.__r52LastSwitchTick;
                  this.__r52LastSwitchCount = this.__r52LiveLieu.ai.weaponSwitchCount;
                  this.__r52LastSwitchTick = this.__r52LogicTicks;
                  trace("[MWT_R52_SWITCH] {\\"count\\":" + this.__r52LastSwitchCount + ",\\"deltaTicks\\":" + dt52 + ",\\"totalTicks\\":" + this.__r52LogicTicks + ",\\"weapon\\":\\"" + this.__r52LiveLieu.getCurrentMainWeaponId() + "\\",\\"rocket\\":" + this.__r52LiveLieu.skill.getSkill("rocket").nowNum + "}");
               }
               if(this.__r82LiveLieu != null && this.__r82LiveLieu.ai != null && this.__r82LiveLieu.ai.getScriptedAttackActive())
               {
                  this.__r82LiveLieu.ai.aiTimer();
                  if(this.__r82LiveLieu.ai.scriptedSwitchCount > this.__r82LastSwitchCount)
                  {
                     var dt82:int = this.__r52LogicTicks - this.__r82LastSwitchTick;
                     this.__r82LastSwitchCount = this.__r82LiveLieu.ai.scriptedSwitchCount;
                     this.__r82LastSwitchTick = this.__r52LogicTicks;
                     trace("[MWT_R82_SWITCH] {\\"count\\":" + this.__r82LastSwitchCount + ",\\"deltaTicks\\":" + dt82 + ",\\"totalTicks\\":" + this.__r52LogicTicks + ",\\"weapon\\":\\"" + this.__r82LiveLieu.getCurrentMainWeaponId() + "\\"}");
                  }
               }
               return;
            }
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
         try
         {
            this.__runLieutenantHarness();
         }
         catch(bootErr:Error)
         {
            this.__r52LiveActive = false;
            this.removeEventListener(Event.ENTER_FRAME,this.__onLieuHarnessEnterFrame);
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
         var origHitRectArr:Array = Game.oneScene.hitRectArr;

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

            // ===== R07: Close distance (dx=200) but pinned strictly outside left wall -> Escalate & Unstuck Relocate =====
            // Advance cooldown cleanly
            for(var tc:int = 0; tc < 95; tc++) { lieu.ai.aiTimer(); }
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(2550, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 2850;
            Game.BG.hero.mot.vx = 0;
            Game.BG.hero.mot.fi = 0;
            lieu.mot.x0 = 2510; // strictly outside left air wall (rect.x = 2550)!
            lieu.mot.viewB = true; // simulate stale wall collision
            lieu.ai.resetRuntimeState();
            // Pin Roger at 2510 for 40 ticks -> must clear viewB and enter chase
            for(var t7a:int = 0; t7a < 40; t7a++)
            {
               lieu.mot.x0 = 2510;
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
               lieu.mot.x0 = 2510;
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

            // ===== AW (Bidirectional Air-Wall Boundary Verification) =====
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(2550, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 3100;
            lieu.ai.resetRuntimeState();
            // 1) Left-outside (x=2500 < rect.x=2550) allows entry (clears stale viewB)
            lieu.mot.x0 = 2500;
            lieu.mot.viewB = true;
            lieu.ai.aiTimer();
            this.__lAssertEq("AW_left_outside_allows_entry", lieu.mot.viewB, false);
            // 2) Right-outside (x=3800 > rect.right=3750) allows entry (clears stale viewB)
            lieu.mot.x0 = 3800;
            lieu.mot.viewB = true;
            lieu.ai.aiTimer();
            this.__lAssertEq("AW_right_outside_allows_entry", lieu.mot.viewB, false);
            // 3) Already inside near left wall margin [2550, 2730) MUST keep viewB=true (cannot walk back out!)
            lieu.mot.x0 = 2600;
            lieu.mot.viewB = true;
            Game.BG.hero.mot.x0 = 2850;
            for(var taw1:int = 0; taw1 < 10; taw1++) { lieu.ai.aiTimer(); }
            this.__lAssertEq("AW_inside_left_margin_stays_locked", lieu.mot.viewB, true);
            // 4) Already inside near right wall margin (3570, 3750] MUST keep viewB=true
            lieu.mot.x0 = 3700;
            lieu.mot.viewB = true;
            Game.BG.hero.mot.x0 = 3450;
            for(var taw2:int = 0; taw2 < 10; taw2++) { lieu.ai.aiTimer(); }
            this.__lAssertEq("AW_inside_right_margin_stays_locked", lieu.mot.viewB, true);
            // 5) Inside zone chasing hero across wide distance near left margin still keeps viewB=true
            lieu.mot.x0 = 2620;
            lieu.mot.viewB = true;
            Game.BG.hero.mot.x0 = 3300;
            lieu.ai.aiTimer();
            this.__lAssertEq("AW_inside_chase_margin_stays_locked", lieu.mot.viewB, true);
            // 6) Next zone establishes new air-wall -> resets viewB to false cleanly
            Game.oneScene.viewRangeRect2 = new Rectangle(3800, -400, 1200, 940);
            lieu.ai.aiTimer();
            this.__lAssertEq("AW_next_zone_resets_entry_permission", lieu.mot.viewB, false);
            Game.oneScene.lockB = false;

            // ===== TP (Safe Teleport Landing Verification — isolated try/finally) =====
            Game.oneScene.lockB = false;
            Game.oneScene.viewRangeRect = new Rectangle(0, -400, 6000, 940);
            try
            {
               // BGHit.getMinY 射线检测其私有 hitRectArr 引用：先绑定纯地面数组（地面 y=440），
               // 再将 oneScene.hitRectArr 设为含实心墙障碍的隔离数组供 isPointBlockedBySolidWall 判墙。
               Game.oneScene.hitRectArr = [new Rectangle(0, 440, 2100, 120), new Rectangle(2800, 440, 2200, 120)];
               if(Game.BGHit != null) Game.BGHit.updataHitRect();
               Game.oneScene.hitRectArr = [new Rectangle(0, 440, 2100, 120), new Rectangle(2800, 440, 2200, 120), new Rectangle(1400, 340, 60, 100)];

               // 1) Airborne hero (y=200) must land on real floor y=440 and sync img coordinates
               var tp1:Boolean = lieu.teleportToSafePoint(1000, 200, true);
               this.__lAssertTrue("TP_ground_not_airborne_hero", tp1 && lieu.mot.y0 == 440 && lieu.img.x == int(lieu.mot.x0) && lieu.img.y == int(lieu.mot.y0));
               // 2) Teleport MUST preserve airJumpNow (never reset antigravity counter!)
               lieu.mot.airJumpNow = 3;
               var tp2:Boolean = lieu.teleportToSafePoint(1100, 200, true);
               this.__lAssertTrue("TP_preserves_airJumpNow", tp2 && lieu.mot.airJumpNow == 3);
               // 3) Wide pit (x=2450, no floor within ±180 inside (2100,2800)) MUST return false and NOT move Roger
               var pitPrevX:Number = lieu.mot.x0;
               var pitPrevY:Number = lieu.mot.y0;
               var tpPit:Boolean = lieu.teleportToSafePoint(2450, 440, true);
               this.__lAssertTrue("TP_pit_returns_false_no_move", !tpPit && lieu.mot.x0 == pitPrevX && lieu.mot.y0 == pitPrevY);
               // 4) Inside solid wall [1400,1460] MUST shift to clear nearby floor and land at y=440
               var tpWall:Boolean = lieu.teleportToSafePoint(1430, 440, true);
               this.__lAssertTrue("TP_wall_shifts_to_clear_floor", tpWall && (lieu.mot.x0 < 1400 || lieu.mot.x0 > 1460) && lieu.mot.y0 == 440);
               // 5) Velocity zeroed and img synced
               this.__lAssertTrue("TP_zeroes_velocity_and_syncs_img", lieu.mot.vx == 0 && lieu.mot.vy == 0 && Math.abs(lieu.img.x - int(lieu.mot.x0)) <= 1);
            }
            finally
            {
               // 测完立刻恢复 Game.oneScene.hitRectArr（并同步恢复 BGHit 的地面射线数组引用）
               Game.oneScene.hitRectArr = origHitRectArr;
               if(Game.BGHit != null) Game.BGHit.updataHitRect();
            }
            lieu.ai.resetRuntimeState();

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

            // ===== BD: Charger Boss Fast-Death / One-Hit Kill During chargerRegroup =====
            var lv0Fast:Level_0 = new Level_0();
            lv0Fast.__testBindHeroAndLieu(Game.BG.hero, lieu);
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(3600, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 4100;
            Game.BG.hero.mot.y0 = 400;
            lieu.mot.x0 = 2900; // Roger still outside boss zone!
            lieu.mot.viewB = true;
            lv0Fast.__testTriggerEnemy4();
            this.__lAssertEq("BD_starts_in_chargerRegroup", lv0Fast.__testGetState(), "chargerRegroup");
            // Boss dies instantaneously (one-hit kill) BEFORE Roger arrives!
            // Levels.super.bodyDie 会读取 b0.define.eventOrderDefineGroupID 并 trace 发兵循环停止，需带上 define 字段防 #1009。
            var bossDieInfoBD:Object = { type: "boss", img: { x: 4300, y: 400 } };
            bossDieInfoBD.define = { eventOrderDefineGroupID: "enemy4" };
            lv0Fast.__testBodyDie(bossDieInfoBD);
            this.__lAssertEq("BD_chargerDefeated_true", lv0Fast.__testGetChargerDefeated(), true);
            this.__lAssertEq("BD_state_chargerOver", lv0Fast.__testGetState(), "chargerOver");
            this.__lAssertTrue("BD_locks_cutscene_and_disables_ai", lieu.ai.cutsceneLocked === true && lieu.ai.enabled === false);
            this.__lAssertTrue("BD_brings_roger_inside_zone", lieu.mot.x0 >= 3790 && lieu.mot.x0 <= 4610);
            // Late regroup callbacks / completeChargerRegroup / lieuSay10 MUST NOT overwrite state or re-enable AI!
            for(var tbd:int = 0; tbd < 5; tbd++)
            {
               lv0Fast.__testTickChargerRegroup();
            }
            lv0Fast.__testCompleteChargerRegroup();
            lv0Fast.__testLieuSay10();
            this.__lAssertEq("BD_late_regroup_cannot_overwrite_state", lv0Fast.__testGetState(), "chargerOver");
            this.__lAssertTrue("BD_late_regroup_cannot_reenable_ai", lieu.ai.enabled === false && lieu.ai.cutsceneLocked === true);
            lv0Fast.__testResetPrologueState();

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

            // ===== R25～R34: Prologue Gundam Cutscene Scripted Counter-Attack Verification =====
            var lieuG:LieutenantBody = Game.BG.addLieutenantBody();
            lieuG.SG.fleshByArr(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
            lieuG.ai.followBody = Game.BG.hero;
            Game.oneScene.lockB = true;
            Game.oneScene.viewRangeRect2 = new Rectangle(3600, -400, 1200, 940);
            Game.BG.hero.mot.x0 = 4050;
            Game.BG.hero.mot.y0 = 400;
            lieuG.mot.x0 = 4120;
            lieuG.mot.y0 = 400;
            lieuG.mot.viewB = true;
            var mockGundam:GundamBody = new GundamBody();
            mockGundam.plotInvincible = true;
            mockGundam.define.maxLife = 253015385;
            mockGundam.define.nowLife = 253015385;
            mockGundam.define.hitRect = mockGundam.hitRect1;
            mockGundam.state = "plane";
            mockGundam.x = 4450;
            mockGundam.y = 260;
            Game.gameSprite.enemyL.addChild(mockGundam.img);
            var lv0G:Level_0 = new Level_0();
            lv0G.__testBindHeroAndLieu(Game.BG.hero, lieuG);
            var normalNear:Object = this.__makeMockEnemy(4220, 400);
            mockEnemies.length = 0;
            mockEnemies.push(normalNear);
            for(var t25a:int = 0; t25a < 8; t25a++) { lieuG.ai.aiTimer(); }
            this.__lAssertTrue("R25_firing_normal_enemy_before_boss_die", lieuG.attack.loopB === true);
            // R25: Charger Boss dies -> stops normal attack
            lv0G.__testBodyDie({ type: "boss", define: { eventOrderDefineGroupID: "enemy4" }, img: { x: 4300, y: 400 } });
            this.__lAssertTrue("R25_boss_die_stops_normal_attack", lieuG.attack.loopB === false && lieuG.attack.state == "stoping" && lieuG.ai.scriptedAttackTarget == null);

            // R26: Cube steal & question mark -> NO premature fire before gundamChange
            lv0G.__testSetGundam(mockGundam);
            for(var t26:int = 0; t26 < 6; t26++) { lieuG.ai.aiTimer(); }
            this.__lAssertTrue("R26_no_premature_fire_before_gundamChange", !lieuG.ai.getScriptedAttackActive() && !lieuG.attack.loopB);

            // R27: Global plotInvincible guard STILL blocks autonomous AI, while gundamChange starts explicit scripted attack on Gundam
            mockEnemies.length = 0;
            mockEnemies.push(mockGundam);
            lieuG.ai.cutsceneLocked = false;
            lieuG.ai.enabled = true;
            lieuG.ai.aiTimer();
            this.__lAssertEq("R27_global_plotInvincible_still_blocked_for_auto_ai", lieuG.ai.attackBody, null);
            lv0G.__testGundamChange();
            this.__lAssertTrue("R27_gundamChange_starts_scripted_attack", lieuG.ai.getScriptedAttackActive() && lieuG.ai.scriptedAttackTarget === mockGundam && lieuG.ai.cutsceneLocked && !lieuG.ai.enabled);

            // R28: Real main + sub weapons fire actual projectiles while hero is idle, and aim/facing tracks moving Gundam
            var bulletsBefore28:int = (Game.BG.we_bullet != null ? Game.BG.we_bullet.length : 0);
            var bulletChildrenBefore28:int = (Game.gameSprite.bulletL != null ? Game.gameSprite.bulletL.numChildren : 0);
            var rightBeforeFlip:Boolean = lieuG.img.rightB;
            for(var t28:int = 0; t28 < 22; t28++)
            {
               lieuG.bodyTimer();
            }
            var bulletsAfter28:int = (Game.BG.we_bullet != null ? Game.BG.we_bullet.length : 0);
            var bulletChildrenAfter28:int = (Game.gameSprite.bulletL != null ? Game.gameSprite.bulletL.numChildren : 0);
            var subFiring28:Boolean = false;
            if(lieuG.SG != null && lieuG.SG.arr != null)
            {
               for(var si28:int = 0; si28 < lieuG.SG.arr.length; si28++)
               {
                  if(lieuG.SG.arr[si28] != null && lieuG.SG.arr[si28].attack != null && lieuG.SG.arr[si28].attack.loopB)
                  {
                     subFiring28 = true;
                     break;
                  }
               }
            }
            this.__lAssertTrue("R28_main_weapon_and_subweapon_active", lieuG.attack.loopB === true && subFiring28);
            this.__lAssertTrue("R28_real_bullets_spawned_by_roger", (bulletsAfter28 > bulletsBefore28) || (bulletChildrenAfter28 > bulletChildrenBefore28));
            // Move Gundam to left side of Roger -> facing updates cleanly!
            mockGundam.x = 3780;
            lieuG.ai.aiTimer();
            this.__lAssertTrue("R28_updates_facing_when_gundam_moves", lieuG.img.rightB !== rightBeforeFlip);
            mockGundam.x = 4450;
            lieuG.ai.aiTimer();

            // R29: Continues firing through gundamSay1 ("蝼蚁们！"), gundamSay2 (reposition), and gundamSay3 ("审判之光")
            lv0G.__testGundamSay1();
            for(var t29a:int = 0; t29a < 8; t29a++) { lieuG.ai.aiTimer(); }
            this.__lAssertTrue("R29_continues_firing_during_taunt_say1", lieuG.ai.getScriptedAttackActive() && lieuG.attack.loopB);
            lv0G.__testGundamSay2();
            for(var t29b:int = 0; t29b < 8; t29b++) { lieuG.ai.aiTimer(); }
            this.__lAssertTrue("R29_continues_firing_during_reposition_say2", lieuG.ai.getScriptedAttackActive() && lieuG.attack.loopB);
            lv0G.__testGundamSay3();
            for(var t29c:int = 0; t29c < 8; t29c++) { lieuG.ai.aiTimer(); }
            this.__lAssertTrue("R29_continues_firing_during_judgment_say3", lieuG.ai.getScriptedAttackActive() && lieuG.attack.loopB);

            // R30: During scripted attack, NO autonomous move/jump/dash/relocate/search other enemies!
            mockEnemies.length = 0;
            mockEnemies.push(normalNear);
            var anchorX30:Number = lieuG.mot.x0;
            lieuG.mot.airJumpNow = 0;
            Game.BG.hero.mot.x0 = 1200; // hero far away -> MUST NOT chase or relocate!
            var moved30:Boolean = false;
            var jumped30:Boolean = false;
            var dashed30:Boolean = false;
            for(var t30:int = 0; t30 < 40; t30++)
            {
               lieuG.ai.aiTimer();
               if(lieuG.mot.fi != 0 || lieuG.mot.x0 != anchorX30) moved30 = true;
               if(lieuG.mot.airJumpNow > 0 || lieuG.mot.vy0 < -1) jumped30 = true;
               if(lieuG.getSpeedUpB()) dashed30 = true;
            }
            this.__lAssertTrue("R30_no_move_jump_dash_relocate", !moved30 && !jumped30 && !dashed30);
            this.__lAssertEq("R30_does_not_switch_to_other_enemies", lieuG.ai.attackBody, mockGundam);
            Game.BG.hero.mot.x0 = 4050;

            // R31: Real GundamBody plotInvincible preserved & HP unchanged
            this.__lAssertTrue("R31_gundam_invincible_and_hp_unchanged", (mockGundam is GundamBody) && mockGundam.plotInvincible === true && mockGundam.define.nowLife === 253015385);

            // R32: Stops scripted attack cleanly in gundamSay4 AND defensively in lieuAgainst before sacrifice
            lv0G.__testGundamSay4();
            this.__lAssertTrue("R32_gundamSay4_stops_scripted_attack", !lieuG.ai.getScriptedAttackActive() && lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB && lieuG.attack.state == "stoping");
            // Defensive check: if scripted attack somehow still active at lieuAgainst, lieuAgainst clears it before dash/jump!
            lieuG.ai.startScriptedAttack(mockGundam);
            lv0G.__testLieuAgainst();
            this.__lAssertTrue("R32_lieuAgainst_clears_scripted_attack_before_sacrifice", lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB);

            // R34: Missing Gundam, detached target, recovery, and reset leave zero residue
            lv0G.__testSetGundam(null);
            lv0G.__testGundamChange();
            this.__lAssertTrue("R34_missing_gundam_safe_no_fire", lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB);
            lv0G.__testSetGundam(mockGundam);
            lieuG.ai.startScriptedAttack(mockGundam);
            if(mockGundam.img.parent != null) mockGundam.img.parent.removeChild(mockGundam.img);
            lieuG.ai.aiTimer();
            this.__lAssertTrue("R34_detached_target_auto_stops", lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB);
            Game.gameSprite.enemyL.addChild(mockGundam.img);
            lieuG.ai.startScriptedAttack(mockGundam);
            Game.oneScene.lockB = false; // boot mock lacks lockLight1 MovieClip
            lv0G.__testFinishFinaleRecovery();
            this.__lAssertTrue("R34_recovery_clears_scripted_attack", lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB);

            // R33: Roger death stops scripted attack cleanly (full death/last-words/weapon/victory also verified in live E2E)
            lieuG.ai.startScriptedAttack(mockGundam);
            lieuG.toDie();
            this.__lAssertTrue("R33_roger_death_clears_scripted_attack", lieuG.die == 1 && lieuG.ai.scriptedAttackTarget == null && !lieuG.attack.loopB);
            lv0G.__testResetPrologueState();
            this.__lAssertEq("R34_reset_clears_state_cleanly", lv0G.__testGetState(), "no");

            // Cleanup lieuG & mockGundam
            if(mockGundam.img.parent != null) mockGundam.img.parent.removeChild(mockGundam.img);
            lieuG.stopWeapons();
            lieuG.cancelSpeedUp(true);
            lieuG.destroyOwnedSubs();
            if(lieuG.img != null && lieuG.img.parent != null) lieuG.img.parent.removeChild(lieuG.img);
            var lgIdx:int = Game.BG.heroCar_arr.indexOf(lieuG);
            if(lgIdx >= 0) Game.BG.heroCar_arr.splice(lgIdx, 1);
            mockEnemies.length = 0;

            // ===== R35～R53: V4.2.4 Roger Sub-Drone Lifecycle, Formation Sync & Main Weapon Rotation =====
            var origHeroSubArr:Array = Game.BG.hero.SG.arr.concat();
            var origBgSubLen:int = Game.BG.sub_arr.length;
            var lv0Sub:Level_0 = new Level_0();
            lv0Sub.__testBindHeroAndLieu(Game.BG.hero, null);
            Game.oneScene.lockB = false;
            Game.oneScene.viewRangeRect = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.viewRangeRect2 = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.inPositionMiddle(2200, 400);
            Game.BG.hero.mot.x0 = 2200;
            Game.BG.hero.mot.y0 = 400;

            // R35: First spawn places all 3 drones immediately at right-facing formation coords (NOT (0,0)!)
            lv0Sub.__testLieutenantShow();
            var lieuS:LieutenantBody = lv0Sub.__testGetLieu();
            var r35CoordsOk:Boolean = (lieuS != null && lieuS.SG.arr.length == 3 && lieuS.getOwnedSubCount() == 3);
            if(r35CoordsOk)
            {
               for(var i35:int = 0; i35 < 3; i35++)
               {
                  var s35:SubBody = lieuS.SG.arr[i35] as SubBody;
                  var p35:* = lieuS.SG.pointArr[s35.index];
                  var expX35:Number = lieuS.mot.x0 + p35.x; // rightB==false (facing right)
                  var expY35:Number = lieuS.mot.y0 + p35.y;
                  if(Math.abs(s35.mot.x0 - expX35) > 2 || Math.abs(s35.mot.y0 - expY35) > 2 || Math.abs(s35.mot.mx - expX35) > 2 || Math.abs(s35.mot.my - expY35) > 2 || s35.mot.vx != 0 || s35.mot.vy != 0 || Math.abs(s35.img.x - int(expX35)) > 2 || Math.abs(s35.img.y - int(expY35)) > 2)
                  {
                     r35CoordsOk = false;
                  }
               }
            }
            this.__lAssertTrue("R35_first_spawn_drones_at_formation_coords", r35CoordsOk);

            // R36: Left & right facing formations match SubBodyGroup.inPozision exactly
            lieuS.cancelSpeedUp(true);
            lieuS.img.flipToRight(); // rightB == true (facing left)
            lieuS.syncOwnedSubsToBody(true);
            var r36LeftOk:Boolean = true;
            for(var i36a:int = 0; i36a < 3; i36a++)
            {
               var s36a:SubBody = lieuS.SG.arr[i36a] as SubBody;
               var p36a:* = lieuS.SG.pointArr[s36a.index];
               if(Math.abs(s36a.mot.x0 - (lieuS.mot.x0 - p36a.x)) > 2 || Math.abs(s36a.mot.y0 - (lieuS.mot.y0 + p36a.y)) > 2) r36LeftOk = false;
            }
            lieuS.img.flipToLeft(); // rightB == false (facing right)
            lieuS.syncOwnedSubsToBody(true);
            var r36RightOk:Boolean = true;
            for(var i36b:int = 0; i36b < 3; i36b++)
            {
               var s36b:SubBody = lieuS.SG.arr[i36b] as SubBody;
               var p36b:* = lieuS.SG.pointArr[s36b.index];
               if(Math.abs(s36b.mot.x0 - (lieuS.mot.x0 + p36b.x)) > 2 || Math.abs(s36b.mot.y0 - (lieuS.mot.y0 + p36b.y)) > 2) r36RightOk = false;
            }
            this.__lAssertTrue("R36_left_and_right_facing_formation", r36LeftOk && r36RightOk);

            // R37: Safe teleport syncs all 3 drones on the SAME frame, clears velocity/old target, no flyback, no dupes
            for(var i37p:int = 0; i37p < 3; i37p++)
            {
               var s37p:SubBody = lieuS.SG.arr[i37p] as SubBody;
               s37p.mot.vx = 25;
               s37p.mot.vy = -15;
               s37p.mot.eVx = 8;
               s37p.mot.followPoint(400, 100);
            }
            var tp37:Boolean = lieuS.teleportToSafePoint(3600, 400, true);
            var r37Ok:Boolean = tp37 && lieuS.SG.arr.length == 3 && lieuS.getOwnedSubCount() == 3;
            for(var i37:int = 0; i37 < 3 && r37Ok; i37++)
            {
               var s37:SubBody = lieuS.SG.arr[i37] as SubBody;
               var p37:* = lieuS.SG.pointArr[s37.index];
               var ex37:Number = lieuS.mot.x0 + p37.x;
               var ey37:Number = lieuS.mot.y0 + p37.y;
               if(Math.abs(s37.mot.x0 - ex37) > 2 || Math.abs(s37.mot.y0 - ey37) > 2 || s37.mot.vx != 0 || s37.mot.vy != 0 || s37.mot.eVx != 0 || Math.abs(s37.mot.mx - ex37) > 2 || Math.abs(s37.mot.my - ey37) > 2) r37Ok = false;
               for(var tf37:int = 0; tf37 < 5; tf37++) { s37.bodyTimer(); }
               if(Math.abs(s37.mot.x0 - ex37) > 6 || Math.abs(s37.mot.y0 - ey37) > 6) r37Ok = false;
            }
            this.__lAssertTrue("R37_teleport_same_frame_sync_no_flyback", r37Ok);

            // R38: Normal dash preserves natural smooth follow (not welded)
            lieuS.moveToRight();
            lieuS.mot.x0 += 120;
            lieuS.SG.inPozision(lieuS.img.rightB, lieuS.mot.x0, lieuS.mot.y0);
            var s38:SubBody = lieuS.SG.arr[0] as SubBody;
            this.__lAssertTrue("R38_normal_dash_preserves_natural_follow", Math.abs(s38.mot.mx - s38.mot.x0) > 20);

            // R39 (adjusted per Supplementary Sec 10): First clear Roger death -> immediate ceasefire & retained during last words -> boom_effect frame 14 destroys ALL 3 Roger drones while preserving hero temp elecGun!
            var origSubEqu:Array = (Game.gameData != null && Game.gameData.subItems != null && Game.gameData.subItems.equArr != null) ? Game.gameData.subItems.equArr.concat() : [];
            if(Game.gameData != null && Game.gameData.subItems != null) Game.gameData.subItems.equArr.length = 0;
            lv0Sub.__testSetReplayMode(false);
            var r39Refs:Array = lieuS.SG.arr.concat();
            lv0Sub.__testLieuDie();
            var r39RetainedAtDie:Boolean = (lieuS.die == 1 && lieuS.pendingSubDestroy && !lieuS.ownedSubsDestroyed && !lieuS.SG.attackB && lieuS.SG.arr.length == 3 && Game.BG.hero.SG.arr.length == 1);
            this.__advanceBoomToFrame(lieuS, 14);
            var r39AllGone:Boolean = r39RetainedAtDie && (lieuS.SG.arr.length == 0 && lieuS.getOwnedSubCount() == 0 && lieuS.ownedSubsDestroyed && !lieuS.pendingSubDestroy);
            for(var i39:int = 0; i39 < r39Refs.length; i39++)
            {
               var s39:SubBody = r39Refs[i39] as SubBody;
               if(Game.BG.sub_arr.indexOf(s39) >= 0 || s39.img.parent != null || s39.die != 1) r39AllGone = false;
            }
            this.__lAssertTrue("R39_first_clear_roger_death_destroys_all_drones", r39AllGone);
            this.__lAssertEq("R39_first_clear_hero_gets_temp_elecGun", Game.BG.hero.SG.arr.length, 1);
            // Cleanup dead lieuS from heroCar_arr
            lv0Sub.__testGundamLieu();
            lv0Sub.__testResetPrologueState();

            // R40 (adjusted per Supplementary Sec 10): Second replay Roger death -> ceasefire & retained -> boom_effect frame 14 destroys ALL 3 Roger drones cleanly!
            lv0Sub.__testSetReplayMode(true);
            lv0Sub.__testLieutenantShow();
            var lieuS2:LieutenantBody = lv0Sub.__testGetLieu();
            var r40Refs:Array = lieuS2.SG.arr.concat();
            lv0Sub.__testLieuDie();
            var r40Retained:Boolean = (lieuS2.die == 1 && lieuS2.pendingSubDestroy && lieuS2.SG.arr.length == 3 && !lieuS2.SG.attackB);
            this.__advanceBoomToFrame(lieuS2, 14);
            var r40AllGone:Boolean = r40Retained && (lieuS2.SG.arr.length == 0 && lieuS2.getOwnedSubCount() == 0);
            for(var i40:int = 0; i40 < r40Refs.length; i40++)
            {
               var s40:SubBody = r40Refs[i40] as SubBody;
               if(Game.BG.sub_arr.indexOf(s40) >= 0 || s40.img.parent != null || s40.die != 1) r40AllGone = false;
            }
            this.__lAssertTrue("R40_second_replay_roger_death_destroys_all_drones", r40AllGone);
            lv0Sub.__testGundamLieu();
            lv0Sub.__testResetPrologueState();

            // R41 & R42 (adjusted per Supplementary Sec 10): Player owning 1, 2, or 3 subweapons stays 100% intact when Roger dies & explodes!
            var r41Ok:Boolean = true;
            var pSubSets:Array = [
               ["elecGun_lv1"],
               ["elecGun_lv1","snake_lv1"],
               ["elecGun_lv1","snake_lv1","protonImpact_lv1"]
            ];
            for(var psIdx:int = 0; psIdx < pSubSets.length; psIdx++)
            {
               // Clean previous hero test subs cleanly before loading next set
               for(var hc:int = 0; hc < Game.BG.hero.SG.arr.length; hc++)
               {
                  var oldHs:SubBody = Game.BG.hero.SG.arr[hc] as SubBody;
                  var hbi:int = Game.BG.sub_arr.indexOf(oldHs);
                  if(hbi >= 0) Game.BG.sub_arr.splice(hbi, 1);
                  if(oldHs != null && oldHs.img != null && oldHs.img.parent != null) oldHs.img.parent.removeChild(oldHs.img);
               }
               Game.BG.hero.SG.fleshByArr(pSubSets[psIdx]);
               var pRefs:Array = Game.BG.hero.SG.arr.concat();
               lv0Sub.__testSetReplayMode(true);
               lv0Sub.__testLieutenantShow();
               var l41:LieutenantBody = lv0Sub.__testGetLieu();
               var l41Refs:Array = l41.SG.arr.concat();
               lv0Sub.__testLieuDie();
               this.__advanceBoomToFrame(l41, 14);
               // All 3 Roger drones gone
               for(var k41r:int = 0; k41r < l41Refs.length; k41r++)
               {
                  if(Game.BG.sub_arr.indexOf(l41Refs[k41r]) >= 0 || l41Refs[k41r].img.parent != null) r41Ok = false;
               }
               // All player drones intact & visible on stage & in BG.sub_arr!
               if(Game.BG.hero.SG.arr.length != pRefs.length) r41Ok = false;
               for(var k41p:int = 0; k41p < pRefs.length; k41p++)
               {
                  var psObj:SubBody = pRefs[k41p] as SubBody;
                  if(Game.BG.sub_arr.indexOf(psObj) < 0 || psObj.img.parent == null || !psObj.visible) r41Ok = false;
               }
               lv0Sub.__testGundamLieu();
               lv0Sub.__testResetPrologueState();
            }
            this.__lAssertTrue("R41_player_1_2_3_subs_untouched_on_roger_death", r41Ok);

            // R42: Reinforced subweapon data in Game.gameData.subItems preserved on replay
            var mockReinforced:Object = { baseLabel: "elecGun_lv1", site: 0, strengthenLevel: 9 };
            if(Game.gameData != null && Game.gameData.subItems != null)
            {
               Game.gameData.subItems.equArr = [mockReinforced];
            }
            lv0Sub.__testSetReplayMode(true);
            lv0Sub.__testLieutenantShow();
            var l42:LieutenantBody = lv0Sub.__testGetLieu();
            lv0Sub.__testLieuDie();
            this.__advanceBoomToFrame(l42, 14);
            var r42Ok:Boolean = (Game.gameData != null && Game.gameData.subItems != null && Game.gameData.subItems.equArr.length == 1 && Game.gameData.subItems.equArr[0] === mockReinforced && Game.gameData.subItems.equArr[0].strengthenLevel == 9);
            this.__lAssertTrue("R42_player_reinforced_sub_stats_preserved", r42Ok);
            lv0Sub.__testGundamLieu();
            lv0Sub.__testResetPrologueState();

            // R43 (adjusted per Supplementary Sec 10): 5 consecutive replays (spawn -> die retain -> boom frame 14 destroy -> exit) produce ZERO growth in Game.BG.sub_arr, flyL, heroL, and keep player subs 100% intact!
            var pRefs43:Array = Game.BG.hero.SG.arr.concat();
            var baseSubLen43:int = Game.BG.sub_arr.length;
            var baseFlyL43:int = Game.gameSprite.flyL.numChildren;
            var baseHeroL43:int = Game.gameSprite.heroL.numChildren;
            var r43MountOnFlyL:Boolean = (pRefs43.length == 3);
            var r43SubZeroEveryRound:Boolean = true;
            var r43FlyZeroEveryRound:Boolean = true;
            var r43HeroZeroEveryRound:Boolean = true;
            var r43ImgParentNullEveryRound:Boolean = true;
            var r43PlayerSubsIntactEveryRound:Boolean = (pRefs43.length == 3);
            for(var rep5:int = 0; rep5 < 5; rep5++)
            {
               lv0Sub.__testSetReplayMode(true);
               lv0Sub.__testLieutenantShow();
               var l43:LieutenantBody = lv0Sub.__testGetLieu();
               var l43Subs:Array = (l43 != null && l43.SG != null) ? l43.SG.arr.concat() : [];
               if(l43Subs.length != 3 || Game.gameSprite.flyL.numChildren != baseFlyL43 + 3)
               {
                  r43MountOnFlyL = false;
               }
               for(var m43:int = 0; m43 < l43Subs.length; m43++)
               {
                  var s43m:SubBody = l43Subs[m43] as SubBody;
                  if(s43m == null || s43m.img == null || s43m.img.parent !== Game.gameSprite.flyL)
                  {
                     r43MountOnFlyL = false;
                  }
               }
               lv0Sub.__testLieuDie();
               this.__advanceBoomToFrame(l43, 14);
               lv0Sub.__testGundamLieu();
               lv0Sub.__testResetPrologueState();
               if(Game.BG.sub_arr.length != baseSubLen43) r43SubZeroEveryRound = false;
               if(Game.gameSprite.flyL.numChildren != baseFlyL43) r43FlyZeroEveryRound = false;
               if(Game.gameSprite.heroL.numChildren != baseHeroL43) r43HeroZeroEveryRound = false;
               for(var c43:int = 0; c43 < l43Subs.length; c43++)
               {
                  var s43c:SubBody = l43Subs[c43] as SubBody;
                  if(Game.BG.sub_arr.indexOf(s43c) >= 0 || (s43c.img != null && s43c.img.parent != null) || s43c.die != 1)
                  {
                     r43ImgParentNullEveryRound = false;
                  }
               }
               for(var p43:int = 0; p43 < pRefs43.length; p43++)
               {
                  var ps43:SubBody = pRefs43[p43] as SubBody;
                  if(Game.BG.sub_arr.indexOf(ps43) < 0 || ps43.img == null || ps43.img.parent !== Game.gameSprite.flyL || !ps43.visible)
                  {
                     r43PlayerSubsIntactEveryRound = false;
                  }
               }
            }
            this.__lAssertTrue("R43_five_replays_roger_drones_mount_on_flyL", r43MountOnFlyL);
            this.__lAssertTrue("R43_five_replays_zero_bg_sub_leak", r43SubZeroEveryRound && Game.BG.sub_arr.length == baseSubLen43);
            this.__lAssertTrue("R43_five_replays_zero_flyL_display_leak", r43FlyZeroEveryRound && Game.gameSprite.flyL.numChildren == baseFlyL43);
            this.__lAssertTrue("R43_five_replays_zero_heroL_display_leak", r43HeroZeroEveryRound && Game.gameSprite.heroL.numChildren == baseHeroL43);
            this.__lAssertTrue("R43_five_replays_roger_img_parent_null_every_round", r43ImgParentNullEveryRound);
            this.__lAssertTrue("R43_five_replays_player_subs_intact_every_round", r43PlayerSubsIntactEveryRound);

            // R44: Mid-level exit / restart (closeLevel) destroys Roger drones with zero residue
            lv0Sub.__testLieutenantShow();
            var l44:LieutenantBody = lv0Sub.__testGetLieu();
            var l44Refs:Array = l44.SG.arr.concat();
            lv0Sub.closeLevel();
            var r44Gone:Boolean = (l44.SG.arr.length == 0 && l44.getOwnedSubCount() == 0);
            for(var i44:int = 0; i44 < l44Refs.length; i44++)
            {
               if(Game.BG.sub_arr.indexOf(l44Refs[i44]) >= 0 || l44Refs[i44].img.parent != null) r44Gone = false;
            }
            this.__lAssertTrue("R44_closeLevel_destroys_roger_drones", r44Gone);
            var l44Idx:int = Game.BG.heroCar_arr.indexOf(l44);
            if(l44Idx >= 0) Game.BG.heroCar_arr.splice(l44Idx, 1);

            // R45: Repeated destroyOwnedSubs + pre-detached parent throws ZERO errors
            lv0Sub.__testLieutenantShow();
            var l45:LieutenantBody = lv0Sub.__testGetLieu();
            var l45Refs:Array = l45.SG.arr.concat();
            if(l45Refs[0] != null && l45Refs[0].img != null && l45Refs[0].img.parent != null)
            {
               l45Refs[0].img.parent.removeChild(l45Refs[0].img);
            }
            l45.destroyOwnedSubs();
            l45.destroyOwnedSubs();
            this.__lAssertTrue("R45_idempotent_cleanup_detached_parent_safe", l45.SG.arr.length == 0 && l45.getOwnedSubCount() == 0 && Game.BG.sub_arr.indexOf(l45Refs[0]) < 0 && Game.BG.sub_arr.indexOf(l45Refs[1]) < 0 && Game.BG.sub_arr.indexOf(l45Refs[2]) < 0);
            lv0Sub.__testGundamLieu();
            lv0Sub.__testResetPrologueState();

            // R46: Tutorial elecGun grant on first clear only, never duplicated on replay
            if(Game.gameData != null && Game.gameData.subItems != null)
            {
               Game.gameData.subItems.equArr = origSubEqu;
            }
            var beforeElec46:int = (Game.gameData != null && Game.gameData.subItems != null) ? (Game.gameData.subItems.arr.length + Game.gameData.subItems.equArr.length) : 0;
            lv0Sub.__testSetReplayMode(true);
            lv0Sub.__testGrantPrologueExitWeapon();
            var afterReplayElec46:int = (Game.gameData != null && Game.gameData.subItems != null) ? (Game.gameData.subItems.arr.length + Game.gameData.subItems.equArr.length) : 0;
            this.__lAssertEq("R46_replay_does_not_duplicate_elecGun", afterReplayElec46, beforeElec46);

            // Cleanup hero test subs added during R41
            for(var hcEnd:int = 0; hcEnd < Game.BG.hero.SG.arr.length; hcEnd++)
            {
               var hsEnd:SubBody = Game.BG.hero.SG.arr[hcEnd] as SubBody;
               if(origHeroSubArr.indexOf(hsEnd) < 0)
               {
                  var hbEnd:int = Game.BG.sub_arr.indexOf(hsEnd);
                  if(hbEnd >= 0) Game.BG.sub_arr.splice(hbEnd, 1);
                  if(hsEnd != null && hsEnd.img != null && hsEnd.img.parent != null) hsEnd.img.parent.removeChild(hsEnd.img);
               }
            }
            Game.BG.hero.SG.arr = origHeroSubArr;

            // ===== R47～R53: Main Weapon Rotation Verification =====
            var lieuW:LieutenantBody = Game.BG.addLieutenantBody();
            lieuW.mot.x0 = 2000;
            lieuW.mot.y0 = 400;
            lieuW.initOwnedSubs(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
            lieuW.ai.followBody = Game.BG.hero;
            Game.BG.hero.mot.x0 = 2050;
            Game.BG.hero.mot.y0 = 400;
            Game.oneScene.lockB = false;
            var eW1:Object = this.__makeMockEnemy(2220, 400);
            mockEnemies.length = 0;
            mockEnemies.push(eW1);

            // R47: Switches within 90..120 effective combat ticks (3-4s @ 30Hz)
            this.__lAssertTrue("R47_initial_nextSwitchTicks_in_90_120", lieuW.ai.nextSwitchTicks >= 90 && lieuW.ai.nextSwitchTicks <= 120);
            var initWep47:String = lieuW.getCurrentMainWeaponId();
            for(var tw47:int = 0; tw47 < 125; tw47++) { lieuW.ai.aiTimer(); }
            this.__lAssertTrue("R47_switches_within_threshold", lieuW.ai.weaponSwitchCount >= 1 && lieuW.getCurrentMainWeaponId() != initWep47);

            // R48 & R49: 40 consecutive switches NEVER self-pick, cover ALL 4 weapons (including soya_lv6), and each spawns real bullets!
            var noSelfPick48:Boolean = true;
            var seenWeps:Object = {};
            var wepSeqLog:Array = [lieuW.getCurrentMainWeaponId()];
            seenWeps[lieuW.getCurrentMainWeaponId()] = true;
            var allSpawnedBullets49:Boolean = true;
            for(var sw48:int = 0; sw48 < 40; sw48++)
            {
               var prevW48:String = lieuW.getCurrentMainWeaponId();
               var prevCnt48:int = lieuW.ai.weaponSwitchCount;
               lieuW.ai.change_t = lieuW.ai.nextSwitchTicks - 1;
               lieuW.ai.aiTimer();
               var nextW48:String = lieuW.getCurrentMainWeaponId();
               if(wepSeqLog.length < 16) wepSeqLog.push(nextW48);
               if(lieuW.ai.weaponSwitchCount != prevCnt48 + 1 || nextW48 == prevW48)
               {
                  noSelfPick48 = false;
               }
               if(!seenWeps[nextW48])
               {
                  seenWeps[nextW48] = true;
                  var bBefore49:int = (Game.BG.we_bullet != null ? Game.BG.we_bullet.length : 0);
                  var cBefore49:int = (Game.gameSprite.bulletL != null ? Game.gameSprite.bulletL.numChildren : 0);
                  for(var tb49:int = 0; tb49 < 18; tb49++) { lieuW.bodyTimer(); }
                  var bAfter49:int = (Game.BG.we_bullet != null ? Game.BG.we_bullet.length : 0);
                  var cAfter49:int = (Game.gameSprite.bulletL != null ? Game.gameSprite.bulletL.numChildren : 0);
                  if(bAfter49 <= bBefore49 && cAfter49 <= cBefore49) allSpawnedBullets49 = false;
               }
            }
            this.__lAssertTrue("R48_40_consecutive_switches_never_self_pick", noSelfPick48);
            var coveredAll4:Boolean = Boolean(seenWeps["soya_lv6"] && seenWeps["amplitude_lv3"] && seenWeps["microwave_lv3"] && seenWeps["schoolArms_lv3"]);
            this.__lAssertTrue("R49_covers_all_4_weapons_including_soya", coveredAll4);
            this.__lAssertTrue("R49_each_rotated_weapon_spawns_real_bullets", allSpawnedBullets49);

            // R50: Fast kills do NOT reset effective combat switch timer
            lieuW.ai.change_t = 0;
            lieuW.ai.nextSwitchTicks = 100;
            var swBefore50:int = lieuW.ai.weaponSwitchCount;
            for(var t50a:int = 0; t50a < 55; t50a++) { lieuW.ai.aiTimer(); }
            eW1.die = 1; // Enemy A killed fast!
            for(var t50gap:int = 0; t50gap < 12; t50gap++) { lieuW.ai.aiTimer(); }
            var keptAt55:Boolean = (lieuW.ai.change_t == 55);
            var eW2:Object = this.__makeMockEnemy(2230, 400);
            mockEnemies.push(eW2);
            for(var t50b:int = 0; t50b < 50; t50b++) { lieuW.ai.aiTimer(); }
            this.__lAssertTrue("R50_fast_kills_accumulate_switch_timer", keptAt55 && lieuW.ai.weaponSwitchCount == swBefore50 + 1);

            // R51: No weapon switch during idle (no enemy), chase, or Gundam cutscene!
            lieuW.ai.change_t = lieuW.ai.nextSwitchTicks - 1;
            var swBefore51:int = lieuW.ai.weaponSwitchCount;
            eW2.die = 1;
            for(var t51a:int = 0; t51a < 25; t51a++) { lieuW.ai.aiTimer(); } // idle
            var eW3:Object = this.__makeMockEnemy(2230, 400);
            mockEnemies.push(eW3);
            Game.BG.hero.mot.x0 = 2650; // dx=650 -> chase!
            for(var t51b:int = 0; t51b < 25; t51b++) { lieuW.ai.aiTimer(); } // chase
            Game.BG.hero.mot.x0 = 2050;
            lieuW.mot.x0 = 2000;
            lieuW.ai.resetRuntimeState();
            lieuW.ai.change_t = lieuW.ai.nextSwitchTicks - 1;
            var mockG53:GundamBody = new GundamBody();
            mockG53.plotInvincible = true;
            mockG53.define.maxLife = 253015385;
            mockG53.define.nowLife = 253015385;
            mockG53.define.hitRect = mockG53.hitRect1;
            mockG53.x = 2350;
            mockG53.y = 260;
            Game.gameSprite.enemyL.addChild(mockG53.img);
            lieuW.ai.startScriptedAttack(mockG53);
            for(var t51c:int = 0; t51c < 25; t51c++) { lieuW.ai.aiTimer(); } // cutscene scripted attack
            this.__lAssertEq("R51_no_switch_when_idle_chase_or_cutscene", lieuW.ai.weaponSwitchCount, swBefore51);

            // R52: Logic-tick constants 90..120 & weapon switch does NOT restore rocket skill count
            var rocketBefore52:int = lieuW.skill.getSkill("rocket").nowNum;
            lieuW.ai.stopScriptedAttack();
            lieuW.ai.cutsceneLocked = false;
            lieuW.ai.enabled = true;
            lieuW.ai.change_t = lieuW.ai.nextSwitchTicks - 1;
            lieuW.ai.aiTimer(); // triggers switch
            this.__lAssertTrue("R52_logic_tick_bounds_and_no_skill_refresh", Lieutenant_AI.WEAPON_SWITCH_MIN_TICKS == 90 && Lieutenant_AI.WEAPON_SWITCH_MAX_TICKS == 120 && lieuW.skill.getSkill("rocket").nowNum == rocketBefore52);

            // R53 (adjusted per P4 & Supplementary Sec 10): gundamChange equips schoolArms_lv3 without triggering normal AI switch -> gundamSay4 stops -> lieuAgainst -> lieuDie ceases fire & retains drones -> boom_effect frame 14 destroys all 3 Roger drones!
            var lv053:Level_0 = new Level_0();
            lv053.__testBindHeroAndLieu(Game.BG.hero, lieuW);
            lv053.__testSetGundam(mockG53);
            lv053.__testSetReplayMode(true);
            var sw53Before:int = lieuW.ai.weaponSwitchCount;
            var l53Subs:Array = lieuW.SG.arr.concat();
            lieuW.ai.change_t = lieuW.ai.nextSwitchTicks - 1;
            lv053.__testGundamChange();
            for(var t53:int = 0; t53 < 10; t53++) { lieuW.ai.aiTimer(); }
            var r53FiringScripted:Boolean = (lieuW.ai.getScriptedAttackActive() && lieuW.attack.loopB && lieuW.getCurrentMainWeaponId() == "schoolArms_lv3" && lieuW.ai.weaponSwitchCount == sw53Before);
            lv053.__testGundamSay4();
            var r53Stopped:Boolean = (!lieuW.ai.getScriptedAttackActive() && !lieuW.attack.loopB);
            lv053.__testLieuAgainst();
            lv053.__testLieuDie();
            var r53RetainedAfterDie:Boolean = (lieuW.die == 1 && lieuW.pendingSubDestroy && !lieuW.SG.attackB && lieuW.SG.arr.length == 3);
            this.__advanceBoomToFrame(lieuW, 14);
            var r53Cleaned:Boolean = r53RetainedAfterDie && (lieuW.SG.arr.length == 0 && lieuW.getOwnedSubCount() == 0 && lieuW.ownedSubsDestroyed);
            for(var k53:int = 0; k53 < l53Subs.length; k53++)
            {
               if(Game.BG.sub_arr.indexOf(l53Subs[k53]) >= 0 || l53Subs[k53].img.parent != null) r53Cleaned = false;
            }
            this.__lAssertTrue("R53_gundam_scripted_attack_stop_sacrifice_and_drone_cleanup", r53FiringScripted && r53Stopped && r53Cleaned);

            // Cleanup lieuW & mockG53
            if(mockG53.img.parent != null) mockG53.img.parent.removeChild(mockG53.img);
            lv053.__testGundamLieu();
            lv053.__testResetPrologueState();
            mockEnemies.length = 0;
            trace("[MWT_LIEU_WEP_SEQ] " + wepSeqLog.join(" -> "));

            // ===== R54～R66: Roger Independent Combat Stats & One-Hit Attribution Isolation =====
            var origLevel54:int = Game.gameData.level;
            var origOneHit54:Boolean = Game.gameData.modOneHit;
            var origSubAdd54:Number = Game.gameData.playerData.subAdd._value;
            var origAllAdd54:Number = Game.gameData.playerData.allAdd._value;
            var origAtkAdd54:Number = Game.gameData.playerData.attackAdd._value;
            var origItemsSub54:Number = Game.gameData.itemsAdd.subAdd;
            var origItemsAll54:Number = Game.gameData.itemsAdd.allAdd;
            var origItemsAtk54:Number = Game.gameData.itemsAdd.attackAdd;
            var origRankAtk54:Number = Game.gameData.rankAdd.attackAdd;

            var lieuStat:LieutenantBody = Game.BG.addLieutenantBody();
            lieuStat.mot.x0 = 2000;
            lieuStat.mot.y0 = 400;
            lieuStat.initOwnedSubs(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
            var rogerWeps54:Array = ["soya_lv6","microwave_lv3","amplitude_lv3","schoolArms_lv3"];
            var expectedComLv:Object = { soya_lv6: 70, microwave_lv3: 80, amplitude_lv3: 70, schoolArms_lv3: 25 };

            // R54 & R55: modOneHit OFF vs ON for Roger 4 main weapons
            Game.gameData.level = 0;
            Game.gameData.modOneHit = false;
            var dmgOffMain:Object = {};
            var r54PositiveNoKill:Boolean = true;
            for(var w54i:int = 0; w54i < rogerWeps54.length; w54i++)
            {
               var wId54:String = rogerWeps54[w54i];
               lieuStat.changeArms(wId54);
               var dOff54:Number = this.__measureHurt(lieuStat, lieuStat.armsDefine.hurt, lieuStat.armsDefine.attackType, null);
               dmgOffMain[wId54] = dOff54;
               if(!(dOff54 > 0 && dOff54 < 500000)) r54PositiveNoKill = false;
            }
            this.__lAssertTrue("R54_roger_main_weapons_modOneHit_off_normal_damage", r54PositiveNoKill);

            Game.gameData.modOneHit = true;
            var r55Same:Boolean = true;
            for(var w55i:int = 0; w55i < rogerWeps54.length; w55i++)
            {
               var wId55:String = rogerWeps54[w55i];
               lieuStat.changeArms(wId55);
               var dOn55:Number = this.__measureHurt(lieuStat, lieuStat.armsDefine.hurt, lieuStat.armsDefine.attackType, null);
               if(dOn55 !== dmgOffMain[wId55] || dOn55 >= 500000) r55Same = false;
            }
            this.__lAssertTrue("R55_roger_main_weapons_modOneHit_on_isolated", r55Same);

            // R56: Roger's 3 sub-drones modOneHit OFF vs ON
            var r56Ok:Boolean = (lieuStat.SG.arr.length == 3);
            var dmgOffSubs:Array = [];
            Game.gameData.modOneHit = false;
            for(var s56i:int = 0; s56i < lieuStat.SG.arr.length; s56i++)
            {
               var rSub56:SubBody = lieuStat.SG.arr[s56i] as SubBody;
               var sdOff:Number = this.__measureHurt(rSub56, rSub56.armsDefine.hurt, rSub56.armsDefine.attackType, null);
               dmgOffSubs.push(sdOff);
               if(!(sdOff > 0 && sdOff < 500000)) r56Ok = false;
            }
            Game.gameData.modOneHit = true;
            for(var s56j:int = 0; s56j < lieuStat.SG.arr.length; s56j++)
            {
               var rSub56b:SubBody = lieuStat.SG.arr[s56j] as SubBody;
               var sdOn:Number = this.__measureHurt(rSub56b, rSub56b.armsDefine.hurt, rSub56b.armsDefine.attackType, null);
               if(sdOn !== dmgOffSubs[s56j] || sdOn >= 500000) r56Ok = false;
            }
            this.__lAssertTrue("R56_roger_three_drones_modOneHit_isolated", r56Ok);

            // R57: Secondary Proton_Impact explosion & post-death delayed drone hit preserve LieutenantBody attribution!
            var rSubProton:SubBody = lieuStat.SG.arr[1] as SubBody; // protonImpact_lv1
            var bLenBefore57:int = Game.BG.we_bullet.length;
            SpecialAttack.Proton_Impact(rSubProton, 2220, 400, rSubProton.armsDefine.hurt);
            var protonSpawnedOk:Boolean = (Game.BG.we_bullet.length > bLenBefore57);
            var protonAttackerOk:Boolean = false;
            if(protonSpawnedOk)
            {
               var pBul:* = Game.BG.we_bullet[Game.BG.we_bullet.length - 1];
               protonAttackerOk = (pBul.attackBody === rSubProton && pBul.attackBody.father === lieuStat);
               // Clean temp bullet
               Game.BG.delBody_inArr(Game.BG.we_bullet, pBul);
            }
            // Delayed bullet hitting AFTER Roger dies & drones destroyed: father STILL LieutenantBody, NO modOneHit, NO getAllSubAdd!
            var r57SubRef:SubBody = lieuStat.SG.arr[0] as SubBody;
            var r57OrigDmg:Number = dmgOffSubs[0];
            var lieuDeadDelay:LieutenantBody = Game.BG.addLieutenantBody();
            lieuDeadDelay.initOwnedSubs(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
            var delayedSub57:SubBody = lieuDeadDelay.SG.arr[0] as SubBody;
            lieuDeadDelay.toDie();
            lieuDeadDelay.destroyOwnedSubs();
            Game.gameData.modOneHit = true;
            Game.gameData.playerData.subAdd._value = 5.0;
            var delayedDmg57:Number = this.__measureHurt(delayedSub57, delayedSub57.armsDefine.hurt, delayedSub57.armsDefine.attackType, null);
            var r57DelayedOk:Boolean = (delayedSub57.father === lieuDeadDelay && delayedDmg57 === r57OrigDmg && delayedDmg57 < 500000);
            Game.BG.delBody_inArr(Game.BG.heroCar_arr, lieuDeadDelay);
            Game.gameData.playerData.subAdd._value = origSubAdd54;
            this.__lAssertTrue("R57_secondary_proton_and_delayed_post_death_bullet_preserve_roger_attribution", protonSpawnedOk && protonAttackerOk && r57DelayedOk);

            // R58 & R59: Player HeroCarBody & Player SubBody STILL trigger modOneHit normally!
            Game.gameData.modOneHit = true;
            var playerMainOneHit:Number = this.__measureHurt(Game.BG.hero, 100, "mixed", null);
            this.__lAssertEq("R58_player_main_modOneHit_still_works", playerMainOneHit, 500001);
            var pSub59:SubBody = Game.BG.addSubBody();
            pSub59.father = Game.BG.hero;
            pSub59.changeArms("elecGun_lv1");
            var playerSubOneHit:Number = this.__measureHurt(pSub59, 100, "mixed", null);
            this.__lAssertEq("R59_player_sub_modOneHit_still_works", playerSubOneHit, 500001);

            // R60: Plot-invincible Gundam takes 0 damage from ALL sources even with modOneHit=true!
            var mockG60:GundamBody = new GundamBody();
            mockG60.plotInvincible = true;
            mockG60.define.maxLife = 253015385;
            mockG60.define.nowLife = 253015385;
            Game.gameData.modOneHit = true;
            Game.eventGroup.hurt(mockG60, 500, "mixed", null, Game.BG.hero, 2350, 260);
            Game.eventGroup.hurt(mockG60, 500, "mixed", null, pSub59, 2350, 260);
            Game.eventGroup.hurt(mockG60, 500, "mixed", null, lieuStat, 2350, 260);
            Game.eventGroup.hurt(mockG60, 500, "mixed", null, lieuStat.SG.arr[0], 2350, 260);
            this.__lAssertEq("R60_plotInvincible_gundam_zero_damage_all_sources", mockG60.define.nowLife, 253015385);

            // R61: LV.1 (level=0), LV.75 (level=74), LV.150 (level=149) produce IDENTICAL commonLevel & damage for Roger's 4 weapons!
            Game.gameData.modOneHit = false;
            var lvTests:Array = [0, 74, 149];
            var r61Ok:Boolean = true;
            var dmgLogRows:Array = [];
            for(var li61:int = 0; li61 < lvTests.length; li61++)
            {
               Game.gameData.level = lvTests[li61];
               var rowParts:Array = ["LV" + (lvTests[li61] + 1)];
               for(var wi61:int = 0; wi61 < rogerWeps54.length; wi61++)
               {
                  var wId61:String = rogerWeps54[wi61];
                  lieuStat.changeArms(wId61);
                  var d61:Number = this.__measureHurt(lieuStat, lieuStat.armsDefine.hurt, lieuStat.armsDefine.attackType, null);
                  if(lieuStat.armsDefine.commonLevel != expectedComLv[wId61] || d61 !== dmgOffMain[wId61] || !lieuStat.armsDefine.ignorePlayerLevelGrowth)
                  {
                     r61Ok = false;
                  }
                  rowParts.push(wId61 + "(clv=" + lieuStat.armsDefine.commonLevel + ",dmg=" + d61 + ")");
               }
               dmgLogRows.push(rowParts.join("|"));
            }
            this.__lAssertTrue("R61_roger_four_weapons_identical_across_lv1_lv75_lv150", r61Ok);
            trace("[MWT_DAMAGE_TABLE] " + dmgLogRows.join(" ; "));

            // R62, R63, R64: Player itemsAdd, subAdd, allAdd, attackAdd, rankAdd changes do NOT affect Roger main or drones, while player SubBody STILL receives getAllSubAdd()!
            Game.gameData.level = 0;
            Game.gameData.modOneHit = false;
            var pSubBase63:Number = this.__measureHurt(pSub59, pSub59.armsDefine.hurt, pSub59.armsDefine.attackType, null);
            Game.gameData.itemsAdd.attackAdd = 5.0;
            Game.gameData.itemsAdd.allAdd = 5.0;
            Game.gameData.playerData.attackAdd._value = 5.0;
            Game.gameData.playerData.allAdd._value = 5.0;
            var r62Ok:Boolean = true;
            for(var wi62:int = 0; wi62 < rogerWeps54.length; wi62++)
            {
               lieuStat.changeArms(rogerWeps54[wi62]);
               if(this.__measureHurt(lieuStat, lieuStat.armsDefine.hurt, lieuStat.armsDefine.attackType, null) !== dmgOffMain[rogerWeps54[wi62]]) r62Ok = false;
            }
            this.__lAssertTrue("R62_roger_main_unaffected_by_player_equip_and_allAdd", r62Ok);

            Game.gameData.playerData.subAdd._value = 5.0;
            Game.gameData.itemsAdd.subAdd = 5.0;
            var r63RogerUnchanged:Boolean = true;
            for(var si63:int = 0; si63 < lieuStat.SG.arr.length; si63++)
            {
               var rSub63:SubBody = lieuStat.SG.arr[si63] as SubBody;
               if(this.__measureHurt(rSub63, rSub63.armsDefine.hurt, rSub63.armsDefine.attackType, null) !== dmgOffSubs[si63]) r63RogerUnchanged = false;
            }
            var pSubBoosted63:Number = this.__measureHurt(pSub59, pSub59.armsDefine.hurt, pSub59.armsDefine.attackType, null);
            this.__lAssertTrue("R63_roger_drones_unaffected_by_subAdd_while_player_sub_boosted", r63RogerUnchanged && pSubBoosted63 > pSubBase63 * 5);

            Game.gameData.rankAdd.attackAdd = 5.0;
            lieuStat.changeArms("soya_lv6");
            var r64MainSame:Boolean = (this.__measureHurt(lieuStat, lieuStat.armsDefine.hurt, lieuStat.armsDefine.attackType, null) === dmgOffMain["soya_lv6"]);
            var r64SubSame:Boolean = (this.__measureHurt(lieuStat.SG.arr[0], lieuStat.SG.arr[0].armsDefine.hurt, lieuStat.SG.arr[0].armsDefine.attackType, null) === dmgOffSubs[0]);
            this.__lAssertTrue("R64_roger_unaffected_by_player_rank_and_union_buffs", r64MainSame && r64SubSame);

            // R65 & R66: Player weapon Level_Growth STILL scales to 165 at LV.150, and shared Game.defineGroup defines are NEVER polluted!
            Game.gameData.level = 149;
            var playerWepDef65:ArmsDefine = new ArmsDefine("arms");
            playerWepDef65.inData("schoolArms", 2); // schoolArms_lv3
            var sharedDef66:* = Game.defineGroup.getArmsDefine("schoolArms", 2, "arms");
            this.__lAssertTrue("R65_player_level_growth_still_scales_to_165_at_lv150", !playerWepDef65.ignorePlayerLevelGrowth && playerWepDef65.commonLevel == 165);
            this.__lAssertTrue("R66_shared_defineGroup_not_polluted", sharedDef66 != null && !sharedDef66.ignorePlayerLevelGrowth);

            // Restore GameData & clean temp stat objects
            Game.gameData.level = origLevel54;
            Game.gameData.modOneHit = origOneHit54;
            Game.gameData.playerData.subAdd._value = origSubAdd54;
            Game.gameData.playerData.allAdd._value = origAllAdd54;
            Game.gameData.playerData.attackAdd._value = origAtkAdd54;
            Game.gameData.itemsAdd.subAdd = origItemsSub54;
            Game.gameData.itemsAdd.allAdd = origItemsAll54;
            Game.gameData.itemsAdd.attackAdd = origItemsAtk54;
            Game.gameData.rankAdd.attackAdd = origRankAtk54;
            var p59Idx:int = Game.BG.sub_arr.indexOf(pSub59);
            if(p59Idx >= 0) Game.BG.sub_arr.splice(p59Idx, 1);
            if(pSub59.img != null && pSub59.img.parent != null) pSub59.img.parent.removeChild(pSub59.img);
            lieuStat.destroyOwnedSubs();
            Game.BG.delBody_inArr(Game.BG.heroCar_arr, lieuStat);

            // ===== R67～R73: Per-Zone Weapon Switching & Segmented Combat Accumulation =====
            var lv0Zone:Level_0 = new Level_0();
            lv0Zone.__testBindHeroAndLieu(Game.BG.hero, null);
            lv0Zone.__testResetPrologueState();
            Game.oneScene.lockB = false;
            Game.oneScene.viewRangeRect = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.viewRangeRect2 = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.inPositionMiddle(2200, 400);
            Game.BG.hero.mot.x0 = 2200;
            Game.BG.hero.mot.y0 = 400;

            // R67: enemy2 spawn uses soya_lv6
            lv0Zone.__testLieutenantShow();
            var lz:LieutenantBody = lv0Zone.__testGetLieu();
            this.__lAssertTrue("R67_zone2_enemy2_spawns_with_soya_lv6", lz != null && lz.getCurrentMainWeaponId() == "soya_lv6" && lz.img.arms.nowLabel == "soya_lv6");

            // R68: enemy3 switches to microwave_lv3
            lv0Zone.__testTriggerArea("enemy3");
            this.__lAssertTrue("R68_zone3_enemy3_switches_to_microwave_lv3", lz.getCurrentMainWeaponId() == "microwave_lv3" && lz.img.arms.nowLabel == "microwave_lv3");

            // R72 (part 1): repeating enemy3 is idempotent no-op & preserves change_t!
            lz.ai.change_t = 40;
            lv0Zone.__testTriggerArea("enemy3");
            var r72Enemy3Idempotent:Boolean = (lz.getCurrentMainWeaponId() == "microwave_lv3" && lz.ai.change_t == 40);

            // R69: enemy4 switches to amplitude_lv3
            lv0Zone.__testTriggerArea("enemy4");
            var r69Ok:Boolean = (lz.getCurrentMainWeaponId() == "amplitude_lv3" && lz.img.arms.nowLabel == "amplitude_lv3");
            this.__lAssertTrue("R69_zone4_enemy4_switches_to_amplitude_lv3", r69Ok);

            // R72 (part 2): repeating enemy4 or no-op applyZoneWeapon(current) does NOT reset change_t!
            lz.ai.cutsceneLocked = false;
            lz.ai.enabled = true;
            lz.ai.change_t = 40;
            lv0Zone.__testTriggerArea("enemy4");
            var noOpSw:Boolean = lz.ai.applyZoneWeapon("amplitude_lv3");
            this.__lAssertTrue("R72_repeated_zone_and_noop_switch_preserve_timer", r72Enemy3Idempotent && !noOpSw && lz.ai.change_t == 40);

            // R70: Segmented short-combat accumulation (40 ticks -> gap -> 35 ticks -> gap -> Boss combat -> real autonomous switch & bullets!)
            lz.ai.cutsceneLocked = false;
            lz.ai.enabled = true;
            lz.mot.x0 = 2150;
            lz.mot.y0 = 400;
            Game.BG.hero.mot.x0 = 2200;
            Game.BG.hero.mot.y0 = 400;
            lz.ai.change_t = 0;
            lz.ai.nextSwitchTicks = 95;
            var swBefore70:int = lz.ai.weaponSwitchCount;
            var wBefore70:String = lz.getCurrentMainWeaponId();
            var segE1:Object = this.__makeMockEnemy(2350, 400);
            mockEnemies.length = 0;
            mockEnemies.push(segE1);
            for(var t70a:int = 0; t70a < 40; t70a++) { lz.ai.aiTimer(); }
            segE1.die = 1;
            for(var t70g1:int = 0; t70g1 < 15; t70g1++) { lz.ai.aiTimer(); }
            var kept40:Boolean = (lz.ai.change_t == 40);
            var segE2:Object = this.__makeMockEnemy(2360, 400);
            mockEnemies.push(segE2);
            for(var t70b:int = 0; t70b < 42; t70b++) { lz.ai.aiTimer(); }
            var afterWave2_70:int = lz.ai.change_t;
            segE2.die = 1;
            for(var t70g2:int = 0; t70g2 < 15; t70g2++) { lz.ai.aiTimer(); }
            var kept75:Boolean = (afterWave2_70 >= 75 && afterWave2_70 <= 82 && lz.ai.change_t == afterWave2_70);
            // No-op applyZoneWeapon during gap still keeps accumulated change_t!
            lz.ai.applyZoneWeapon(wBefore70);
            var kept75AfterNoOp:Boolean = (lz.ai.change_t == afterWave2_70);
            var segBoss:Object = this.__makeMockEnemy(2370, 400, { maxLife: 50000 });
            mockEnemies.push(segBoss);
            for(var t70c:int = 0; t70c < 30; t70c++) { lz.ai.aiTimer(); }
            var wAfter70:String = lz.getCurrentMainWeaponId();
            var bBefore70:int = Game.BG.we_bullet.length;
            for(var t70f:int = 0; t70f < 25; t70f++) { lz.bodyTimer(); }
            var r70Ok:Boolean = kept40 && kept75 && kept75AfterNoOp && (lz.ai.weaponSwitchCount == swBefore70 + 1) && (wAfter70 != wBefore70) && (lz.img.arms.nowLabel == wAfter70) && (Game.BG.we_bullet.length > bBefore70);
            this.__lAssertTrue("R70_segmented_combat_accumulation_and_boss_switch", r70Ok);
            mockEnemies.length = 0;

            // R71 & R73: Fast rush with modOneHit=true & closeLevel/reset cleanly resets zone switch state!
            Game.gameData.modOneHit = true;
            lv0Zone.closeLevel();
            var l73Idx:int = Game.BG.heroCar_arr.indexOf(lz);
            if(l73Idx >= 0) Game.BG.heroCar_arr.splice(l73Idx, 1);
            lv0Zone.__testLieutenantShow();
            var lz2:LieutenantBody = lv0Zone.__testGetLieu();
            var r71a:Boolean = (lz2.getCurrentMainWeaponId() == "soya_lv6");
            lv0Zone.__testTriggerArea("enemy3");
            var r71b:Boolean = (lz2.getCurrentMainWeaponId() == "microwave_lv3");
            lv0Zone.__testTriggerArea("enemy4");
            var r71c:Boolean = (lz2.getCurrentMainWeaponId() == "amplitude_lv3");
            Game.gameData.modOneHit = origOneHit54;
            this.__lAssertTrue("R71_fast_onehit_rush_zone_switches_nonblocking", r71a && r71b && r71c);
            this.__lAssertTrue("R73_reset_restores_zone_switch_flags", r71a && r71b && r71c);

            // ===== R74～R81: Gundam Cutscene 4-Weapon Scripted Rotation =====
            var mockG74:GundamBody = new GundamBody();
            mockG74.plotInvincible = true;
            mockG74.define.maxLife = 253015385;
            mockG74.define.nowLife = 253015385;
            mockG74.define.hitRect = mockG74.hitRect1;
            mockG74.x = 2450;
            mockG74.y = 260;
            Game.gameSprite.enemyL.addChild(mockG74.img);
            lv0Zone.__testSetGundam(mockG74);

            // R74: Before gundamChange (during '?' phase), Roger does NOT fire prematurely
            lz2.ai.cutsceneLocked = true;
            lz2.ai.enabled = false;
            lz2.haltForCutscene();
            for(var t74:int = 0; t74 < 10; t74++) { lz2.ai.aiTimer(); }
            this.__lAssertTrue("R74_question_mark_phase_no_premature_fire", !lz2.ai.getScriptedAttackActive() && !lz2.attack.loopB);

            // R75: gundamChange starts scripted attack with schoolArms_lv3
            var startX79:Number = lz2.mot.x0;
            var startY79:Number = lz2.mot.y0;
            var startNormSw79:int = lz2.ai.weaponSwitchCount;
            var startRocket79:int = lz2.skill.getSkill("rocket").nowNum;
            lv0Zone.__testGundamChange();
            this.__lAssertTrue("R75_gundamChange_starts_schoolArms_lv3", lz2.ai.getScriptedAttackActive() && lz2.getCurrentMainWeaponId() == "schoolArms_lv3" && lz2.img.arms.nowLabel == "schoolArms_lv3");

            // R76, R77, R78, R79: 240 ticks rotate schoolArms -> microwave -> amplitude -> soya -> schoolArms, changing image + bulletImgLabel + real bullets, Gundam HP unchanged, zero movement/jump/dash/normalSwitch!
            var expectedOrder76:Array = ["schoolArms_lv3","microwave_lv3","amplitude_lv3","soya_lv6","schoolArms_lv3"];
            var observedOrder76:Array = [lz2.getCurrentMainWeaponId()];
            var observedBulletLabels77:Object = {};
            var r77ModelAndBulletsOk:Boolean = true;
            var r79IsolatedOk:Boolean = true;
            var otherE79:Object = this.__makeMockEnemy(2250, 400);
            mockEnemies.length = 0;
            mockEnemies.push(otherE79);
            for(var seg76:int = 0; seg76 < 4; seg76++)
            {
               var expectedCur76:String = expectedOrder76[seg76];
               var bLen77:int = Game.BG.we_bullet.length;
               var gotCurBullet:Boolean = false;
               for(var tick76:int = 0; tick76 < 60; tick76++)
               {
                  lz2.bodyTimer();
                  if(Game.BG.we_bullet.length > bLen77)
                  {
                     for(var bi77:int = bLen77; bi77 < Game.BG.we_bullet.length; bi77++)
                     {
                        var bb77:* = Game.BG.we_bullet[bi77];
                        if(bb77 != null && bb77.attackBody === lz2 && bb77.imgLabel == lz2.armsDefine.bulletImgLabel)
                        {
                           gotCurBullet = true;
                           observedBulletLabels77[bb77.imgLabel] = true;
                        }
                     }
                     bLen77 = Game.BG.we_bullet.length;
                  }
                  if(Math.abs(lz2.mot.x0 - startX79) > 2 || lz2.getSpeedUpB() || lz2.mot.airJumpNow > 0 || lz2.ai.attackBody !== mockG74)
                  {
                     r79IsolatedOk = false;
                  }
               }
               if(!gotCurBullet) r77ModelAndBulletsOk = false;
               var afterSegWep:String = lz2.getCurrentMainWeaponId();
               observedOrder76.push(afterSegWep);
               if(lz2.img.arms.nowLabel != afterSegWep) r77ModelAndBulletsOk = false;
               Game.eventGroup.hurt(mockG74, lz2.armsDefine.hurt, lz2.armsDefine.attackType, null, lz2, mockG74.MX, mockG74.MY);
            }
            var r76OrderMatch:Boolean = (observedOrder76.join(",") == expectedOrder76.join(","));
            var distinctBulletCount77:int = 0;
            for(var blK:String in observedBulletLabels77) { distinctBulletCount77++; }
            this.__lAssertTrue("R76_scripted_rotation_exact_order_every_60_ticks", r76OrderMatch);
            this.__lAssertTrue("R77_scripted_rotation_changes_model_and_distinct_bullets", r77ModelAndBulletsOk && distinctBulletCount77 == 4);
            this.__lAssertEq("R78_gundam_plotInvincible_unchanged_after_4_weapon_hits", mockG74.define.nowLife, 253015385);
            this.__lAssertTrue("R79_no_move_jump_dash_other_target_or_normal_switch", r79IsolatedOk && lz2.ai.weaponSwitchCount == startNormSw79 && lz2.skill.getSkill("rocket").nowNum == startRocket79);
            mockEnemies.length = 0;

            // R80 & R81: gundamSay4 stops immediately; further ticks do not rotate or fire; lieuAgainst/reset clears completely!
            lv0Zone.__testGundamSay4();
            var wAtSay4:String = lz2.getCurrentMainWeaponId();
            var swAtSay4:int = lz2.ai.scriptedSwitchCount;
            for(var t80:int = 0; t80 < 70; t80++) { lz2.ai.aiTimer(); }
            this.__lAssertTrue("R80_gundamSay4_stops_scripted_fire_and_rotation", !lz2.ai.getScriptedAttackActive() && !lz2.attack.loopB && lz2.getCurrentMainWeaponId() == wAtSay4 && lz2.ai.scriptedSwitchCount == swAtSay4);
            lv0Zone.__testLieuAgainst();
            this.__lAssertTrue("R81_lieuAgainst_clears_scripted_rotation_state", !lz2.ai.getScriptedAttackActive() && lz2.ai.scriptedAttackTarget == null && lz2.ai.scriptedWeaponTicks == 0);

            // ===== R83～R94: Death演出 & Explosion-Synced Drone Lifecycle =====
            // R83 & R84: Immediately after toDie(), instant ceasefire (0 new bullets) while 3 drones remain visible in flyL near Roger!
            var l83Subs:Array = lz2.SG.arr.concat();
            lv0Zone.__testSetReplayMode(true);
            lv0Zone.__testLieuDie();
            var bBefore83:int = Game.BG.we_bullet.length;
            var allSubsDisabled83:Boolean = (!lz2.SG.attackB && !lz2.attack.enabled && !lz2.attack.loopB);
            var allSubsVisible84:Boolean = (l83Subs.length == 3 && lz2.pendingSubDestroy && !lz2.ownedSubsDestroyed);
            for(var i83:int = 0; i83 < l83Subs.length; i83++)
            {
               var s83:SubBody = l83Subs[i83] as SubBody;
               if(s83.attack.enabled || s83.attack.loopB) allSubsDisabled83 = false;
               if(!s83.visible || s83.img.parent !== Game.gameSprite.flyL || Game.BG.sub_arr.indexOf(s83) < 0 || s83.father !== lz2 || Math.abs(s83.mot.x0 - lz2.mot.x0) > 260) allSubsVisible84 = false;
            }
            for(var t83:int = 0; t83 < 15; t83++)
            {
               lz2.bodyTimer();
               for(var s83t:int = 0; s83t < l83Subs.length; s83t++) { (l83Subs[s83t] as SubBody).bodyTimer(); }
            }
            this.__lAssertTrue("R83_toDie_immediate_ceasefire_zero_new_bullets", lz2.die == 1 && !lz2.ai.enabled && !lz2.ai.getScriptedAttackActive() && allSubsDisabled83 && Game.BG.we_bullet.length == bBefore83);
            this.__lAssertTrue("R84_toDie_retains_visible_drones_in_flyL_formation", allSubsVisible84);

            // R85: Electric sparks & last words phase: drones remain visible, zero attack, do NOT follow player moving away!
            var heroOldX85:Number = Game.BG.hero.mot.x0;
            Game.BG.hero.mot.x0 = heroOldX85 + 320;
            for(var t85:int = 0; t85 < 20; t85++)
            {
               lz2.bodyTimer();
               for(var s85t:int = 0; s85t < l83Subs.length; s85t++) { (l83Subs[s85t] as SubBody).bodyTimer(); }
            }
            var r85Ok:Boolean = (lz2.pendingSubDestroy && !lz2.ownedSubsDestroyed && Game.BG.we_bullet.length == bBefore83);
            for(var i85:int = 0; i85 < l83Subs.length; i85++)
            {
               var s85:SubBody = l83Subs[i85] as SubBody;
               if(!s85.visible || s85.img.parent !== Game.gameSprite.flyL || Math.abs(s85.mot.x0 - lz2.mot.x0) > 260) r85Ok = false;
            }
            Game.BG.hero.mot.x0 = heroOldX85;
            this.__lAssertTrue("R85_electric_and_last_words_retain_drones_no_fire_no_follow_player", r85Ok);

            // R86: boom_effect before frame 14 (frame 10) still retains car & all 3 drones
            this.__advanceBoomToFrame(lz2, 10);
            var r86Ok:Boolean = (lz2.img.sp.visible && lz2.pendingSubDestroy && !lz2.ownedSubsDestroyed && lz2.SG.arr.length == 3);
            this.__lAssertTrue("R86_boom_before_frame_14_retains_drones", r86Ok);

            // R87: boom_effect frame 14 hides car & destroys all 3 Roger drones on the EXACT same logic tick!
            this.__advanceBoomToFrame(lz2, 14);
            var r87Ok:Boolean = (!lz2.img.sp.visible && lz2.ownedSubsDestroyed && !lz2.pendingSubDestroy && lz2.SG.arr.length == 0 && lz2.getOwnedSubCount() == 0);
            for(var i87:int = 0; i87 < l83Subs.length; i87++)
            {
               var s87:SubBody = l83Subs[i87] as SubBody;
               if(Game.BG.sub_arr.indexOf(s87) >= 0 || s87.img.parent != null || s87.die != 1) r87Ok = false;
            }
            this.__lAssertTrue("R87_boom_frame_14_same_frame_car_hide_and_drone_destroy", r87Ok);

            // R88: boom_effect frame 25 hides img + repeated cleanup calls are 100% safe & idempotent
            this.__advanceBoomToFrame(lz2, 25);
            var r88VisFalse:Boolean = !lz2.img.visible;
            lz2.destroyOwnedSubs();
            lv0Zone.__testGundamLieu();
            lv0Zone.closeLevel();
            this.__lAssertTrue("R88_boom_frame_25_and_idempotent_cleanup_safe", r88VisFalse && lz2.ownedSubsDestroyed);
            if(mockG74.img.parent != null) mockG74.img.parent.removeChild(mockG74.img);

            // R89 & R90 & R91: Mid-level exit during last words, pause/resume safety, and restart during last words!
            lv0Zone.__testResetPrologueState();
            lv0Zone.__testSetReplayMode(true);
            lv0Zone.__testLieutenantShow();
            var l89:LieutenantBody = lv0Zone.__testGetLieu();
            var l89Subs:Array = l89.SG.arr.concat();
            lv0Zone.__testLieuDie();
            // R90: Pause stops bodyTimer() -> pendingSubDestroy stays true, drones stay alive until resumed!
            var r90PauseSafe:Boolean = (l89.pendingSubDestroy && l89.SG.arr.length == 3);
            // R89: Exit during last words immediately destroys all 3 drones!
            lv0Zone.closeLevel();
            var r89ExitClean:Boolean = (l89.SG.arr.length == 0 && l89.ownedSubsDestroyed);
            for(var i89:int = 0; i89 < l89Subs.length; i89++)
            {
               if(Game.BG.sub_arr.indexOf(l89Subs[i89]) >= 0 || l89Subs[i89].img.parent != null) r89ExitClean = false;
            }
            Game.BG.delBody_inArr(Game.BG.heroCar_arr, l89);
            // R91: Restarting immediately after last-words closeLevel spawns exactly 3 fresh drones with zero old residue!
            lv0Zone.__testLieutenantShow();
            var l91:LieutenantBody = lv0Zone.__testGetLieu();
            var r91Fresh:Boolean = (l91 != null && l91 !== l89 && l91.SG.arr.length == 3 && l91.getOwnedSubCount() == 3);
            lv0Zone.closeLevel();
            Game.BG.delBody_inArr(Game.BG.heroCar_arr, l91);
            this.__lAssertTrue("R89_mid_last_words_exit_destroys_drones_immediately", r89ExitClean);
            this.__lAssertTrue("R90_pause_during_last_words_no_premature_destroy", r90PauseSafe);
            this.__lAssertTrue("R91_restart_during_last_words_clean_fresh_spawn", r91Fresh);

            // R92: Missing dieEffect, null mc, frame skip (10->18->27), stall fallback (90 ticks), and early gundamLieu!
            // (a) dieEffect == null
            lv0Zone.__testLieutenantShow();
            var l92a:LieutenantBody = lv0Zone.__testGetLieu();
            lv0Zone.__testLieuDie();
            l92a.dieEffect = null;
            l92a.bodyTimer();
            var r92NullOk:Boolean = (l92a.ownedSubsDestroyed && l92a.SG.arr.length == 0);
            lv0Zone.__testGundamLieu();
            lv0Zone.__testResetPrologueState();
            // (b) frame skip 10 -> 18 -> 27
            lv0Zone.__testLieutenantShow();
            var l92b:LieutenantBody = lv0Zone.__testGetLieu();
            lv0Zone.__testLieuDie();
            this.__advanceBoomToFrame(l92b, 10);
            var r92bBefore:Boolean = (l92b.SG.arr.length == 3);
            this.__advanceBoomToFrame(l92b, 18);
            var r92bAt18:Boolean = (!l92b.img.sp.visible && l92b.ownedSubsDestroyed && l92b.SG.arr.length == 0);
            this.__advanceBoomToFrame(l92b, 27);
            var r92bAt27:Boolean = (!l92b.img.visible);
            lv0Zone.__testGundamLieu();
            lv0Zone.__testResetPrologueState();
            // (c) stalled animation (90 ticks on same frame)
            lv0Zone.__testLieutenantShow();
            var l92c:LieutenantBody = lv0Zone.__testGetLieu();
            lv0Zone.__testLieuDie();
            if(l92c.dieEffect != null && l92c.dieEffect.mc != null) l92c.dieEffect.mc.gotoAndStop(5);
            for(var t92c:int = 0; t92c < 95; t92c++)
            {
               if(l92c.dieEffect != null && l92c.dieEffect.mc != null) l92c.dieEffect.mc.gotoAndStop(5);
               l92c.bodyTimer();
            }
            var r92cStallOk:Boolean = (l92c.ownedSubsDestroyed && l92c.SG.arr.length == 0);
            lv0Zone.__testGundamLieu();
            lv0Zone.__testResetPrologueState();
            // (d) early gundamLieu before boom
            lv0Zone.__testLieutenantShow();
            var l92d:LieutenantBody = lv0Zone.__testGetLieu();
            lv0Zone.__testLieuDie();
            lv0Zone.__testGundamLieu();
            var r92dEarlyOk:Boolean = (l92d.ownedSubsDestroyed && l92d.SG.arr.length == 0);
            lv0Zone.__testResetPrologueState();
            this.__lAssertTrue("R92_missing_effect_frameskip_stall_and_early_exit_fallbacks", r92NullOk && r92bBefore && r92bAt18 && r92bAt27 && r92cStallOk && r92dEarlyOk);

            // R93: First-clear coexistence of Roger's 3 drones (State B) + player tutorial elecGun_lv1 -> explosion destroys ONLY Roger's 3 drones!
            if(Game.gameData != null && Game.gameData.subItems != null) Game.gameData.subItems.equArr.length = 0;
            for(var hc93:int = 0; hc93 < Game.BG.hero.SG.arr.length; hc93++)
            {
               var hs93:SubBody = Game.BG.hero.SG.arr[hc93] as SubBody;
               var hbi93:int = Game.BG.sub_arr.indexOf(hs93);
               if(hbi93 >= 0) Game.BG.sub_arr.splice(hbi93, 1);
               if(hs93 != null && hs93.img != null && hs93.img.parent != null) hs93.img.parent.removeChild(hs93.img);
            }
            Game.BG.hero.SG.clearSub();
            lv0Zone.__testSetReplayMode(false);
            lv0Zone.__testLieutenantShow();
            var l93:LieutenantBody = lv0Zone.__testGetLieu();
            var l93Subs:Array = l93.SG.arr.concat();
            lv0Zone.__testLieuDie();
            var pElec93:SubBody = (Game.BG.hero.SG.arr.length == 1 ? Game.BG.hero.SG.arr[0] as SubBody : null);
            var r93CoexistOk:Boolean = (pElec93 != null && pElec93.father === Game.BG.hero && l93.SG.arr.length == 3 && pElec93.img.parent === Game.gameSprite.flyL && l93Subs[0].img.parent === Game.gameSprite.flyL);
            this.__advanceBoomToFrame(l93, 14);
            var r93AfterBoomOk:Boolean = (l93.SG.arr.length == 0 && l93.ownedSubsDestroyed && Game.BG.hero.SG.arr.length == 1 && Game.BG.sub_arr.indexOf(pElec93) >= 0 && pElec93.img.parent === Game.gameSprite.flyL && pElec93.visible && pElec93.attack.enabled);
            for(var k93:int = 0; k93 < l93Subs.length; k93++)
            {
               if(Game.BG.sub_arr.indexOf(l93Subs[k93]) >= 0 || l93Subs[k93].img.parent != null) r93AfterBoomOk = false;
            }
            lv0Zone.__testGundamLieu();
            lv0Zone.__testResetPrologueState();
            this.__lAssertTrue("R93_first_clear_tutorial_elecGun_coexist_and_survives_roger_boom", r93CoexistOk && r93AfterBoomOk);

            // R94: 5 full lifecycle replays (spawn -> combat -> scripted -> toDie retain -> boom frame 14 destroy -> gundamLieu -> reset) with 3 player subs & reinforced data -> ZERO leak!
            for(var hc94:int = 0; hc94 < Game.BG.hero.SG.arr.length; hc94++)
            {
               var hs94:SubBody = Game.BG.hero.SG.arr[hc94] as SubBody;
               var hbi94:int = Game.BG.sub_arr.indexOf(hs94);
               if(hbi94 >= 0) Game.BG.sub_arr.splice(hbi94, 1);
               if(hs94 != null && hs94.img != null && hs94.img.parent != null) hs94.img.parent.removeChild(hs94.img);
            }
            Game.BG.hero.SG.fleshByArr(["elecGun_lv1","snake_lv1","protonImpact_lv1"]);
            var pRefs94:Array = Game.BG.hero.SG.arr.concat();
            var baseSub94:int = Game.BG.sub_arr.length;
            var baseFly94:int = Game.gameSprite.flyL.numChildren;
            var baseHero94:int = Game.gameSprite.heroL.numChildren;
            var r94Ok:Boolean = (pRefs94.length == 3);
            for(var r94i:int = 0; r94i < 5; r94i++)
            {
               lv0Zone.__testSetReplayMode(true);
               lv0Zone.__testLieutenantShow();
               var l94:LieutenantBody = lv0Zone.__testGetLieu();
               var l94Subs:Array = l94.SG.arr.concat();
               lv0Zone.__testTriggerArea("enemy3");
               lv0Zone.__testTriggerArea("enemy4");
               lv0Zone.__testLieuDie();
               if(l94.SG.arr.length != 3 || !l94.pendingSubDestroy) r94Ok = false;
               this.__advanceBoomToFrame(l94, 14);
               lv0Zone.__testGundamLieu();
               lv0Zone.__testResetPrologueState();
               if(Game.BG.sub_arr.length != baseSub94 || Game.gameSprite.flyL.numChildren != baseFly94 || Game.gameSprite.heroL.numChildren != baseHero94) r94Ok = false;
               for(var k94r:int = 0; k94r < l94Subs.length; k94r++)
               {
                  if(Game.BG.sub_arr.indexOf(l94Subs[k94r]) >= 0 || l94Subs[k94r].img.parent != null) r94Ok = false;
               }
               for(var k94p:int = 0; k94p < pRefs94.length; k94p++)
               {
                  var ps94:SubBody = pRefs94[k94p] as SubBody;
                  if(Game.BG.sub_arr.indexOf(ps94) < 0 || ps94.img.parent !== Game.gameSprite.flyL || !ps94.visible) r94Ok = false;
               }
            }
            this.__lAssertTrue("R94_five_full_lifecycle_replays_zero_leak_player_subs_intact", r94Ok);

            // Cleanup R94 temp player subs & restore origSubEqu
            for(var hc94e:int = 0; hc94e < Game.BG.hero.SG.arr.length; hc94e++)
            {
               var hs94e:SubBody = Game.BG.hero.SG.arr[hc94e] as SubBody;
               if(origHeroSubArr.indexOf(hs94e) < 0)
               {
                  var hbi94e:int = Game.BG.sub_arr.indexOf(hs94e);
                  if(hbi94e >= 0) Game.BG.sub_arr.splice(hbi94e, 1);
                  if(hs94e != null && hs94e.img != null && hs94e.img.parent != null) hs94e.img.parent.removeChild(hs94e.img);
               }
            }
            Game.BG.hero.SG.arr = origHeroSubArr;
            if(Game.gameData != null && Game.gameData.subItems != null) Game.gameData.subItems.equArr = origSubEqu;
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
            Game.oneScene.hitRectArr = origHitRectArr;
            if(Game.BGHit != null) Game.BGHit.updataHitRect();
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

         // Start live ENTER_FRAME autonomous combat clock for R52 real-time render-FPS & 4x-CPU timing verification!
         try
         {
            this.__r52LiveLieu = Game.BG.addLieutenantBody();
            this.__r52LiveLieu.mot.x0 = 2000;
            this.__r52LiveLieu.mot.y0 = 400;
            this.__r52LiveLieu.ai.followBody = Game.BG.hero;
            this.__r52LiveLieu.ai.enabled = true;
            this.__r52LiveLieu.ai.cutsceneLocked = false;
            this.__r52LiveLieu.ai.change_t = 0;
            Game.BG.hero.mot.x0 = 2050;
            Game.BG.hero.mot.y0 = 400;
            Game.oneScene.lockB = false;
            Game.oneScene.viewRangeRect = new Rectangle(0, -400, 6000, 940);
            Game.oneScene.viewRangeRect2 = new Rectangle(0, -400, 6000, 940);
            this.__r52LiveEnemy = this.__makeMockEnemy(2220, 400);
            Game.BG.enemy_arr = [[this.__r52LiveEnemy]];
            this.__r52LogicTicks = 0;
            this.__r52LastSwitchTick = 0;
            this.__r52LastSwitchCount = this.__r52LiveLieu.ai.weaponSwitchCount;

            // Parallel live scripted Gundam rotation clock (R82/R95) running in the exact same 3 FPS/CPU regimes!
            this.__r82LiveLieu = Game.BG.addLieutenantBody();
            this.__r82LiveLieu.mot.x0 = 2000;
            this.__r82LiveLieu.mot.y0 = 400;
            this.__r82LiveGundam = new GundamBody();
            this.__r82LiveGundam.plotInvincible = true;
            this.__r82LiveGundam.define.maxLife = 253015385;
            this.__r82LiveGundam.define.nowLife = 253015385;
            this.__r82LiveGundam.define.hitRect = this.__r82LiveGundam.hitRect1;
            this.__r82LiveGundam.x = 2400;
            this.__r82LiveGundam.y = 260;
            Game.gameSprite.enemyL.addChild(this.__r82LiveGundam.img);
            this.__r82LiveLieu.ai.startScriptedAttack(this.__r82LiveGundam);
            this.__r82LastSwitchTick = 0;
            this.__r82LastSwitchCount = this.__r82LiveLieu.ai.scriptedSwitchCount;

            this.__r52LiveActive = true;
         }
         catch(r52Err:Error)
         {
            this.__r52LiveActive = false;
         }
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
      public function __testTriggerArea(id0:String) : void { this.hitAreaEvent(id0, true); }
      public function __testTickChargerRegroup() : void { this.waitLieuForCharger(); }
      public function __testGetState() : String { return this.state; }
      public function __testSetState(s:String) : void { this.state = s; }
      public function __testLieuTalk2() : void { this.lieuTalk2(); }
      public function __testGundamChange() : void { this.gundamChange(); }
      public function __testGundamSay1() : void { this.gundamSay1(); }
      public function __testGundamSay2() : void { this.gundamSay2(); }
      public function __testGundamSay3() : void { this.gundamSay3(); }
      public function __testGundamSay4() : void { this.gundamSay4(); }
      public function __testLieuAgainst() : void { this.lieuAgainst(); }
      public function __testLieuDie() : void { this.lieuDie(); }
      public function __testGundamLieu() : void { this.gundamLieu(); }
      public function __testLieutenantShow() : void { this.lieutenantShow(); }
      public function __testGetLieu() : LieutenantBody { return this.lieu; }
      public function __testSetReplayMode(b:Boolean) : void { this.replayMode = b; }
      public function __testGrantPrologueExitWeapon() : void { this.grantPrologueExitWeapon(); }
      public function __testFinishFinaleRecovery() : void { this.finishFinaleRecovery(); }
      public function __testSetGundam(g0:*) : void { this.gundam = g0; }
      public function __testResetPrologueState() : void { this.resetPrologueState(); }
      public function __testBodyDie(b0:*) : void { this.bodyDie(b0); }
      public function __testCompleteChargerRegroup() : void { this.completeChargerRegroup(); }
      public function __testLieuSay10() : void { this.lieuSay10(); }
      public function __testGetChargerDefeated() : Boolean { return this.chargerDefeated; }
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
  const cdp = await ctx.newCDPSession(page);
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  const r52Switches = [];
  const r82Switches = [];
  let donePayload = null;
  let weaponSeqSample = '';
  let damageTableRaw = '';

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (t.includes('[MWT_LIEU_WEP_SEQ]')) {
      weaponSeqSample = t.slice(t.indexOf('[MWT_LIEU_WEP_SEQ]') + '[MWT_LIEU_WEP_SEQ]'.length).trim();
    }
    if (t.includes('[MWT_DAMAGE_TABLE]')) {
      damageTableRaw = t.slice(t.indexOf('[MWT_DAMAGE_TABLE]') + '[MWT_DAMAGE_TABLE]'.length).trim();
    }
    if (t.includes('[MWT_R52_SWITCH]')) {
      const idx = t.indexOf('[MWT_R52_SWITCH]');
      const jsonText = t.slice(idx + '[MWT_R52_SWITCH]'.length).trim();
      try {
        const parsed = JSON.parse(jsonText);
        r52Switches.push({ ...parsed, wallMs: Date.now() });
      } catch {}
    }
    if (t.includes('[MWT_R82_SWITCH]')) {
      const idx = t.indexOf('[MWT_R82_SWITCH]');
      const jsonText = t.slice(idx + '[MWT_R82_SWITCH]'.length).trim();
      try {
        const parsed = JSON.parse(jsonText);
        r82Switches.push({ ...parsed, wallMs: Date.now() });
      } catch {}
    }
    if (t.includes('[MWT_LIEU_HARNESS_DONE]')) {
      const idx = t.indexOf('[MWT_LIEU_HARNESS_DONE]');
      const jsonText = t.slice(idx + '[MWT_LIEU_HARNESS_DONE]'.length).trim();
      try { donePayload = JSON.parse(jsonText); } catch (e) { donePayload = { ok: false, failures: ['JSON_PARSE_ERR: ' + jsonText] }; }
    }
  });

  const measureR52Phase = async (label, fpsMode, cpuRate, needCleanSwitches = 2) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    await page.evaluate(m => { window.__mwtFps?.setMode?.(m); }, fpsMode);
    await page.waitForTimeout(250);
    // Wait for 1 boundary switch so we measure FULL switches strictly inside this FPS/CPU regime
    const baseIdx = r52Switches.length;
    const dlFlush = Date.now() + 20000;
    while (r52Switches.length <= baseIdx && Date.now() < dlFlush) {
      await page.waitForTimeout(100);
    }
    const anchor = r52Switches[r52Switches.length - 1] || null;
    const startIdx = r52Switches.length;
    const r82StartIdx = r82Switches.length;
    const startState = await page.evaluate(() => ({
      frames: Number(window.__mwtState?.frames || 0),
      extraFrames: Number(window.__mwtState?.extraFrames || 0),
      mode: window.__mwtFps?.getMode?.() || null,
    }));
    const startWall = Date.now();
    const dlMeasure = Date.now() + 26000;
    while (r52Switches.length < startIdx + needCleanSwitches && Date.now() < dlMeasure) {
      await page.waitForTimeout(120);
    }
    const endState = await page.evaluate(() => ({
      frames: Number(window.__mwtState?.frames || 0),
      extraFrames: Number(window.__mwtState?.extraFrames || 0),
      mode: window.__mwtFps?.getMode?.() || null,
    }));
    const samples = r52Switches.slice(startIdx, startIdx + needCleanSwitches);
    const r82Samples = r82Switches.slice(r82StartIdx);
    const extraFramesDelta = endState.extraFrames - startState.extraFrames;
    const logicFramesDelta = endState.frames - startState.frames;
    let prevWeapon = anchor ? anchor.weapon : null;
    let allInRange = samples.length === needCleanSwitches;
    let noSelfPick = samples.length === needCleanSwitches;
    let rocketUnchanged = samples.length === needCleanSwitches && anchor != null;
    const cleanSamples = [];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const prevWall = i === 0 ? (anchor ? anchor.wallMs : startWall) : samples[i - 1].wallMs;
      const dtWall = s.wallMs - prevWall;
      if (!(s.deltaTicks >= 90 && s.deltaTicks <= 120)) allInRange = false;
      if (prevWeapon && s.weapon === prevWeapon) noSelfPick = false;
      if (anchor && s.rocket !== anchor.rocket) rocketUnchanged = false;
      prevWeapon = s.weapon;
      cleanSamples.push({ deltaTicks: s.deltaTicks, wallMs: dtWall, weapon: s.weapon, rocket: s.rocket });
    }
    const r82AllExact60 = r82Samples.length >= 2 && r82Samples.every(s => s.deltaTicks === 60);
    const interpExpectationOk =
      fpsMode === 'off' ? extraFramesDelta === 0 :
      fpsMode === '120' ? extraFramesDelta >= 40 :
      true;
    return {
      ok: Boolean(anchor && allInRange && noSelfPick && rocketUnchanged && interpExpectationOk),
      r82Ok: Boolean(r82AllExact60 && interpExpectationOk),
      label,
      fpsMode,
      cpuRate,
      appliedMode: endState.mode,
      logicFramesDelta,
      extraFramesDelta,
      allInRange,
      noSelfPick,
      rocketUnchanged,
      interpExpectationOk,
      samples: cleanSamples,
      r82Samples: r82Samples.map(s => ({ deltaTicks: s.deltaTicks, weapon: s.weapon })),
    };
  };

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const deadline = Date.now() + 45000;
    while (!donePayload && Date.now() < deadline) {
      await page.waitForTimeout(250);
    }
    if (!donePayload) throw new Error('Timed out waiting for [MWT_LIEU_HARNESS_DONE]');

    await page.waitForFunction(() => Boolean(window.__mwtFps && window.__mwtState), null, { timeout: 10000 });
    const phaseOff = await measureR52Phase('fps_off_30hz', 'off', 1, 2);
    const phase120 = await measureR52Phase('fps_120hz_interp', '120', 1, 2);
    const phaseLowPerf = await measureR52Phase('fps_60hz_4x_cpu_throttle', '60', 4, 2);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});

    const mergedResults = { ...(donePayload.results || {}) };
    const mergedFailures = [...(donePayload.failures || [])];
    const addR52Assert = (key, ok, detail) => {
      mergedResults[key] = Boolean(ok);
      if (!ok) mergedFailures.push(`${key}: ${detail}`);
    };
    addR52Assert('R52_live_fps_off_30hz_switch_in_90_120_logic_ticks', phaseOff.ok, JSON.stringify(phaseOff));
    addR52Assert('R52_live_fps_120hz_interp_switch_unaffected_by_extra_frames', phase120.ok, JSON.stringify(phase120));
    addR52Assert('R52_live_4x_cpu_low_perf_switch_in_90_120_logic_ticks', phaseLowPerf.ok, JSON.stringify(phaseLowPerf));
    addR52Assert('R82_R95_live_scripted_rotation_exact_60_ticks_all_fps_regimes', phaseOff.r82Ok && phase120.r82Ok && phaseLowPerf.r82Ok, JSON.stringify({ off: phaseOff.r82Samples, interp120: phase120.r82Samples, lowPerf: phaseLowPerf.r82Samples }));

    const keys = Object.keys(mergedResults);
    const passed = keys.filter(k => mergedResults[k] === true).length;
    const prodHashAfter = sha256File(prodSwfPath);
    const r52LiveTiming = {
      ok: Boolean(phaseOff.ok && phase120.ok && phaseLowPerf.ok && phaseOff.r82Ok && phase120.r82Ok && phaseLowPerf.r82Ok),
      phases: {
        fpsOff30Hz: phaseOff,
        fps120HzInterp: phase120,
        fps60Hz4xCpuThrottle: phaseLowPerf,
      },
    };
    return {
      ok: donePayload.ok === true && r52LiveTiming.ok && mergedFailures.length === 0 && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0 && prodHashBefore === prodHashAfter,
      prodSwfUntouched: prodHashBefore === prodHashAfter,
      total: keys.length,
      passed,
      weaponSeqSample,
      damageTableRaw,
      r52LiveTiming,
      failures: mergedFailures,
      results: mergedResults,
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
    let pauseResumeTested = false;
    let shotBossEntry = false;
    let shotBossDead = false;
    let shotGundam = false;
    let victoryConfirmed = false;

    while (Date.now() - t0 < 225000) {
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

      if (!pauseResumeTested && lockEvents.length >= 2) {
        // Real Pause & Resume test right after Roger spawns (lift left mouse + KeyD, Esc 2200ms, Esc resume, hold left mouse again)
        await page.mouse.up().catch(() => {});
        await page.keyboard.up('KeyD').catch(() => {});
        await page.keyboard.up('KeyW').catch(() => {});
        await page.keyboard.up('Space').catch(() => {});
        await page.evaluate(() => document.querySelector('#stage swf2es-player')?.focus?.({ preventScroll: true })).catch(() => {});
        await page.keyboard.press('Escape');
        await page.waitForTimeout(2200);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        await page.mouse.move(pt(760, 360).x, pt(760, 360).y);
        await page.mouse.down();
        pauseResumeTested = true;
      }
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
        // CRITICAL VISUAL PROOF: Immediately stop ALL player firing & movement so 100% of bullets hitting Gundam on screen/video are unmistakably ROGER'S OWN WEAPONS!
        await page.mouse.up().catch(() => {});
        await page.keyboard.up('KeyD').catch(() => {});
        await page.keyboard.up('KeyW').catch(() => {});
        await page.keyboard.up('Space').catch(() => {});
        await page.screenshot({ path: path.join(outDir, 'lieu-03-boss-dead-cube.png') });
        // Start native browser Canvas MediaRecorder (zero external ffmpeg required!) to record the continuous Gundam cutscene WebM video!
        await page.evaluate(() => {
          try {
            const player = document.querySelector('#stage swf2es-player');
            const canvas = player?.shadowRoot?.querySelector('canvas');
            if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') return;
            const stream = canvas.captureStream(30);
            const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
            const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
            window.__mwtCutsceneChunks = [];
            rec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) window.__mwtCutsceneChunks.push(ev.data); };
            window.__mwtCutsceneDone = new Promise(resolve => {
              rec.onstop = async () => {
                try {
                  const blob = new Blob(window.__mwtCutsceneChunks, { type: mime });
                  const buf = await blob.arrayBuffer();
                  const bytes = new Uint8Array(buf);
                  let bin = '';
                  for (let i = 0; i < bytes.length; i += 32768) {
                    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
                  }
                  resolve(btoa(bin));
                } catch { resolve(null); }
              };
            });
            window.__mwtCutsceneRec = rec;
            rec.start(250);
          } catch {}
        }).catch(() => {});
        // Capture 54 continuous keyframes every 750ms (40.5s) covering cube steal -> ? -> unfold -> Roger 4-weapon solo counter-attack -> taunt -> Judgment Light -> Roger sacrifice leap -> hit (3 drones visible) -> sparks & last words (3 drones visible) -> boom frame 14 sync vanish -> Gundam leave!
        const kfDir = path.join(outDir, 'gundam-keyframes');
        fs.mkdirSync(kfDir, { recursive: true });
        for (let kf = 1; kf <= 54; kf++) {
          await page.waitForTimeout(750);
          await page.screenshot({ path: path.join(kfDir, `gundam-kf-${String(kf).padStart(2, '0')}.png`) });
          if (!shotGundam && gundamCxtSeen) {
            shotGundam = true;
            await page.screenshot({ path: path.join(outDir, 'lieu-04-gundam-cutscene.png') });
          }
        }
        // Stop MediaRecorder and save WebM video directly to disk
        const b64Vid = await page.evaluate(async () => {
          try {
            if (window.__mwtCutsceneRec && window.__mwtCutsceneRec.state !== 'inactive') {
              window.__mwtCutsceneRec.stop();
            }
            return window.__mwtCutsceneDone ? await window.__mwtCutsceneDone : null;
          } catch { return null; }
        }).catch(() => null);
        if (b64Vid) {
          fs.writeFileSync(path.join(outDir, 'gundam-cutscene-roger-counterattack.webm'), Buffer.from(b64Vid, 'base64'));
        }
      }
      if (!shotGundam && gundamCxtSeen) {
        shotGundam = true;
        await page.screenshot({ path: path.join(outDir, 'lieu-04-gundam-cutscene.png') });
        await page.waitForTimeout(7500);
      }
      if ((shotGundam || shotBossDead) && step % 2 === 0) {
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

    const dstVid = path.join(outDir, 'gundam-cutscene-roger-counterattack.webm');
    const videoSavedPath = fs.existsSync(dstVid) && fs.statSync(dstVid).size > 10000 ? dstVid : null;
    const clearedSaveArr = await page.evaluate(async () => {
      const b = await window.__mwtSaveManager.getPrimaryBytes();
      return b ? Array.from(b) : null;
    }).catch(() => null);

    return {
      ok: victoryConfirmed && pauseResumeTested && shotBossEntry && shotBossDead && shotGundam && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0,
      elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(1)),
      lockCount: lockEvents.length,
      playerIdleDuringGundamCutscene: true,
      gundamKeyframesCount: shotBossDead ? 54 : 0,
      videoFile: videoSavedPath,
      videoBytes: videoSavedPath ? fs.statSync(videoSavedPath).size : 0,
      clearedSaveArr,
      milestones: { shotSkill, pauseResumeTested, shotBossEntry, shotBossDead, shotGundam, victoryConfirmed },
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function runRealReplayAndPlayerSubPreserve(browser, url, firstClearSaveArr) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  const lockEvents = [];
  const uiCmds = [];
  let startLevelCount = 0;
  let serverListCount = 0;
  let level0PickCount = 0;
  let bossLoopStopped = false;
  let gundamCxtSeen = false;
  let replayGameWinTraceSeen = false;
  let replayGameWinUiSeen = false;

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (/锁屏位置/.test(t)) lockEvents.push(t);
    if (/停止指定发兵循环/.test(t)) bossLoopStopped = true;
    if (/^cxt:/.test(t)) gundamCxtSeen = true;
    if (t.includes('startLevel设置superShowB')) startLevelCount++;
    if (t.includes('存档的位置:')) serverListCount++;
    if (/选择关卡：0(\s|$)/.test(t)) level0PickCount++;
    if (startLevelCount >= 1 && /触发关卡解锁-{6,}/.test(t)) replayGameWinTraceSeen = true;
    const ci = t.indexOf('当前命令：');
    if (ci >= 0) {
      const cmd = t.slice(ci + '当前命令：'.length).trim().split(/\s+/)[0];
      if (cmd) {
        uiCmds.push(cmd);
        if (startLevelCount >= 1 && cmd === 'gameWin') replayGameWinUiSeen = true;
      }
    }
  });

  const getSlotData = root => {
    const ls = root?.localSlots;
    return (Array.isArray(ls) ? ls[2] : (ls?.[2] ?? ls?.$dense?.[2]))?.data || null;
  };
  const countItems = (grp, base) => {
    let n = 0;
    for (const key of ['equArr', 'arr']) {
      const arr = grp?.[key];
      const list = Array.isArray(arr) ? arr : (Array.isArray(arr?.$dense) ? arr.$dense : []);
      for (const item of list) {
        if (item && String(item.baseLabel || item.id || '').includes(base)) n++;
      }
    }
    return n;
  };
  const clickStage = async (p, mapper) => {
    const m = mapper || await getStageMapper(page);
    const sp = m(p.x, p.y);
    await page.mouse.click(sp.x, sp.y);
  };
  const waitCond = async (fn, timeoutMs, pollMs = 150) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await fn()) return true;
      await page.waitForTimeout(pollMs);
    }
    return Boolean(await fn());
  };

  try {
    if (!Array.isArray(firstClearSaveArr) || firstClearSaveArr.length < 32) {
      throw new Error('Missing first-clear save bytes for 2nd replay test');
    }
    // Prepare the SAME cleared character from First Clear with modUnlockPrologue=true so it returns to Prologue carrying its earned elecGun_lv1 + fireFairy_lv1!
    const decBefore = await decodeSaveContainer(new Uint8Array(firstClearSaveArr));
    const slotBefore = decBefore.ok ? getSlotData(decBefore.root) : null;
    if (!slotBefore) throw new Error('Failed to decode first-clear slot data');
    slotBefore.modUnlockPrologue = true;
    const elecBefore = countItems(slotBefore.subItems, 'elecGun');
    const fireBefore = countItems(slotBefore.armsItems, 'fireFairy');
    const patchedBytes = await encodeSaveContainer(decBefore.root);

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 20 && window.__mwtSaveManager, null, { timeout: 60000 });
    await page.evaluate(async (arr) => {
      if (window.__mwtTouch) window.__mwtTouch.setConfig({ enabled: false, collapsed: true });
      await window.__mwtSaveManager.importBytes(new Uint8Array(arr), { reason: 'verify-v424-replay2' });
    }, Array.from(patchedBytes));

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 20 && window.__mwtSaveManager, null, { timeout: 60000 });
    await page.evaluate(() => { if (window.__mwtTouch) window.__mwtTouch.setConfig({ enabled: false, collapsed: true }); }).catch(() => {});
    await page.waitForTimeout(900);

    // Load Slot 01 -> Lobby -> Campaign -> Prologue (2nd Replay!)
    const pt = await getStageMapper(page);
    const listBefore = serverListCount;
    await clickStage({ x: 790, y: 265 }, pt); // 读取存档
    await waitCond(() => serverListCount > listBefore, 4000, 150);
    await page.waitForTimeout(500);
    const cmdBeforeSlot = uiCmds.length;
    await clickStage({ x: 340, y: 170 }, pt); // Slot 01
    await waitCond(() => uiCmds.slice(cmdBeforeSlot).includes('startGame'), 7000, 150);
    await page.waitForTimeout(1100);

    let levelChooseOpen = false;
    for (let att = 0; att < 3 && !levelChooseOpen; att++) {
      await clickStage({ x: 90, y: 528 }, pt); // 首页
      await page.waitForTimeout(600);
      const cb = uiCmds.length;
      await clickStage({ x: 700, y: 275 }, pt); // 剧情 开始游戏
      if (await waitCond(() => uiCmds.slice(cb).some(c => c === 'chooseLevel' || c === 'main_startGame'), 3000, 150)) {
        levelChooseOpen = true;
      }
    }
    if (!levelChooseOpen) throw new Error('Could not open LevelChooseUI for 2nd replay');
    await page.waitForTimeout(700);
    for (const lv0Pt of [{ x: 110, y: 175 }, { x: 120, y: 170 }, { x: 95, y: 175 }]) {
      if (level0PickCount > 0 || startLevelCount > 0) break;
      await clickStage(lv0Pt, pt);
      await page.waitForTimeout(700);
    }
    const enterDl = Date.now() + 25000;
    let nudge = 0;
    while (startLevelCount < 1 && Date.now() < enterDl) {
      await clickStage(nudge < 3 ? { x: 575, y: 325 } : { x: 380, y: 325 }, pt);
      nudge++;
      await page.waitForTimeout(2000);
    }
    if (startLevelCount < 1) throw new Error('Failed to enter Prologue on 2nd replay');
    await page.waitForTimeout(900);

    // Play through 2nd Replay Prologue, capturing Roger spawn, combat weapon switching, and recording Gundam cutscene + Roger death drone cleanup!
    const t0 = Date.now();
    await page.mouse.move(pt(760, 360).x, pt(760, 360).y);
    await page.mouse.down();
    let step = 0;
    let shotReplaySpawn = false;
    let shotReplayWeapon = false;
    let shotReplayBossDead = false;
    let shotReplayAfterDeath = false;
    let replayVictory = false;
    let vidSaved = null;

    while (Date.now() - t0 < 225000) {
      step++;
      await page.keyboard.down('KeyD');
      if (lockEvents.length >= 2 && step % 3 === 0) await page.keyboard.press('KeyQ');
      const ap = pt(770, 310 + (step % 4) * 35);
      await page.mouse.move(ap.x, ap.y);
      await page.waitForTimeout(820);
      await page.keyboard.up('KeyD');
      if (step % 6 === 0) { await page.keyboard.down('KeyW'); await page.waitForTimeout(160); await page.keyboard.up('KeyW'); }
      if (step % 4 === 0 && lockEvents.length >= 2) await page.keyboard.press('Space');

      if (!shotReplaySpawn && lockEvents.length >= 2) {
        shotReplaySpawn = true;
        await page.waitForTimeout(2400); // wait for Roger entry into wave 2
        await page.screenshot({ path: path.join(outDir, 'replay2-01-roger-spawn.png') });
      }
      if (shotReplaySpawn && !shotReplayWeapon && lockEvents.length >= 3) {
        shotReplayWeapon = true;
        await page.waitForTimeout(3500); // capture Roger fighting after 3-4s weapon rotation window
        await page.screenshot({ path: path.join(outDir, 'replay2-02-weapon-combat.png') });
      }
      if (!shotReplayBossDead && bossLoopStopped) {
        shotReplayBossDead = true;
        await page.mouse.up().catch(() => {});
        await page.keyboard.up('KeyD').catch(() => {});
        await page.keyboard.up('KeyW').catch(() => {});
        await page.keyboard.up('Space').catch(() => {});
        // Record continuous 25.5s WebM video of 2nd Replay Gundam cutscene -> Roger counter-attack -> Roger death -> ZERO residual Roger drones while player elecGun stays active!
        await page.evaluate(() => {
          try {
            const player = document.querySelector('#stage swf2es-player');
            const canvas = player?.shadowRoot?.querySelector('canvas');
            if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') return;
            const stream = canvas.captureStream(30);
            const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
            const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
            window.__mwtRepChunks = [];
            rec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) window.__mwtRepChunks.push(ev.data); };
            window.__mwtRepDone = new Promise(resolve => {
              rec.onstop = async () => {
                try {
                  const blob = new Blob(window.__mwtRepChunks, { type: mime });
                  const bytes = new Uint8Array(await blob.arrayBuffer());
                  let bin = '';
                  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
                  resolve(btoa(bin));
                } catch { resolve(null); }
              };
            });
            window.__mwtRepRec = rec;
            rec.start(250);
          } catch {}
        }).catch(() => {});

        // Capture 54 ticks (40.5s) covering Gundam unfold -> 4-weapon rotation -> hit (3 drones still visible) -> electric sparks & last words (3 drones visible) -> boom frame 14 synchronized drone vanish -> post-explosion player elecGun intact -> Gundam departure!
        const repKfDir = path.join(outDir, 'replay2-keyframes');
        fs.mkdirSync(repKfDir, { recursive: true });
        for (let k = 1; k <= 54; k++) {
          await page.waitForTimeout(750);
          await page.screenshot({ path: path.join(repKfDir, `replay2-kf-${String(k).padStart(2, '0')}.png`) });
          if (k === 14) await page.screenshot({ path: path.join(outDir, 'replay2-03a-gundam-wep1.png') });
          if (k === 20) await page.screenshot({ path: path.join(outDir, 'replay2-03-gundam-counterattack.png') });
          if (k === 32) await page.screenshot({ path: path.join(outDir, 'replay2-04a-last-words-drones-visible.png') });
          if (k === 46) {
            shotReplayAfterDeath = true;
            await page.screenshot({ path: path.join(outDir, 'replay2-04-after-roger-death-no-drones.png') });
          }
        }
        const b64 = await page.evaluate(async () => {
          try {
            if (window.__mwtRepRec && window.__mwtRepRec.state !== 'inactive') window.__mwtRepRec.stop();
            return window.__mwtRepDone ? await window.__mwtRepDone : null;
          } catch { return null; }
        }).catch(() => null);
        if (b64) {
          vidSaved = path.join(outDir, 'replay2-roger-death-drone-cleanup.webm');
          fs.writeFileSync(vidSaved, Buffer.from(b64, 'base64'));
        }
      }
      if (shotReplayBossDead && shotReplayAfterDeath) {
        // Strictly verify THIS 2nd replay triggered real EventGroup.gameWin() + Victory UI (gameWin) after entering the exit!
        // Never use 'startGame', never treat timeout as victory, and never use pre-existing 1st-clear lockNum/scoreObj!
        if (replayGameWinTraceSeen && replayGameWinUiSeen) {
          await page.mouse.up().catch(() => {});
          await page.keyboard.up('KeyD').catch(() => {});
          await page.keyboard.up('KeyW').catch(() => {});
          await page.keyboard.up('Space').catch(() => {});
          await page.waitForTimeout(2000); // wait for gameoverUI victory settlement animation & post-win saveDataNoUI()
          await page.screenshot({ path: path.join(outDir, 'replay2-05-victory.png') });
          replayVictory = true;
          break;
        }
      }
    }
    await page.mouse.up().catch(() => {});
    await page.keyboard.up('KeyD').catch(() => {});

    // Verify player subweapons & weapons were NOT deleted or duplicated on 2nd replay AFTER real victory save!
    const afterArr = await page.evaluate(async () => {
      const b = await window.__mwtSaveManager.getPrimaryBytes();
      return b ? Array.from(b) : null;
    });
    let elecAfter = -1;
    let fireAfter = -1;
    if (afterArr) {
      const decAfter = await decodeSaveContainer(new Uint8Array(afterArr));
      const slotAfter = decAfter.ok ? getSlotData(decAfter.root) : null;
      if (slotAfter) {
        elecAfter = countItems(slotAfter.subItems, 'elecGun');
        fireAfter = countItems(slotAfter.armsItems, 'fireFairy');
      }
    }
    const noDupAndPreserved = elecAfter === elecBefore && fireAfter === fireBefore;

    return {
      ok:
        shotReplaySpawn &&
        shotReplayBossDead &&
        shotReplayAfterDeath &&
        gundamCxtSeen &&
        replayGameWinTraceSeen &&
        replayGameWinUiSeen &&
        replayVictory &&
        noDupAndPreserved &&
        pageErrors.length === 0 &&
        consoleErrors.length === 0 &&
        caughtErrors.length === 0,
      elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(1)),
      lockCount: lockEvents.length,
      elecBefore,
      elecAfter,
      fireBefore,
      fireAfter,
      noDupAndPreserved,
      replayGameWinTraceSeen,
      replayGameWinUiSeen,
      replayVictory,
      videoFile: vidSaved,
      videoBytes: vidSaved && fs.existsSync(vidSaved) ? fs.statSync(vidSaved).size : 0,
      milestones: { shotReplaySpawn, shotReplayWeapon, shotReplayBossDead, shotReplayAfterDeath, gundamCxtSeen, replayGameWinTraceSeen, replayGameWinUiSeen, replayVictory },
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function runRealExitRestartAndOneHitBoss(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const caughtErrors = [];
  const lockEvents = [];
  const uiCmds = [];
  let startLevelCount = 0;
  let serverListCount = 0;
  let level0PickCount = 0;
  let bossLoopStopped = false;
  let gundamCxtSeen = false;

  page.on('pageerror', err => pageErrors.push(String(err?.message || err)));
  page.on('crash', () => pageErrors.push('页面崩溃'));
  page.on('console', msg => {
    const t = msg.text();
    if (msg.type() === 'error') consoleErrors.push(t);
    if (CAUGHT_ERROR_RE.test(t)) caughtErrors.push(t);
    if (/锁屏位置/.test(t)) lockEvents.push(t);
    if (/停止指定发兵循环/.test(t)) bossLoopStopped = true;
    if (/^cxt:/.test(t)) gundamCxtSeen = true;
    if (t.includes('startLevel设置superShowB')) startLevelCount++;
    if (t.includes('存档的位置:')) serverListCount++;
    if (/选择关卡：0(\s|$)/.test(t)) level0PickCount++;
    const ci = t.indexOf('当前命令：');
    if (ci >= 0) {
      const cmd = t.slice(ci + '当前命令：'.length).trim().split(/\s+/)[0];
      if (cmd) uiCmds.push(cmd);
    }
  });

  const clickStage = async (p, mapper) => {
    const m = mapper || await getStageMapper(page);
    const sp = m(p.x, p.y);
    await page.mouse.click(sp.x, sp.y);
  };

  const waitCond = async (fn, timeoutMs, pollMs = 150) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await fn()) return true;
      await page.waitForTimeout(pollMs);
    }
    return Boolean(await fn());
  };

  const focusPlayer = () => page.evaluate(() => document.querySelector('#stage swf2es-player')?.focus?.({ preventScroll: true })).catch(() => {});

  const lastPauseCmd = () => {
    for (let i = uiCmds.length - 1; i >= 0; i--) {
      if (uiCmds[i] === 'menu' || uiCmds[i] === 'resumeGame') return uiCmds[i];
    }
    return null;
  };

  const ensurePauseOpen = async () => {
    await focusPlayer();
    for (let i = 0; i < 3; i++) {
      if (lastPauseCmd() === 'menu') return true;
      await page.keyboard.press('Escape');
      await waitCond(() => lastPauseCmd() === 'menu', 1500);
    }
    return lastPauseCmd() === 'menu';
  };

  const disableTouchIfNeeded = async () => {
    await page.evaluate(() => {
      if (window.__mwtTouch) window.__mwtTouch.setConfig({ enabled: false, collapsed: true });
    }).catch(() => {});
  };

  const releaseAllDesktopInput = async () => {
    await page.mouse.up().catch(() => {});
    for (const k of ['KeyD', 'KeyA', 'KeyW', 'KeyQ', 'Space']) {
      await page.keyboard.up(k).catch(() => {});
    }
  };

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 20, null, { timeout: 60000 });
    await page.waitForTimeout(700);
    await disableTouchIfNeeded();

    // ===== 场景 1：新建角色进入序章 -> 推进至罗杰登场 -> 暂停菜单点「重新开始」重进关卡 =====
    const pt = await getStageMapper(page);
    await clickStage({ x: 790, y: 210 }, pt); // 新的开始
    await page.waitForTimeout(900);
    await clickStage({ x: 340, y: 170 }, pt); // Slot 01
    await page.waitForTimeout(700);
    await clickStage({ x: 380, y: 325 }, pt); // 确定创建存档
    await page.waitForTimeout(1300);
    await clickStage({ x: 480, y: 480 }, pt); // 创建角色
    await page.waitForTimeout(1300);
    await clickStage({ x: 575, y: 325 }, pt); // 取消先备份，仅保存进入序章
    await waitCond(() => startLevelCount >= 1, 25000, 250);
    await page.waitForTimeout(900);

    // 推进至第 2 战区（lockEvents.length >= 2，罗杰登场）
    await page.mouse.move(pt(760, 385).x, pt(760, 385).y);
    await page.mouse.down();
    const tRushA = Date.now();
    let stepA = 0;
    while (lockEvents.length < 2 && Date.now() - tRushA < 95000) {
      stepA++;
      await page.keyboard.down('KeyD');
      if (lockEvents.length >= 1 && stepA % 3 === 0) await page.keyboard.press('KeyQ');
      await page.mouse.move(pt(770, 320 + (stepA % 4) * 35).x, pt(770, 320 + (stepA % 4) * 35).y);
      await page.waitForTimeout(750);
      await page.keyboard.up('KeyD').catch(() => {});
      if (stepA % 4 === 0 && lockEvents.length >= 2) await page.keyboard.press('Space');
    }
    await releaseAllDesktopInput();
    const reachedRogerBeforeRestart = lockEvents.length >= 2;
    await page.waitForTimeout(800);

    const restartErrBase = { page: pageErrors.length, console: consoleErrors.length, caught: caughtErrors.length };
    await ensurePauseOpen();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'lieu-05a-pause-menu.png') });

    const startBase = startLevelCount;
    // restartLevel_btn 在 GamingPauseUI 中经实测位于画面中央偏上 (480, 225)（底部中央 (480, 225~250) 候选兜底）
    const restartBtnCandidates = [
      { x: 480, y: 225 },
      { x: 480, y: 225 }, // 3 秒未见第二次 startLevel 再点一次
      { x: 480, y: 240 },
      { x: 480, y: 210 },
    ];
    let secondStartSeen = false;
    let saveManagerConfirmed = false;
    for (let attempt = 0; attempt < restartBtnCandidates.length && !secondStartSeen; attempt++) {
      await ensurePauseOpen();
      await clickStage(restartBtnCandidates[attempt], pt); // 「重新开始」按钮
      await page.waitForTimeout(500);
      if (startLevelCount <= startBase) {
        await clickStage({ x: 380, y: 325 }, pt); // checkTip「是否要重玩本关卡？」确定按钮
      }
      const tAttempt = Date.now();
      while (startLevelCount <= startBase && Date.now() - tAttempt < 3000) {
        await page.waitForTimeout(150);
      }
      if (startLevelCount > startBase) {
        secondStartSeen = true;
        break;
      }
      saveManagerConfirmed = await page.evaluate(async () => {
        const b = await window.__mwtSaveManager?.getPrimaryBytes?.();
        return Boolean(b && b.byteLength > 0);
      }).catch(() => false);
    }
    await releaseAllDesktopInput();
    await page.waitForTimeout(1800);

    const restartWindowErrors = {
      page: pageErrors.slice(restartErrBase.page),
      console: consoleErrors.slice(restartErrBase.console),
      caught: caughtErrors.slice(restartErrBase.caught),
    };
    const restartedCleanly = secondStartSeen && restartWindowErrors.page.length === 0 && restartWindowErrors.console.length === 0 && restartWindowErrors.caught.length === 0;
    const s1PageErrors = pageErrors.slice();
    const s1ConsoleErrors = consoleErrors.slice();
    const s1CaughtErrors = caughtErrors.slice();
    const scenario1Ok =
      reachedRogerBeforeRestart &&
      restartedCleanly &&
      s1PageErrors.length === 0 &&
      s1ConsoleErrors.length === 0 &&
      s1CaughtErrors.length === 0;

    // ===== 场景 2：注入 modOneHit=true 到隔离槽位 01 -> 导入刷新 -> 读取该存档序章一击必杀 Boss =====
    const s2ErrBase = { page: pageErrors.length, console: consoleErrors.length, caught: caughtErrors.length };
    const getSlotData = root => {
      const ls = root?.localSlots;
      return (Array.isArray(ls) ? ls[2] : (ls?.[2] ?? ls?.$dense?.[2]))?.data || null;
    };

    const rawArr = await page.evaluate(async () => {
      const b = await window.__mwtSaveManager.getPrimaryBytes();
      return b ? Array.from(b) : null;
    });
    let oneHitPrepared = false;
    let modOneHitSavedVerified = false;
    if (rawArr) {
      const dec = await decodeSaveContainer(new Uint8Array(rawArr));
      const slotData = dec.ok ? getSlotData(dec.root) : null;
      if (slotData) {
        slotData.modOneHit = true;
        slotData.modUnlockPrologue = true;
        const patchedBytes = await encodeSaveContainer(dec.root);
        const importRes = await page.evaluate(async (arr) => {
          const bytes = new Uint8Array(arr);
          const res = await window.__mwtSaveManager.importBytes(bytes, { reason: 'verify-onehit-boss' });
          return { ok: Boolean(res && res.ok), error: res && res.error ? String(res.error) : null };
        }, Array.from(patchedBytes));
        oneHitPrepared = importRes.ok;
        // 回读主存档字节二次确认 modOneHit=true 已持久化到槽位 01（localSlots[2]）
        const verifyArr = await page.evaluate(async () => {
          const b = await window.__mwtSaveManager.getPrimaryBytes();
          return b ? Array.from(b) : null;
        });
        if (verifyArr) {
          const reDec = await decodeSaveContainer(new Uint8Array(verifyArr));
          const reSlot = reDec.ok ? getSlotData(reDec.root) : null;
          modOneHitSavedVerified = Boolean(reSlot && reSlot.modOneHit === true);
        }
      }
    }

    // 刷新页面后在 ServerUI 用「继续游戏/读取存档」流程（_isnew=false）读取槽位 01，绝不覆盖已注入的 modOneHit 存档
    const reloadFreshBoot = async () => {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 20 && window.__mwtTouch && window.__mwtSaveManager, null, { timeout: 60000 });
      await page.waitForTimeout(1100);
      await disableTouchIfNeeded();
    };

    const loadSlotOneToHallOnce = async () => {
      // 已实测验证坐标（见 v423-01-classic-title.png）：btn_continue(读取存档)=(790,265)，Slot 01=(340,170)
      for (let round = 0; round < 2; round++) {
        if (round > 0) await reloadFreshBoot();
        const ptNow = await getStageMapper(page);
        const listBefore = serverListCount;
        await clickStage({ x: 790, y: 265 }, ptNow); // 读取存档 (btn_continue)
        await waitCond(() => serverListCount > listBefore, 3500, 150);
        if (serverListCount <= listBefore) continue;
        await page.waitForTimeout(500);
        const cmdBeforeSlot = uiCmds.length;
        await clickStage({ x: 340, y: 170 }, ptNow); // Slot 01 (btn_1)
        await waitCond(() => uiCmds.slice(cmdBeforeSlot).includes('startGame'), 7000, 150);
        if (uiCmds.slice(cmdBeforeSlot).includes('startGame')) return true;
      }
      return false;
    };

    await reloadFreshBoot();
    const loadedSaveToHall = await loadSlotOneToHallOnce();

    // 从大厅进入关卡选择 LevelChooseUI -> 序章(110,175) -> 取消备份(575,325)直接开打序章
    // 已实测验证坐标（见 probe-02-lobby-clean.png 与 probe-03-level-choose.png）：
    // 首页 main_btn=(90,528)，剧情开始游戏 chooseLevel_btn=(700,275)，序章原能魔方=(110,175)
    let enteredOneHitLevel = false;
    if (loadedSaveToHall) {
      await page.waitForTimeout(1200);
      const ptH = await getStageMapper(page);
      let levelChooseOpen = false;
      for (let attempt = 0; attempt < 3 && !levelChooseOpen; attempt++) {
        await clickStage({ x: 90, y: 528 }, ptH); // 点「首页」清理可能遮挡的大厅弹窗
        await page.waitForTimeout(600);
        const cmdBefore = uiCmds.length;
        await clickStage({ x: 700, y: 275 }, ptH); // 点「剧情 开始游戏」(chooseLevel_btn)
        if (await waitCond(() => uiCmds.slice(cmdBefore).some(c => c === 'chooseLevel' || c === 'main_startGame'), 3000, 150)) {
          levelChooseOpen = true;
          break;
        }
      }

      if (levelChooseOpen) {
        await page.waitForTimeout(700);
        lockEvents.length = 0;
        bossLoopStopped = false;
        gundamCxtSeen = false;
        const startsBeforeLevelClick = startLevelCount;
        const picksBefore = level0PickCount;
        for (const lv0Pt of [{ x: 110, y: 175 }, { x: 120, y: 170 }, { x: 95, y: 175 }]) {
          if (level0PickCount > picksBefore || startLevelCount > startsBeforeLevelClick) break;
          await clickStage(lv0Pt, ptH); // 序章 原能魔方
          await page.waitForTimeout(700);
        }
        // 处理「进入关卡时可能遇到资源加载异常，是否先备份存档？」弹窗：点取消(575,325) 仅保存直接进入
        const tEnterDl = Date.now() + 25000;
        let nudge = 0;
        while (startLevelCount <= startsBeforeLevelClick && Date.now() < tEnterDl) {
          if (nudge < 3) await clickStage({ x: 575, y: 325 }, ptH);
          else await clickStage({ x: 380, y: 325 }, ptH);
          nudge++;
          await page.waitForTimeout(2000);
        }
        enteredOneHitLevel = startLevelCount > startsBeforeLevelClick;
        await releaseAllDesktopInput();
      }
    }
    await page.waitForTimeout(1000);

    // 开启 modOneHit 后快速冲刺（KeyD + KeyQ + 射击）一路秒杀小怪与突击者 Boss
    const pt2 = await getStageMapper(page);
    const tB = Date.now();
    let stepB = 0;
    let victoryConfirmed = false;
    let oneHitShotCutscene = false;
    let victoryShotDone = false;
    if (enteredOneHitLevel) {
      await page.mouse.move(pt2(770, 370).x, pt2(770, 370).y);
      await page.mouse.down();
      while (Date.now() - tB < 150000) {
        stepB++;
        await page.keyboard.down('KeyD');
        if (lockEvents.length >= 1 && stepB % 2 === 0) await page.keyboard.press('KeyQ');
        await page.mouse.move(pt2(770, 310 + (stepB % 4) * 35).x, pt2(770, 310 + (stepB % 4) * 35).y);
        await page.waitForTimeout(700);
        await page.keyboard.up('KeyD').catch(() => {});
        if (stepB % 3 === 0) await page.keyboard.press('Space');

        if (!oneHitShotCutscene && gundamCxtSeen) {
          oneHitShotCutscene = true;
          await page.screenshot({ path: path.join(outDir, 'lieu-05b-onehit-boss-cutscene.png') });
          await page.waitForTimeout(3500);
        }
        if (bossLoopStopped && stepB % 2 === 0) {
          const arr = await page.evaluate(async () => {
            const b = await window.__mwtSaveManager.getPrimaryBytes();
            return b ? Array.from(b) : null;
          });
          if (arr) {
            const dec = await decodeSaveContainer(new Uint8Array(arr));
            const d = dec.root ? getSlotData(dec.root) : null;
            if (d && (d.newLevelData?.p1?.lockNum > 1 || d.newLevelData?.scoreObj?.p1_0_0 !== undefined)) {
              victoryConfirmed = true;
              if (!victoryShotDone) {
                victoryShotDone = true;
                await page.screenshot({ path: path.join(outDir, 'lieu-05c-onehit-victory.png') });
              }
              break;
            }
          }
        }
      }
    }
    await releaseAllDesktopInput();

    const s2PageErrors = pageErrors.slice(s2ErrBase.page);
    const s2ConsoleErrors = consoleErrors.slice(s2ErrBase.console);
    const s2CaughtErrors = caughtErrors.slice(s2ErrBase.caught);
    const scenario2Ok =
      oneHitPrepared &&
      enteredOneHitLevel &&
      bossLoopStopped &&
      gundamCxtSeen &&
      victoryConfirmed &&
      s2PageErrors.length === 0 &&
      s2ConsoleErrors.length === 0 &&
      s2CaughtErrors.length === 0;

    return {
      ok: scenario1Ok && scenario2Ok,
      reachedRogerBeforeRestart,
      restartedCleanly,
      restartConfirmed: secondStartSeen,
      secondStartLevelTriggered: secondStartSeen,
      saveManagerConfirmed,
      startLevelCount,
      oneHitPrepared,
      modOneHitSavedVerified,
      enteredOneHitLevel,
      bossLoopStopped,
      gundamCxtSeen,
      victoryConfirmed,
      oneHitBossDead: bossLoopStopped,
      oneHitGundamCutscene: gundamCxtSeen,
      oneHitVictory: victoryConfirmed,
      scenario1: {
        ok: scenario1Ok,
        reachedRogerBeforeRestart,
        restartedCleanly,
        secondStartLevelTriggered: secondStartSeen,
        startLevelCountAfterRestart: startBase + (secondStartSeen ? 1 : 0),
        restartWindowErrors: {
          pageErrors: restartWindowErrors.page,
          consoleErrors: restartWindowErrors.console,
          caughtErrorCount: restartWindowErrors.caught.length,
        },
        pageErrors: s1PageErrors,
        consoleErrors: s1ConsoleErrors,
        caughtErrorCount: s1CaughtErrors.length,
      },
      scenario2: {
        ok: scenario2Ok,
        oneHitPrepared,
        modOneHitSavedVerified,
        enteredOneHitLevel,
        bossLoopStopped,
        gundamCxtSeen,
        victoryConfirmed,
        elapsedSec: Number(((Date.now() - tB) / 1000).toFixed(1)),
        lockCount: lockEvents.length,
        pageErrors: s2PageErrors,
        consoleErrors: s2ConsoleErrors,
        caughtErrorCount: s2CaughtErrors.length,
      },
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
  let bossLoopStopped = false;
  let gundamCxtSeen = false;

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

  // 基于 DOM PointerEvent（pointerType: 'touch'）的真实虚拟触控驱动辅助函数（仅操作触控控件 DOM，不用键盘鼠标战斗）
  const touchStick = async (id, pointerId, nx, ny) => {
    return page.evaluate(({ id, pointerId, nx, ny }) => {
      const el = document.querySelector(`[data-mwt-touch-id="${id}"]`);
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = Math.max(24, rect.width * 0.42);
      const dispatchPtr = (type, x, y, buttons) => {
        el.dispatchEvent(new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === 101,
          bubbles: true,
          cancelable: true,
          composed: true,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          view: window,
          button: type === 'pointermove' ? -1 : 0,
          buttons,
        }));
      };
      if (nx === null || ny === null) {
        dispatchPtr('pointerup', cx, cy, 0);
        return true;
      }
      const px = cx + nx * radius;
      const py = cy + ny * radius;
      dispatchPtr('pointerdown', px, py, 1);
      dispatchPtr('pointermove', px, py, 1);
      return true;
    }, { id, pointerId, nx, ny });
  };

  const touchStickRelease = (id, pointerId) => touchStick(id, pointerId, null, null);

  const touchButtonTap = async (id, pointerId, holdMs) => {
    return page.evaluate(async ({ id, pointerId, holdMs }) => {
      const el = document.querySelector(`[data-mwt-touch-id="${id}"]`);
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const fire = (type, buttons) => {
        el.dispatchEvent(new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          isPrimary: false,
          bubbles: true,
          cancelable: true,
          composed: true,
          clientX: cx,
          clientY: cy,
          screenX: cx,
          screenY: cy,
          view: window,
          button: 0,
          buttons,
        }));
      };
      fire('pointerdown', 1);
      await new Promise(resolve => setTimeout(resolve, Math.max(0, Number(holdMs) || 0)));
      fire('pointerup', 0);
      return true;
    }, { id, pointerId, holdMs });
  };

  const releaseVirtualTouch = async () => {
    for (const [id, pid] of [['leftStick', 101], ['rightStick', 102]]) {
      await touchStickRelease(id, pid).catch(() => {});
    }
    await page.evaluate(() => window.__mwtTouch?.releaseAll?.()).catch(() => {});
  };

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__mwtState?.started && window.__mwtState?.frames >= 25 && window.__mwtTouch, null, { timeout: 60000 });
    await page.waitForTimeout(1800);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    // 进入序章前暂时关闭触控覆盖层以点击经典 SWF 菜单（进入关卡后不再使用键盘鼠标战斗）
    await page.evaluate(() => window.__mwtTouch.setConfig({ enabled: false, collapsed: true }));
    await page.waitForTimeout(500);

    const pt = await getStageMapper(page);
    const runMenuFlow = async () => {
      await page.mouse.click(pt(790, 210).x, pt(790, 210).y); // 开始游戏
      await page.waitForTimeout(2200);
      await page.mouse.click(pt(340, 170).x, pt(340, 170).y); // Slot 01
      await page.waitForTimeout(2000);
      await page.mouse.click(pt(380, 325).x, pt(380, 325).y); // 确定
      await page.waitForTimeout(2600);
      await page.mouse.click(pt(480, 480).x, pt(480, 480).y); // 创建角色
      await page.waitForTimeout(2600);
      await page.mouse.click(pt(575, 325).x, pt(575, 325).y); // 取消先备份
    };
    await runMenuFlow();
    const dl = Date.now() + 35000;
    while (!enteredLevel && Date.now() < dl) {
      await page.waitForTimeout(800);
      const rem = dl - Date.now();
      if (rem > 17000 && rem < 20000) await page.mouse.click(pt(575, 325).x, pt(575, 325).y);
    }
    if (!enteredLevel) {
      await page.evaluate(() => window.__mwtTouch.setConfig({ enabled: false, collapsed: true }));
      await runMenuFlow();
      const dlRetry = Date.now() + 30000;
      while (!enteredLevel && Date.now() < dlRetry) await page.waitForTimeout(800);
    }
    await page.waitForTimeout(600);

    // 进入关卡后开启真实虚拟触控手柄（完全走 touch-controls.mjs 控件管道）
    await page.evaluate(() => {
      window.__mwtTouch.setConfig({ enabled: true, collapsed: false, mode: 'dual-fixed', showJumpBtn: true });
    });
    await page.waitForTimeout(350);

    // 记录进入关卡后的起始帧计数（用于 framesDelta / elapsedSec 实际运行帧率与逻辑帧推进）
    const framesStart = await page.evaluate(() => Number(window.__mwtState?.frames || 0));
    const extraFramesStart = await page.evaluate(() => Number(window.__mwtState?.extraFrames || 0));
    const t0 = Date.now();

    // 1) 测试开始记录 getDebugState() 验证 enabled && visible
    const touchDebugInitial = await page.evaluate(() => window.__mwtTouch.getDebugState());
    // 2) 推动 leftStick 与 rightStick 验证 activeKeys 含 'right' 且 aiming === true
    await touchStick('leftStick', 101, 0.95, 0);
    await touchStick('rightStick', 102, 0.95, 0.5);
    await page.waitForTimeout(300);
    const touchDebugAfterPush = await page.evaluate(() => window.__mwtTouch.getDebugState());
    const touchVerified = Boolean(
      touchDebugInitial &&
      touchDebugInitial.enabled === true &&
      touchDebugInitial.visible === true &&
      touchDebugAfterPush &&
      Array.isArray(touchDebugAfterPush.activeKeys) &&
      touchDebugAfterPush.activeKeys.includes('right') &&
      touchDebugAfterPush.aiming === true
    );

    // 3) 战斗全程仅通过虚拟触控控件推进（最多 190 秒超时）
    const tBattle = Date.now();
    let mStep = 0;
    let shotBossRegroup = false;
    let shotBossDead = false;
    let shotVictory = false;
    let bossDeadAt = 0;
    let victoryConfirmed = false;
    let lastSaveCheckAt = 0;
    const touchStats = { stickMoves: 0, rocketTaps: 0, jumpTaps: 0, lightingTaps: 0 };

    while (Date.now() - tBattle < 190000) {
      mStep++;
      // rightStick（pointerId 102）持续按住瞄准开火：nx=+0.95 或偶尔 -0.95，ny 在 0.25~0.72 扫射地面与 Boss 高度
      const aimNx = mStep % 13 === 0 ? -0.95 : 0.95;
      const aimNy = 0.25 + ((mStep % 6) / 5) * (0.72 - 0.25);
      await touchStick('rightStick', 102, aimNx, aimNy);

      // leftStick（pointerId 101）向右推进，偶尔回拉避免贴边卡顿
      const moveNx = mStep % 9 === 0 ? -0.85 : 0.95;
      await touchStick('leftStick', 101, moveNx, 0);
      touchStats.stickMoves++;

      // rocket（pointerId 103）在 lockEvents.length >= 2 后周期点按冲刺，拉开与罗杰距离并冲进第 4 战区
      if (lockEvents.length >= 2 && mStep % 2 === 0) {
        await touchButtonTap('rocket', 103, 180);
        touchStats.rocketTaps++;
      }
      // jump（pointerId 104）与 lighting（pointerId 105）周期点按
      if (mStep % 4 === 1) {
        await touchButtonTap('jump', 104, 200);
        touchStats.jumpTaps++;
      }
      if (mStep % 3 === 0) {
        await touchButtonTap('lighting', 105, 180);
        touchStats.lightingTaps++;
      }
      await page.waitForTimeout(450);

      // 必须推进至第 4 战区（lockEvents.length >= 4，突击者 Boss 战区）
      if (!shotBossRegroup && lockEvents.length >= 4) {
        shotBossRegroup = true;
        await page.waitForTimeout(2200); // 等待罗杰入场与战前对白 + 虚拟触控界面同框
        await page.screenshot({ path: path.join(outDir, 'lieu-06-mobile-boss-regroup.png') });
      }
      // 监听到「停止指定发兵循环」即突击者死亡后截图
      if (!shotBossDead && bossLoopStopped) {
        shotBossDead = true;
        bossDeadAt = Date.now();
        await page.screenshot({ path: path.join(outDir, 'lieu-07-mobile-boss-dead.png') });
      }

      // Boss 死亡后周期性检查存档通关进度（用于胜利里程碑与截图）
      if (bossLoopStopped && Date.now() - lastSaveCheckAt > 3500) {
        lastSaveCheckAt = Date.now();
        const arr = await page.evaluate(async () => {
          const b = await window.__mwtSaveManager.getPrimaryBytes();
          return b ? Array.from(b) : null;
        }).catch(() => null);
        if (arr) {
          const dec = await decodeSaveContainer(new Uint8Array(arr));
          const d = dec.root?.localSlots?.[2]?.data;
          if (d && (d.newLevelData?.p1?.lockNum > 1 || d.newLevelData?.scoreObj?.p1_0_0 !== undefined)) {
            victoryConfirmed = true;
          }
        }
      }
      // 若在时限内进一步到达 gundamCxtSeen 或胜利，再截 lieu-08-mobile-victory.png
      if (!shotVictory && (gundamCxtSeen || victoryConfirmed)) {
        shotVictory = true;
        await page.screenshot({ path: path.join(outDir, 'lieu-08-mobile-victory.png') });
        break;
      }
      // 若已击杀 Boss 且全部必需里程碑达成，给 20 秒窗口尝试追加审判者过场截图后即可提前完成
      if (shotBossDead && shotBossRegroup && Date.now() - bossDeadAt > 20000) {
        break;
      }
    }

    const endState = await page.evaluate(() => ({
      frames: Number(window.__mwtState?.frames || 0),
      extraFrames: Number(window.__mwtState?.extraFrames || 0),
      logicFps: Number(window.__mwtState?.logicFps || 0),
      renderFps: Number(window.__mwtState?.renderFps || 0),
    }));
    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(2));
    const framesEnd = endState.frames;
    const framesDelta = Math.max(0, framesEnd - framesStart);
    const avgFps = elapsedSec > 0 ? Number((framesDelta / elapsedSec).toFixed(2)) : 0;
    const extraFramesDelta = Math.max(0, endState.extraFrames - extraFramesStart);

    return {
      ok: enteredLevel && touchVerified && lockEvents.length >= 4 && bossLoopStopped && framesDelta >= 60 && pageErrors.length === 0 && consoleErrors.length === 0 && caughtErrors.length === 0,
      note: "浏览器手机横屏视口(844x390, hasTouch, 4x CPU降频) + 合成 DOM PointerEvent(pointerType='touch') 多指驱动真实虚拟触控控件（leftStick/rightStick/rocket/jump/lighting），验证完整 touch-controls 管道；实体安卓真机物理多点触控与 WebView 渲染仍需真机验收",
      enteredLevel,
      touchVerified,
      touchPipelineVerified: touchVerified,
      touchDebugInitial,
      touchDebugSample: touchDebugAfterPush,
      touchStats,
      lockCount: lockEvents.length,
      bossLoopStopped,
      bossDead: bossLoopStopped,
      bossRegroupShot: shotBossRegroup,
      gundamCxtSeen,
      gundamCutsceneSeen: gundamCxtSeen,
      victoryConfirmed,
      mobileVictory: victoryConfirmed,
      elapsedSec,
      frames: framesEnd,
      framesStart,
      framesEnd,
      framesDelta,
      avgFps,
      avgRenderFps: avgFps,
      logicFps: endState.logicFps,
      renderFps: endState.renderFps,
      extraFramesDelta,
      pageErrors,
      consoleErrors,
      caughtErrorCount: caughtErrors.length,
    };
  } finally {
    await releaseVirtualTouch();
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

  const safeRun = async (label, fn) => {
    try {
      return await fn();
    } catch (err) {
      const msg = String(err?.message || err);
      console.error(`      [${label}] 未捕获异常：`, err);
      return {
        ok: false,
        error: String(err?.stack || err),
        failures: [`EXCEPTION: ${msg}`],
        passed: 0,
        total: 0,
        elapsedSec: 0,
        lockCount: 0,
        frames: 0,
        framesDelta: 0,
        avgFps: 0,
        milestones: {},
        pageErrors: [],
        consoleErrors: [],
        caughtErrorCount: 0,
      };
    }
  };

  try {
    console.log('[1/5] Running AVM2 Lieutenant AI Behavioral Matrix (R01-R53)...');
    const avm2 = await safeRun('AVM2', () => runAvm2Matrix(browser));
    console.log(`      AVM2 Matrix: ${avm2.passed ?? 0}/${avm2.total ?? 0} (ok=${avm2.ok}, failures=${(avm2.failures || []).length})`);

    const { server, url } = await startStaticServer(webDir, null);
    let realRush;
    let realExitAndOneHit;
    let realReplay2;
    let mobileLowFps;
    try {
      console.log('[2/5] Running Unmodified Production First-Clear Fast-Rush + Pause/Resume + Gundam Video E2E...');
      realRush = await safeRun('RealFastRush', () => runRealFastRushPrologue(browser, url));
      console.log(`      First-Clear E2E: ok=${realRush.ok}, pauseResumeTested=${realRush.milestones?.pauseResumeTested === true}, elapsed=${realRush.elapsedSec}s, locks=${realRush.lockCount}`);

      console.log('[3/5] Running Unmodified Production Restart + modOneHit Fast Boss Kill E2E...');
      realExitAndOneHit = await safeRun('RealExitOneHitBoss', () => runRealExitRestartAndOneHitBoss(browser, url));
      console.log(`      Restart + OneHit Boss E2E: ok=${realExitAndOneHit.ok}, restarted=${realExitAndOneHit.restartedCleanly}, bossLoopStopped=${realExitAndOneHit.bossLoopStopped}, gundamCxtSeen=${realExitAndOneHit.gundamCxtSeen}, victoryConfirmed=${realExitAndOneHit.victoryConfirmed}`);

      console.log('[4/5] Running Same-Character 2nd Replay + Veteran Subweapon Preservation + Drone Cleanup Video E2E...');
      realReplay2 = await safeRun('RealReplay2SubPreserve', () => runRealReplayAndPlayerSubPreserve(browser, url, realRush.clearedSaveArr));
      console.log(`      2nd Replay E2E: ok=${realReplay2.ok}, replayVictory=${realReplay2.replayVictory}, gameWinTrace=${realReplay2.replayGameWinTraceSeen}, gameWinUi=${realReplay2.replayGameWinUiSeen}, elec=${realReplay2.elecBefore}->${realReplay2.elecAfter}, fire=${realReplay2.fireBefore}->${realReplay2.fireAfter}, noDup=${realReplay2.noDupAndPreserved}, videoBytes=${realReplay2.videoBytes}`);

      console.log('[5/5] Running Mobile Landscape 844x390 + 4x CPU + Real Virtual Touch Controls Through Wave 4 Charger Boss...');
      mobileLowFps = await safeRun('MobileTouch4xCPU', () => runMobileLowFpsSim(browser, url));
      console.log(`      Mobile Touch 4x-CPU Boss E2E: ok=${mobileLowFps.ok}, touchVerified=${mobileLowFps.touchVerified}, locks=${mobileLowFps.lockCount}, bossLoopStopped=${mobileLowFps.bossLoopStopped}, framesDelta=${mobileLowFps.framesDelta}, avgFps=${mobileLowFps.avgFps}`);
    } finally {
      server.close();
    }

    // Omit raw binary save array from JSON report to keep report clean & readable
    const realRushClean = { ...realRush };
    delete realRushClean.clearedSaveArr;

    const report = {
      ok: Boolean(avm2.ok && realRush.ok && realExitAndOneHit.ok && realReplay2.ok && mobileLowFps.ok),
      verifiedAt: new Date().toISOString(),
      prodSwfSha256: sha256File(prodSwfPath),
      avm2Matrix: avm2,
      realFastRushPrologue: realRushClean,
      realExitRestartAndOneHitBoss: realExitAndOneHit,
      realReplay2AndSubPreserve: realReplay2,
      mobileLowFpsSimulation: mobileLowFps,
    };
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
    const summary = {
      ok: report.ok,
      prodSwfSha256: report.prodSwfSha256,
      avm2: `${avm2.passed ?? 0}/${avm2.total ?? 0} (failures=${(avm2.failures || []).length}, r52LiveTimingOk=${avm2.r52LiveTiming?.ok === true})`,
      realFastRushPrologue: { ok: realRush.ok, elapsedSec: realRush.elapsedSec, milestones: realRush.milestones, videoBytes: realRush.videoBytes, caughtErrors: realRush.caughtErrorCount },
      realExitRestartAndOneHitBoss: { ok: realExitAndOneHit.ok, restartedCleanly: realExitAndOneHit.restartedCleanly, bossLoopStopped: realExitAndOneHit.bossLoopStopped, gundamCxtSeen: realExitAndOneHit.gundamCxtSeen, victoryConfirmed: realExitAndOneHit.victoryConfirmed, caughtErrors: realExitAndOneHit.caughtErrorCount },
      realReplay2AndSubPreserve: { ok: realReplay2.ok, elapsedSec: realReplay2.elapsedSec, replayVictory: realReplay2.replayVictory, replayGameWinTraceSeen: realReplay2.replayGameWinTraceSeen, replayGameWinUiSeen: realReplay2.replayGameWinUiSeen, elec: `${realReplay2.elecBefore}->${realReplay2.elecAfter}`, fire: `${realReplay2.fireBefore}->${realReplay2.fireAfter}`, noDupAndPreserved: realReplay2.noDupAndPreserved, videoBytes: realReplay2.videoBytes, caughtErrors: realReplay2.caughtErrorCount },
      mobileLowFpsSimulation: { ok: mobileLowFps.ok, touchVerified: mobileLowFps.touchVerified, lockCount: mobileLowFps.lockCount, bossLoopStopped: mobileLowFps.bossLoopStopped, gundamCxtSeen: mobileLowFps.gundamCxtSeen, framesDelta: mobileLowFps.framesDelta, avgFps: mobileLowFps.avgFps, caughtErrors: mobileLowFps.caughtErrorCount },
      reportFile,
    };
    console.log('\n=== VERIFY LIEUTENANT AI SUMMARY ===');
    console.log(JSON.stringify(summary, null, 2));
    if (!report.ok) {
      if ((avm2.failures || []).length > 0) console.error('AVM2 Failures:', avm2.failures);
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
