package body.lieutenant
{
   import body.skill.OneSkill;
   import flash.geom.Rectangle;
   
   public class Lieutenant_AI
   {
      
      public static const DIST_NORMAL_MAX:Number = 250;
      
      public static const DIST_FOLLOW_EXIT:Number = 180;
      
      public static const DIST_CHASE_ENTER:Number = 450;
      
      public static const DIST_CHASE_EXIT:Number = 300;
      
      public static const DIST_RELOCATE_ENTER:Number = 800;
      
      public static const MAX_ENGAGE_RANGE:Number = 780;
      
      public static const STUCK_ESCALATE_TICKS:int = 36;
      
      public static const STUCK_RELOCATE_TICKS:int = 75;
      
      public static const RELOCATE_COOLDOWN_TICKS:int = 90;
      
      public static const WEAPON_SWITCH_MIN_TICKS:int = 90;
      
      public static const WEAPON_SWITCH_MAX_TICKS:int = 120;
      
      public static const SCRIPTED_WEAPON_ROTATION:Array = ["schoolArms_lv3","microwave_lv3","amplitude_lv3","soya_lv6"];
      
      public static const SCRIPTED_WEAPON_SWITCH_TICKS:int = 60;
      
      internal var BB:LieutenantBody;
      
      public var followBody:*;
      
      public var attackBody:*;
      
      public var state:String = "noing";
      
      public var moveMode:String = "normal";
      
      public var nextTime:Number = 0;
      
      public var next_t:Number = 0;
      
      public var followTime:Number = 0;
      
      public var follow_t:Number = 0;
      
      public var choose_t:int = 0;
      
      public var skill_t:int = 0;
      
      public var change_t:int = 0;
      
      public var nextSwitchTicks:int = 90;
      
      public var weaponSwitchCount:int = 0;
      
      public var lastSwitchedWeapon:String = "";
      
      public var jumpNum:int = 2;
      
      public var plasmaNum:int = 2;
      
      public var speedUpNum:int = 2;
      
      public var followB:Boolean = true;
      
      public var shootB:Boolean = true;
      
      public var enabled:Boolean = true;
      
      public var cutsceneLocked:Boolean = false;
      
      public var scriptedAttackTarget:* = null;
      
      public var scriptedAttackTicks:int = 0;
      
      public var scriptedWeaponTicks:int = 0;
      
      public var scriptedWeaponIndex:int = 0;
      
      public var scriptedSwitchCount:int = 0;
      
      private var weaponsActive:Boolean = false;
      
      private var dashCooldown:int = 0;
      
      private var jumpCooldown:int = 0;
      
      private var plasmaCooldown:int = 0;
      
      private var searchCooldown:int = 0;
      
      private var relocateCooldown:int = 0;
      
      private var stuckTicks:int = 0;
      
      private var stuckAnchorDist:Number = -1;
      
      private var lastLockB:Boolean = false;
      
      private var lastLockLeft:Number = NaN;
      
      private var lastLockRight:Number = NaN;
      
      public function Lieutenant_AI(_BB:*)
      {
         super();
         this.BB = _BB;
         this.nextSwitchTicks = this.rollNextSwitchTicks();
      }
      
      private function rollNextSwitchTicks() : int
      {
         return WEAPON_SWITCH_MIN_TICKS + int(Math.random() * (WEAPON_SWITCH_MAX_TICKS - WEAPON_SWITCH_MIN_TICKS + 1));
      }
      
      public function resetNormalSwitchTimer() : void
      {
         this.change_t = 0;
         this.nextSwitchTicks = this.rollNextSwitchTicks();
      }
      
      public function applyZoneWeapon(weaponId:String) : Boolean
      {
         if(this.BB == null || this.BB.die > 0 || weaponId == null || weaponId == "")
         {
            return false;
         }
         var switched:Boolean = this.BB.equipWeaponIfDifferent(weaponId);
         this.resetNormalSwitchTimer();
         if(switched)
         {
            this.lastSwitchedWeapon = weaponId;
            ++this.weaponSwitchCount;
         }
         if(this.weaponsActive && this.attackBody != null && !this.cutsceneLocked && this.enabled && this.isValidEnemy(this.attackBody))
         {
            this.BB.inMouseXY(this.attackBody.MX,this.attackBody.MY);
            this.BB.attack.startAttack();
         }
         return switched;
      }
      
      public function resetRuntimeState() : void
      {
         this.scriptedAttackTarget = null;
         this.scriptedAttackTicks = 0;
         this.scriptedWeaponTicks = 0;
         this.scriptedWeaponIndex = 0;
         this.moveMode = "normal";
         this.weaponsActive = false;
         this.stuckTicks = 0;
         this.stuckAnchorDist = -1;
         this.follow_t = 0;
         this.choose_t = 0;
         this.searchCooldown = 0;
      }
      
      public function isValidScriptedTarget(target:*) : Boolean
      {
         if(target == null)
         {
            return false;
         }
         try
         {
            if(target.die != 0)
            {
               return false;
            }
            if(target.img == null || target.img.parent == null || !target.img.visible)
            {
               return false;
            }
            if(target.mot == null)
            {
               return false;
            }
            var tx:Number = Number(target.MX);
            var ty:Number = Number(target.MY);
            if(!isFinite(tx) || !isFinite(ty))
            {
               return false;
            }
         }
         catch(err:Error)
         {
            return false;
         }
         return true;
      }
      
      public function startScriptedAttack(target:*) : Boolean
      {
         if(this.BB == null || this.BB.die > 0 || !this.isValidScriptedTarget(target))
         {
            this.stopScriptedAttack();
            return false;
         }
         this.cutsceneLocked = true;
         this.enabled = false;
         this.BB.toStop();
         this.BB.cancelSpeedUp(true);
         if(this.BB.mot != null && this.BB.mot.vy0 < 0)
         {
            this.BB.mot.vy0 = 0;
            if(this.BB.mot.vy < 0)
            {
               this.BB.mot.vy = 0;
            }
         }
         this.stuckTicks = 0;
         this.stuckAnchorDist = -1;
         this.change_t = 0;
         this.scriptedAttackTarget = target;
         this.scriptedAttackTicks = 0;
         this.scriptedWeaponTicks = 0;
         this.scriptedWeaponIndex = 0;
         this.scriptedSwitchCount = 0;
         this.attackBody = target;
         var initScriptedWep:String = String(SCRIPTED_WEAPON_ROTATION[0]);
         if(this.BB.equipWeaponIfDifferent(initScriptedWep))
         {
            ++this.scriptedSwitchCount;
            this.lastSwitchedWeapon = initScriptedWep;
         }
         this.aimAndFireScriptedTarget();
         return this.scriptedAttackTarget != null;
      }
      
      public function stopScriptedAttack() : void
      {
         this.scriptedAttackTarget = null;
         this.scriptedAttackTicks = 0;
         this.scriptedWeaponTicks = 0;
         this.scriptedWeaponIndex = 0;
         if(this.BB != null)
         {
            this.stopAllAttackNow();
         }
         else
         {
            this.weaponsActive = false;
            this.attackBody = null;
         }
      }
      
      public function getScriptedAttackActive() : Boolean
      {
         return this.scriptedAttackTarget != null && this.isValidScriptedTarget(this.scriptedAttackTarget);
      }
      
      private function aimAndFireScriptedTarget() : void
      {
         if(this.BB == null || this.BB.die > 0 || !this.isValidScriptedTarget(this.scriptedAttackTarget))
         {
            this.stopScriptedAttack();
            return;
         }
         this.BB.toStop();
         var tx:Number = Number(this.scriptedAttackTarget.MX);
         var ty:Number = Number(this.scriptedAttackTarget.MY);
         if(this.BB.mot != null && this.BB.img != null)
         {
            if(tx >= this.BB.mot.x0)
            {
               this.BB.img.flipToLeft();
            }
            else
            {
               this.BB.img.flipToRight();
            }
         }
         this.attackBody = this.scriptedAttackTarget;
         this.BB.inMouseXY(tx,ty);
         this.BB.attack.startAttack();
         this.BB.SG.attackAll();
         this.weaponsActive = true;
      }
      
      private function tickScriptedAttack() : void
      {
         if(this.BB == null || this.BB.die > 0 || !this.isValidScriptedTarget(this.scriptedAttackTarget))
         {
            this.stopScriptedAttack();
            return;
         }
         ++this.scriptedAttackTicks;
         ++this.scriptedWeaponTicks;
         if(this.scriptedWeaponTicks >= SCRIPTED_WEAPON_SWITCH_TICKS)
         {
            this.scriptedWeaponTicks = 0;
            this.scriptedWeaponIndex = (this.scriptedWeaponIndex + 1) % SCRIPTED_WEAPON_ROTATION.length;
            var nextWep:String = String(SCRIPTED_WEAPON_ROTATION[this.scriptedWeaponIndex]);
            if(this.BB.equipWeaponIfDifferent(nextWep))
            {
               ++this.scriptedSwitchCount;
               this.lastSwitchedWeapon = nextWep;
            }
         }
         this.aimAndFireScriptedTarget();
      }
      
      public function aiPan() : *
      {
         if(this.state != "noing")
         {
            if(this.state != "order")
            {
               if(this.state != "nextDelaying")
               {
                  if(this.state == "no")
                  {
                  }
               }
            }
         }
      }
      
      private function stopAllAttackNow() : void
      {
         if(this.weaponsActive || this.attackBody != null || (this.BB != null && this.BB.attack != null && (this.BB.attack.loopB || this.BB.attack.state != "stoping")))
         {
            this.BB.stopWeapons();
         }
         this.weaponsActive = false;
         this.attackBody = null;
      }
      
      private function syncAirWallState() : void
      {
         if(this.BB == null || this.BB.mot == null || Game.oneScene == null)
         {
            return;
         }
         var locked:Boolean = Boolean(Game.oneScene.lockB);
         var rect:Rectangle = Game.oneScene.viewRangeRect2;
         if(!locked || rect == null)
         {
            if(this.BB.mot.viewB)
            {
               this.BB.mot.viewB = false;
            }
            this.lastLockB = false;
            this.lastLockLeft = NaN;
            this.lastLockRight = NaN;
            return;
         }
         var zoneChanged:Boolean = !this.lastLockB || this.lastLockLeft != rect.x || this.lastLockRight != rect.right;
         if(zoneChanged)
         {
            this.BB.mot.viewB = false;
            this.lastLockB = true;
            this.lastLockLeft = rect.x;
            this.lastLockRight = rect.right;
         }
         if(this.isStrictlyOutsideLockedZone())
         {
            this.BB.mot.viewB = false;
         }
      }
      
      public function isStrictlyOutsideLockedZone() : Boolean
      {
         if(this.BB == null || this.BB.mot == null || Game.oneScene == null || !Game.oneScene.lockB || Game.oneScene.viewRangeRect2 == null)
         {
            return false;
         }
         var rect:Rectangle = Game.oneScene.viewRangeRect2;
         var x0:Number = this.BB.mot.x0;
         return x0 < rect.x - 10 || x0 > rect.right + 10;
      }
      
      public function isOutsideLockedZone() : Boolean
      {
         if(this.BB == null || this.BB.mot == null || Game.oneScene == null || !Game.oneScene.lockB || Game.oneScene.viewRangeRect2 == null)
         {
            return false;
         }
         if(this.isStrictlyOutsideLockedZone())
         {
            return true;
         }
         // Once mot.viewB is already locked true inside the zone, inner-edge margin MUST NOT be treated as outside!
         if(this.BB.mot.viewB)
         {
            return false;
         }
         var rect:Rectangle = Game.oneScene.viewRangeRect2;
         var x0:Number = this.BB.mot.x0;
         return x0 < rect.x + 180 || x0 > rect.right - 180;
      }
      
      private function isInCameraView(x0:Number, margin:Number = 40) : Boolean
      {
         if(Game.oneScene == null)
         {
            return true;
         }
         var camMid:Number = Game.oneScene.getPositionMiddle().x;
         var halfW:Number = Game.oneScene.viewWidth > 0 ? Game.oneScene.viewWidth / 2 : 480;
         return Math.abs(x0 - camMid) <= halfW + margin;
      }
      
      public function computeRelocateX(preferBehindPlayer:Boolean = true) : Number
      {
         var heroX:Number = this.followBody != null && this.followBody.mot != null ? Number(this.followBody.mot.x0) : this.BB.mot.x0;
         var heroMovingLeft:Boolean = false;
         if(this.followBody != null && this.followBody.mot != null)
         {
            if(this.followBody.mot.vx < -1 || this.followBody.mot.fi < 0)
            {
               heroMovingLeft = true;
            }
            else if(this.followBody.mot.vx > 1 || this.followBody.mot.fi > 0)
            {
               heroMovingLeft = false;
            }
            else if(this.followBody.img != null && Boolean(this.followBody.img.rightB))
            {
               heroMovingLeft = true;
            }
         }
         if(Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null)
         {
            var r:Rectangle = Game.oneScene.viewRangeRect2;
            var leftSafe:Number = r.x + 200;
            var rightSafe:Number = r.right - 200;
            if(leftSafe > rightSafe)
            {
               return r.x + r.width / 2;
            }
            var inZoneTarget:Number = heroMovingLeft ? heroX + 160 : heroX - 160;
            if(inZoneTarget < leftSafe)
            {
               inZoneTarget = leftSafe;
            }
            else if(inZoneTarget > rightSafe)
            {
               inZoneTarget = rightSafe;
            }
            return inZoneTarget;
         }
         var camMid:Number = Game.oneScene != null ? Game.oneScene.getPositionMiddle().x : heroX;
         var halfW:Number = Game.oneScene != null && Game.oneScene.viewWidth > 0 ? Game.oneScene.viewWidth / 2 : 480;
         var offEdge:Number = 120;
         var targetX:Number = heroMovingLeft ? camMid + halfW + offEdge : camMid - halfW - offEdge;
         if(!preferBehindPlayer)
         {
            targetX = heroX - 160;
         }
         if(Game.oneScene != null && Game.oneScene.viewRangeRect != null && Game.oneScene.viewRangeRect.width > 120)
         {
            var minS:Number = Game.oneScene.viewRangeRect.x + 60;
            var maxS:Number = Game.oneScene.viewRangeRect.right - 60;
            if(targetX < minS)
            {
               targetX = Math.min(maxS,heroX + 160);
            }
            else if(targetX > maxS)
            {
               targetX = Math.max(minS,heroX - 160);
            }
         }
         return targetX;
      }
      
      private function performSafeRelocate() : Boolean
      {
         if(this.BB == null || this.BB.die > 0 || this.relocateCooldown > 0)
         {
            return false;
         }
         var tx:Number = this.computeRelocateX(true);
         var ty:Number = this.followBody != null && this.followBody.mot != null ? Number(this.followBody.mot.y0) : this.BB.mot.y0;
         var heroX:Number = this.followBody != null && this.followBody.mot != null ? Number(this.followBody.mot.x0) : tx + 100;
         var ok:Boolean = this.BB.teleportToSafePoint(tx,ty,heroX >= tx);
         if(ok)
         {
            this.relocateCooldown = RELOCATE_COOLDOWN_TICKS;
            this.stuckTicks = 0;
            this.stuckAnchorDist = -1;
            this.moveMode = "follow";
         }
         return ok;
      }
      
      private function computeGoalX() : Number
      {
         var gx:Number = Number(this.followBody.mot.x0);
         if(Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null)
         {
            var rect:Rectangle = Game.oneScene.viewRangeRect2;
            var leftSafe:Number = rect.x + 200;
            var rightSafe:Number = rect.right - 200;
            if(leftSafe <= rightSafe)
            {
               if(gx < leftSafe)
               {
                  gx = leftSafe;
               }
               else if(gx > rightSafe)
               {
                  gx = rightSafe;
               }
            }
            else
            {
               gx = rect.x + rect.width / 2;
            }
         }
         return gx;
      }
      
      private function updateStuckAndProgress(absDx:Number, activelyPursuing:Boolean) : Boolean
      {
         if(!activelyPursuing)
         {
            this.stuckTicks = 0;
            this.stuckAnchorDist = -1;
            return false;
         }
         if(this.stuckAnchorDist < 0 || absDx <= this.stuckAnchorDist - 12)
         {
            this.stuckAnchorDist = absDx;
            this.stuckTicks = 0;
            return false;
         }
         ++this.stuckTicks;
         if(this.stuckTicks >= STUCK_ESCALATE_TICKS && this.moveMode != "chase")
         {
            this.moveMode = "chase";
            if(this.isStrictlyOutsideLockedZone())
            {
               this.BB.mot.viewB = false;
            }
         }
         if(this.stuckTicks >= STUCK_RELOCATE_TICKS && this.relocateCooldown == 0)
         {
            return this.performSafeRelocate();
         }
         return false;
      }
      
      private function followTarget() : void
      {
         if(this.followBody == null || this.followBody.mot == null || this.BB == null || this.BB.mot == null)
         {
            return;
         }
         this.BB.mot.F_F = 0.35;
         var goalX:Number = this.computeGoalX();
         var myX:Number = this.BB.mot.x0;
         var cx:Number = goalX - myX;
         var absDx:Number = Math.abs(cx);
         var outsideZone:Boolean = this.isOutsideLockedZone();
         var heroStopped:Boolean = Math.abs(Number(this.followBody.mot.vx)) < 1 && Number(this.followBody.mot.fi) == 0;
         
         // Tier 4: Force Relocate when far beyond viewport
         if(absDx > DIST_RELOCATE_ENTER && !this.isInCameraView(myX,80) && this.relocateCooldown == 0)
         {
            if(this.performSafeRelocate())
            {
               return;
            }
         }
         
         // Tier transitions with hysteresis
         if(outsideZone || absDx > DIST_CHASE_ENTER)
         {
            this.moveMode = "chase";
         }
         else if(this.moveMode == "chase")
         {
            if(!outsideZone && absDx <= DIST_CHASE_EXIT)
            {
               this.moveMode = absDx > DIST_FOLLOW_EXIT ? "follow" : "normal";
            }
         }
         else if(this.moveMode == "follow")
         {
            if(absDx <= DIST_FOLLOW_EXIT)
            {
               this.moveMode = "normal";
            }
         }
         else if(absDx > DIST_NORMAL_MAX)
         {
            this.moveMode = "follow";
         }
         
         var activelyPursuing:Boolean = this.moveMode == "chase" || this.moveMode == "follow" || outsideZone;
         if(this.updateStuckAndProgress(absDx,activelyPursuing))
         {
            return;
         }
         
         if(this.moveMode == "chase")
         {
            this.stopAllAttackNow();
            if(this.isStrictlyOutsideLockedZone())
            {
               this.BB.mot.viewB = false;
            }
            if(this.BB.mot.vy0 < -4)
            {
               this.BB.mot.vy0 = 0;
            }
            if(cx >= 0)
            {
               this.BB.moveToRight();
            }
            else
            {
               this.BB.moveToLeft();
            }
            if((absDx > 360 || outsideZone) && this.dashCooldown == 0 && !this.BB.getSpeedUpB())
            {
               this.speedUp();
            }
            return;
         }
         
         if(this.moveMode == "follow")
         {
            if(this.follow_t <= 0)
            {
               this.follow_t = 3;
               if(cx >= 0)
               {
                  this.BB.moveToRight();
               }
               else
               {
                  this.BB.moveToLeft();
               }
            }
            else
            {
               --this.follow_t;
            }
            return;
         }
         
         // Tier 1: Normal activity (absDx <= DIST_NORMAL_MAX)
         if(heroStopped)
         {
            this.BB.toStop();
         }
         else if(absDx > 160)
         {
            if(cx >= 0)
            {
               this.BB.moveToRight();
            }
            else
            {
               this.BB.moveToLeft();
            }
         }
         else
         {
            this.BB.toStop();
         }
      }
      
      public function isValidEnemy(target:*) : Boolean
      {
         if(target == null || target.die > 0 || target.mot == null || target.img == null)
         {
            return false;
         }
         if(target.img.parent == null || !target.img.visible)
         {
            return false;
         }
         if(target.hasOwnProperty("hitHurtB") && target.hitHurtB != 0)
         {
            return false;
         }
         if(target.hasOwnProperty("plotInvincible") && Boolean(target.plotInvincible))
         {
            return false;
         }
         if(target.hasOwnProperty("camp") && target.camp == "we")
         {
            return false;
         }
         if(target.hasOwnProperty("define") && target.define != null && target.define.hasOwnProperty("maxLife") && Number(target.define.maxLife) >= 99999999)
         {
            return false;
         }
         var dx:Number = Math.abs(Number(target.mot.x0) - this.BB.mot.x0);
         if(dx > MAX_ENGAGE_RANGE)
         {
            return false;
         }
         if(Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null)
         {
            var r:Rectangle = Game.oneScene.viewRangeRect2;
            var tx:Number = Number(target.mot.x0);
            if(tx < r.x - 100 || tx > r.right + 100)
            {
               return false;
            }
         }
         return true;
      }
      
      private function findBestEnemy() : *
      {
         if(Game.BG == null || Game.BG.enemy_arr == null)
         {
            return null;
         }
         var best:* = null;
         var bestDist:Number = 1e9;
         var myX:Number = this.BB.mot.x0;
         var groups:Array = Game.BG.enemy_arr;
         var i:int = 0;
         var j:int = 0;
         var grp:Array = null;
         var cand:* = undefined;
         var d:Number = NaN;
         for(i = 0; i < groups.length; i++)
         {
            grp = groups[i] as Array;
            if(grp == null)
            {
               continue;
            }
            for(j = 0; j < grp.length; j++)
            {
               cand = grp[j];
               if(this.isValidEnemy(cand))
               {
                  d = Math.abs(Number(cand.mot.x0) - myX);
                  if(d < bestDist)
                  {
                     bestDist = d;
                     best = cand;
                  }
               }
            }
         }
         return best;
      }
      
      private function swingShoot() : void
      {
         if(this.moveMode == "chase" || this.isOutsideLockedZone())
         {
            this.stopAllAttackNow();
            return;
         }
         if(this.attackBody != null && !this.isValidEnemy(this.attackBody))
         {
            this.stopAllAttackNow();
         }
         if(this.attackBody == null)
         {
            if(this.searchCooldown <= 0)
            {
               this.attackBody = this.findBestEnemy();
               this.searchCooldown = 6;
            }
         }
         else if(this.choose_t >= 30)
         {
            this.choose_t = 0;
            var closer:* = this.findBestEnemy();
            if(closer != null)
            {
               this.attackBody = closer;
            }
         }
         else
         {
            ++this.choose_t;
         }
         if(this.attackBody == null || !this.isValidEnemy(this.attackBody))
         {
            this.stopAllAttackNow();
            return;
         }
         // Aim both main and sub weapons accurately before firing
         this.BB.inMouseXY(this.attackBody.MX,this.attackBody.MY);
         this.BB.attack.startAttack();
         this.BB.SG.attackAll();
         this.weaponsActive = true;
         
         // Tactical plasma shield only when enemy is genuinely close
         var enemyDistX:Number = Math.abs(Number(this.attackBody.mot.x0) - this.BB.mot.x0);
         if(enemyDistX <= 260 && this.plasmaCooldown == 0 && !this.BB.getPlasmaB())
         {
            this.openPlasma();
         }
         
         // Tactical jump only when target is significantly elevated and jump is allowed
         var enemyAbove:Boolean = Number(this.attackBody.MY) < this.BB.mot.y0 - 150;
         if(enemyAbove && this.followB && this.jumpCooldown == 0 && (this.BB.mot.getFloorB() || this.BB.mot.airJumpNow < 2))
         {
            this.toJump();
            this.jumpCooldown = 45;
         }
         
         ++this.change_t;
         if(this.change_t >= this.nextSwitchTicks)
         {
            this.change_t = 0;
            this.nextSwitchTicks = this.rollNextSwitchTicks();
            this.changeArms();
         }
      }
      
      private function changeArms() : *
      {
         if(this.BB == null || this.BB.die > 0)
         {
            return false;
         }
         var pool:Array = LieutenantBody.ROTATION_MAIN_WEAPONS;
         var curId:String = this.BB.getCurrentMainWeaponId();
         var candidates:Array = [];
         var i:int = 0;
         var candId:String = null;
         for(i = 0; i < pool.length; i++)
         {
            candId = String(pool[i]);
            if(candId != "" && candId != curId)
            {
               candidates.push(candId);
            }
         }
         if(candidates.length == 0)
         {
            return false;
         }
         var index0:int = int(Math.random() * candidates.length);
         if(index0 < 0 || index0 >= candidates.length)
         {
            index0 = 0;
         }
         var nextId:String = String(candidates[index0]);
         this.BB.changeArms(nextId);
         this.lastSwitchedWeapon = nextId;
         ++this.weaponSwitchCount;
         return true;
      }
      
      private function toJump() : *
      {
         if(this.BB != null && this.BB.key != null)
         {
            this.BB.key.toJump();
         }
      }
      
      private function openPlasma() : Boolean
      {
         if(this.BB == null || this.BB.key == null || this.BB.getPlasmaB())
         {
            return false;
         }
         var s0:OneSkill = this.BB.skill.getSkill("plasma");
         if(s0 != null && s0.getUseB() && this.BB.key.openPlasma())
         {
            this.plasmaCooldown = 90;
            return true;
         }
         return false;
      }
      
      private function speedUp() : Boolean
      {
         if(this.BB == null || this.BB.key == null || this.BB.getSpeedUpB())
         {
            return false;
         }
         var s0:OneSkill = this.BB.skill.getSkill("rocket");
         if(s0 != null && s0.nowNum >= 1 && this.BB.key.speedUp())
         {
            this.dashCooldown = 25;
            return true;
         }
         return false;
      }
      
      public function aiTimer() : *
      {
         if(this.BB == null || this.BB.die > 0 || Game.BG == null || Game.BG.heroCar_arr == null || Game.BG.heroCar_arr.indexOf(this.BB) < 0)
         {
            this.stopScriptedAttack();
            return;
         }
         if(this.dashCooldown > 0)
         {
            --this.dashCooldown;
         }
         if(this.jumpCooldown > 0)
         {
            --this.jumpCooldown;
         }
         if(this.plasmaCooldown > 0)
         {
            --this.plasmaCooldown;
         }
         if(this.searchCooldown > 0)
         {
            --this.searchCooldown;
         }
         if(this.relocateCooldown > 0)
         {
            --this.relocateCooldown;
         }
         if(!this.enabled || this.cutsceneLocked)
         {
            if(this.scriptedAttackTarget != null)
            {
               this.tickScriptedAttack();
               this.stuckTicks = 0;
               this.stuckAnchorDist = -1;
               return;
            }
            this.stopAllAttackNow();
            this.stuckTicks = 0;
            this.stuckAnchorDist = -1;
            return;
         }
         this.syncAirWallState();
         if(this.followB)
         {
            this.followTarget();
         }
         else
         {
            this.stuckTicks = 0;
            this.stuckAnchorDist = -1;
         }
         if(this.shootB)
         {
            this.swingShoot();
         }
         else
         {
            this.stopAllAttackNow();
         }
      }
   }
}
