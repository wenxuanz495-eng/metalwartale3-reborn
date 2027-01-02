package body.lieutenant
{
   import UI.gaming.HeadTitle;
   import body.attack.ArmsAttack;
   import body.define.OneArmsDefine;
   import body.hero.*;
   import body.motion.BodyMotion;
   import body.skill.SkillGroup;
   import body.skill.SpeedUpSkill;
   import data.INIT;
   import effect.EffectSMC;
   import effect.GhostingEffectBMC;
   import flash.geom.Point;
   import flash.geom.Rectangle;
   import image.ShakeMotion;
   
   public class LieutenantBody
   {

      public static const INITIAL_MAIN_WEAPON:String = "soya_lv6";

      public static const SWITCH_MAIN_WEAPONS:Array = ["amplitude_lv3","microwave_lv3","schoolArms_lv3"];

      public static const MAIN_WEAPON_IMAGES:Array = ["soya_lv6","amplitude_lv3","microwave_lv3","schoolArms_lv3"];

      public static const ROTATION_MAIN_WEAPONS:Array = ["soya_lv6","amplitude_lv3","microwave_lv3","schoolArms_lv3"];
      
      public var define:HeroCarDefine = new HeroCarDefine();
      
      public var img:HeroCarImage = new HeroCarImage();
      
      public var mot:BodyMotion = new BodyMotion();
      
      public var shake:ShakeMotion = new ShakeMotion();
      
      public var skill:SkillGroup = new SkillGroup();
      
      public var animation:HeroCarAnimation;
      
      public var key:LieutenantKey;
      
      public var AAHD:LieutenantAAHD;
      
      public var ai:Lieutenant_AI;
      
      public var speedUpSkill:SpeedUpSkill;
      
      internal var headTitle:HeadTitle = new HeadTitle();
      
      public var carDefine:CarDefine = new CarDefine();
      
      public var armsDefine:ArmsDefine = new ArmsDefine("arms");
      
      public var attack:ArmsAttack;
      
      private var _die:int = 0;
      
      public var hitHurtB:int = 0;
      
      public var camp:String = "we";
      
      public var type:String = "hero";
      
      public var SG:SubBodyGroup = new SubBodyGroup();
      
      private var ownedSubs:Array = [];
      
      public var pendingSubDestroy:Boolean = false;
      
      public var ownedSubsDestroyed:Boolean = false;
      
      private var dieBodyTicks:int = 0;
      
      private var dieEffectLastFrame:int = -1;
      
      private var dieEffectStallTicks:int = 0;
      
      private static const DIE_SUB_DESTROY_FALLBACK_TICKS:int = 270;
      
      private static const DIE_EFFECT_STALL_FALLBACK_TICKS:int = 90;
      
      private var currentMainWeaponId:String = INITIAL_MAIN_WEAPON;
      
      public var ghostingEffect:GhostingEffectBMC;
      
      private var plasmaTime:int = -1;
      
      public var plasmaD:Number = 135;
      
      public var dieEffect:EffectSMC;
      
      public var electNum:int = 4;
      
      public function LieutenantBody()
      {
         super();
         this.armsDefine.ignorePlayerLevelGrowth = true;
         this.SG.baba = this;
         this.skill.BB = this;
         this.animation = new HeroCarAnimation(this.img.car,this.mot);
         this.key = new LieutenantKey(this);
         this.AAHD = new LieutenantAAHD(this);
         this.attack = new ArmsAttack(this,this.AAHD,this.armsDefine);
         this.ai = new Lieutenant_AI(this);
         this.speedUpSkill = new SpeedUpSkill(this);
         this.skill.fleshSkillLevel([4,4,4,0,0]);
         this.img.addChild(this.headTitle);
         this.headTitle.y = -70;
         this.headTitle.x = 0;
         this.headTitle.txt.text = "罗杰中尉";
      }
      
      public function getOwnedSubCount() : int
      {
         return this.ownedSubs != null ? this.ownedSubs.length : 0;
      }
      
      public function initOwnedSubs(arr0:Array) : void
      {
         var i:int = 0;
         var sub0:SubBody = null;
         this.destroyOwnedSubs();
         this.pendingSubDestroy = false;
         this.ownedSubsDestroyed = false;
         this.dieBodyTicks = 0;
         this.dieEffectLastFrame = -1;
         this.dieEffectStallTicks = 0;
         if(this.SG == null || arr0 == null || arr0.length == 0)
         {
            return;
         }
         this.SG.attackB = true;
         this.SG.baba = this;
         if(this.mot != null)
         {
            this.SG.heroX = int(this.mot.x0);
            this.SG.heroY = int(this.mot.y0);
         }
         this.SG.fleshByArr(arr0);
         if(this.SG.arr != null)
         {
            for(i = 0; i < this.SG.arr.length; i++)
            {
               sub0 = this.SG.arr[i] as SubBody;
               if(sub0 != null)
               {
                  if(sub0.armsDefine != null)
                  {
                     sub0.armsDefine.ignorePlayerLevelGrowth = true;
                     sub0.armsDefine.fleshData();
                  }
                  if(this.ownedSubs.indexOf(sub0) < 0)
                  {
                     this.ownedSubs.push(sub0);
                  }
               }
            }
         }
         this.syncOwnedSubsToBody(true);
      }
      
      public function syncOwnedSubsToBody(snapImmediately:Boolean = true) : void
      {
         var rightB:Boolean = false;
         var bx:Number = NaN;
         var by:Number = NaN;
         var list:Array = null;
         var i:int = 0;
         var sub0:SubBody = null;
         var p0:Point = null;
         var tx:Number = NaN;
         var ty:Number = NaN;
         if(this.SG == null || this.mot == null || this.img == null)
         {
            return;
         }
         rightB = Boolean(this.img.rightB);
         bx = this.mot.x0;
         by = this.mot.y0;
         this.SG.heroX = int(bx);
         this.SG.heroY = int(by);
         if(!snapImmediately)
         {
            this.SG.inPozision(rightB,bx,by);
            return;
         }
         list = this.SG.arr;
         if(list == null)
         {
            return;
         }
         for(i = 0; i < list.length; i++)
         {
            sub0 = list[i] as SubBody;
            if(sub0 == null)
            {
               continue;
            }
            p0 = sub0.subPoint;
            if(p0 == null && this.SG.pointArr != null && sub0.index >= 0 && sub0.index < this.SG.pointArr.length)
            {
               p0 = this.SG.pointArr[sub0.index] as Point;
            }
            tx = p0 != null ? (rightB ? bx - p0.x : bx + p0.x) : bx;
            ty = p0 != null ? by + p0.y : by;
            if(sub0.mot != null)
            {
               sub0.mot.init(tx,ty);
               sub0.mot.eVx = 0;
               sub0.mot.eVy = 0;
            }
            if(sub0.img != null)
            {
               sub0.img.x = int(tx);
               sub0.img.y = int(ty);
               if(rightB)
               {
                  sub0.moveToLeft();
               }
               else
               {
                  sub0.moveToRight();
               }
            }
         }
      }
      
      public function disableOwnedSubsCombat() : void
      {
         var list:Array = this.ownedSubs != null && this.ownedSubs.length > 0 ? this.ownedSubs : (this.SG != null ? this.SG.arr : null);
         var i:int = 0;
         var sub0:SubBody = null;
         if(this.SG != null)
         {
            this.SG.attackB = false;
            this.SG.stopAll();
         }
         if(list != null)
         {
            for(i = 0; i < list.length; i++)
            {
               sub0 = list[i] as SubBody;
               if(sub0 == null)
               {
                  continue;
               }
               if(sub0.father == null)
               {
                  sub0.father = this;
               }
               if(sub0.attack != null)
               {
                  sub0.attack.enabled = false;
                  sub0.attack.stopAttack();
                  sub0.attack.stopLoop();
               }
               if(sub0.index >= 2 && sub0.mot != null && sub0.subPoint != null && this.mot != null)
               {
                  sub0.mot.setMY(this.mot.y0 + sub0.subPoint.y);
               }
            }
         }
      }
      
      public function destroyOwnedSubs() : void
      {
         var refs:Array = [];
         var i:int = 0;
         var sub0:SubBody = null;
         var idx:int = -1;
         this.pendingSubDestroy = false;
         this.ownedSubsDestroyed = true;
         if(this.ownedSubs != null)
         {
            for(i = 0; i < this.ownedSubs.length; i++)
            {
               sub0 = this.ownedSubs[i] as SubBody;
               if(sub0 != null && refs.indexOf(sub0) < 0)
               {
                  refs.push(sub0);
               }
            }
            this.ownedSubs.length = 0;
         }
         if(this.SG != null && this.SG.arr != null)
         {
            for(i = 0; i < this.SG.arr.length; i++)
            {
               sub0 = this.SG.arr[i] as SubBody;
               if(sub0 != null && refs.indexOf(sub0) < 0)
               {
                  refs.push(sub0);
               }
            }
            this.SG.clearSub();
         }
         for(i = 0; i < refs.length; i++)
         {
            sub0 = refs[i] as SubBody;
            if(sub0 == null)
            {
               continue;
            }
            if(sub0.attack != null)
            {
               sub0.attack.enabled = false;
               sub0.attack.stopAttack();
               sub0.attack.stopLoop();
            }
            if(sub0.mot != null)
            {
               sub0.mot.toStopBreak();
               sub0.mot.eVx = 0;
               sub0.mot.eVy = 0;
               sub0.mot.updated = false;
            }
            sub0.die = 1;
            sub0.hide();
            // Keep sub0.father pointing to this LieutenantBody so any in-flight or delayed
            // bullets / Proton_Impact explosions preserve Roger attribution and never pass null
            // into enemy thorn-reflect or get misclassified as player HeroCarBody attacks.
            if(sub0.father == null)
            {
               sub0.father = this;
            }
            if(Game.BG != null && Game.BG.sub_arr != null)
            {
               idx = Game.BG.sub_arr.indexOf(sub0);
               while(idx >= 0)
               {
                  Game.BG.sub_arr.splice(idx,1);
                  idx = Game.BG.sub_arr.indexOf(sub0);
               }
            }
            if(sub0.img != null)
            {
               try
               {
                  sub0.img.stopAll();
               }
               catch(errStop:Error)
               {
               }
               try
               {
                  sub0.img.clear();
               }
               catch(errClear:Error)
               {
               }
               if(sub0.img.parent != null)
               {
                  sub0.img.parent.removeChild(sub0.img);
               }
            }
         }
      }
      
      public function toDie() : *
      {
         this._die = 1;
         this.toStop();
         this.cancelSpeedUp(true);
         if(this.ai != null)
         {
            this.ai.stopScriptedAttack();
         }
         if(this.attack != null)
         {
            this.attack.enabled = false;
         }
         this.stopWeapons();
         this.disableOwnedSubsCombat();
         this.hitHurtB = 1;
         this.animation.enabled = false;
         this.ai.enabled = false;
         this.ai.cutsceneLocked = true;
         this.dieBodyTicks = 0;
         this.dieEffectLastFrame = -1;
         this.dieEffectStallTicks = 0;
         this.pendingSubDestroy = this.getOwnedSubCount() > 0 || (this.SG != null && this.SG.arr != null && this.SG.arr.length > 0);
         this.ownedSubsDestroyed = !this.pendingSubDestroy;
         this.dieEffect = Game.EG.addEffect("car","electric_effect",this.img);
         Game.oneScene.shake.startShake(20,1.2,Math.random() * 20,-10,20,1,"random");
         if(this.pendingSubDestroy && (this.dieEffect == null || this.dieEffect.mc == null))
         {
            this.destroyOwnedSubs();
         }
      }
      
      public function get die() : int
      {
         return this._die;
      }
      
      public function get hitRect() : Rectangle
      {
         var rect0:Rectangle = this.carDefine.hitRect.clone();
         rect0.x += this.mot.x0;
         rect0.y += this.mot.y0;
         return rect0;
      }
      
      public function getCurrentMainWeaponId() : String
      {
         if(this.currentMainWeaponId != null && this.currentMainWeaponId != "")
         {
            return this.currentMainWeaponId;
         }
         if(this.armsDefine != null && this.armsDefine.id != null && this.armsDefine.id != "")
         {
            return this.armsDefine.id + "_lv" + String(this.armsDefine.level + 1);
         }
         return INITIAL_MAIN_WEAPON;
      }
      
      public function equipWeaponIfDifferent(weaponId:String) : Boolean
      {
         if(this._die > 0 || weaponId == null || weaponId == "")
         {
            return false;
         }
         if(this.getCurrentMainWeaponId() == weaponId)
         {
            return false;
         }
         this.changeArms(weaponId);
         return true;
      }
      
      public function changeArms(id0:String, level0:int = 0) : *
      {
         var arr:Array = id0.split("_lv");
         this.attack.stopAttack();
         if(arr.length > 1)
         {
            id0 = arr[0];
            level0 = int(arr[1]) - 1;
         }
         this.armsDefine.ignorePlayerLevelGrowth = true;
         this.armsDefine.inData(id0,level0);
         this.armsDefine.ignorePlayerLevelGrowth = true;
         this.currentMainWeaponId = id0 + "_lv" + String(level0 + 1);
         this.img.arms.showMC(this.armsDefine.armsImgLabel);
         this.img.ArmsFollowCar();
         this.img.arms.startHurtEffect(0.1);
      }
      
      public function changeUpdataArms() : *
      {
         var level0:int = (this.armsDefine.level + 1) % (this.armsDefine.armsMaxLevel + 1);
         this.changeArms(this.armsDefine.id,level0);
      }
      
      public function changeCar(id0:String) : *
      {
         this.carDefine.inData(id0);
         this.img.car.showMC(this.carDefine.imgLabel);
      }
      
      public function openPlasma(_time:Number) : *
      {
         if(this.die == 0 && !this.getPlasmaB())
         {
            this.plasmaTime = int(_time * INIT.FPS);
            this.img.plasmaShield.goOnce_ToLoop("plasmaShield_open","plasmaShield");
         }
      }
      
      public function closePlasma() : *
      {
         this.plasmaTime = -1;
         this.img.plasmaShield.goPlayOnce("plasmaShield_close");
      }
      
      public function getPlasmaPoint() : Point
      {
         var p0:Point = new Point();
         p0.x = this.img.plasmaShield.x + this.img.x;
         p0.y = this.img.plasmaShield.y + this.img.y;
         return p0;
      }
      
      public function getPlasmaB() : Boolean
      {
         if(this.plasmaTime >= 0)
         {
            return true;
         }
         return false;
      }
      
      private function plasmaTimer() : *
      {
         if(this.plasmaTime > 0)
         {
            --this.plasmaTime;
         }
         else if(this.plasmaTime == 0)
         {
            this.closePlasma();
         }
      }
      
      public function getSpeedUpB() : Boolean
      {
         return this.speedUpSkill.getSpeedUpB();
      }
      
      public function inMouseXY(_x0:Number, _y0:Number) : *
      {
         this.img.inMouseXY(_x0,_y0);
         this.SG.inMouseXY(_x0,_y0);
      }
      
      public function speedUp(_time:Number = 0.2) : *
      {
         if(this.speedUpSkill.speedUpTime == -1)
         {
            this.img.car.rocket.playOnce();
            this.speedUpSkill.speedUp(_time);
         }
      }
      
      public function toJump() : *
      {
         this.mot.toJump();
         Game.EG.addEffect("car","jet_effect",Game.gameSprite.effectL,this.img.x,this.img.y);
         var define0:OneArmsDefine = Game.defineGroup.getArmsDefine("jumpBullet",0,"arms");
         ArmsAttack.shoot(define0,this,new Point(this.img.x,this.img.y - 10),define0.bulletAngle * Math.PI / 180);
      }
      
      public function moveToLeft() : *
      {
         this.mot.moveToLeft();
         this.img.flipToRight();
      }
      
      public function moveToRight() : *
      {
         this.mot.moveToRight();
         this.img.flipToLeft();
      }
      
      public function toStop() : *
      {
         this.mot.toStop();
      }
      
      public function stopWeapons() : void
      {
         var i:int = 0;
         var sub0:SubBody = null;
         if(this.attack != null)
         {
            this.attack.stopAttack();
         }
         if(this.SG != null)
         {
            this.SG.stopAll();
            if(this.SG.arr != null)
            {
               for(i = 0; i < this.SG.arr.length; i++)
               {
                  sub0 = this.SG.arr[i] as SubBody;
                  if(sub0 != null && sub0.attack != null)
                  {
                     sub0.attack.stopAttack();
                  }
               }
            }
         }
         if(this.ai != null)
         {
            this.ai.scriptedAttackTarget = null;
            this.ai.attackBody = null;
         }
      }
      
      public function cancelSpeedUp(zeroHorizontalVel:Boolean = false) : void
      {
         if(this.speedUpSkill != null && this.speedUpSkill.speedUpTime >= 0)
         {
            this.speedUpSkill.speedUpTime = -1;
            this.speedUpSkill.stopSpeedUp();
         }
         if(zeroHorizontalVel && this.mot != null)
         {
            this.mot.xAffectB = true;
            this.mot.eVx = 0;
            this.mot.vx0 = 0;
            this.mot.vx = 0;
            this.mot.ax = 0;
            this.mot.fi = 0;
         }
      }
      
      public function haltForCutscene() : void
      {
         this.toStop();
         this.cancelSpeedUp(true);
         this.stopWeapons();
         if(this.mot != null && this.mot.vy0 < 0)
         {
            this.mot.vy0 = 0;
            if(this.mot.vy < 0)
            {
               this.mot.vy = 0;
            }
         }
         if(this.ai != null)
         {
            this.ai.resetRuntimeState();
         }
      }
      
      private function isPointBlockedBySolidWall(px:Number, py:Number) : Boolean
      {
         if(Game.oneScene == null || Game.oneScene.hitRectArr == null)
         {
            return false;
         }
         var arr:Array = Game.oneScene.hitRectArr;
         var i:int = 0;
         var r:Rectangle = null;
         for(i = 0; i < arr.length; i++)
         {
            r = arr[i] as Rectangle;
            if(r != null && r.contains(px,py))
            {
               return true;
            }
         }
         return false;
      }
      
      private function findSafeGroundPoint(prefX:Number, minX:Number, maxX:Number) : Point
      {
         var offsets:Array = [0,-60,60,-120,120,-180,180];
         var i:int = 0;
         var cx:Number = NaN;
         var fy:Number = NaN;
         var minY:Number = -10000;
         var maxY:Number = 10000;
         if(Game.oneScene != null && Game.oneScene.viewRangeRect != null && Game.oneScene.viewRangeRect.height > 0)
         {
            minY = Game.oneScene.viewRangeRect.y - 200;
            maxY = Game.oneScene.viewRangeRect.bottom + 200;
         }
         for(i = 0; i < offsets.length; i++)
         {
            cx = prefX + Number(offsets[i]);
            if(isFinite(minX) && cx < minX)
            {
               cx = minX;
            }
            if(isFinite(maxX) && cx > maxX)
            {
               cx = maxX;
            }
            fy = Game.BGHit.getMinY(cx);
            if(isFinite(fy) && fy < 50000 && fy >= minY && fy <= maxY && !this.isPointBlockedBySolidWall(cx,fy - 25) && !this.isPointBlockedBySolidWall(cx - 24,fy - 25) && !this.isPointBlockedBySolidWall(cx + 24,fy - 25))
            {
               return new Point(cx,fy);
            }
         }
         return null;
      }
      
      public function teleportToSafePoint(tx:Number, ty:Number, faceRight:Boolean = true) : Boolean
      {
         var safeX:Number = tx;
         var safeY:Number = ty;
         var minX:Number = NaN;
         var maxX:Number = NaN;
         var groundPt:Point = null;
         if(this._die > 0 || this.mot == null || this.img == null || !isFinite(tx))
         {
            return false;
         }
         if(Game.oneScene != null && Game.oneScene.viewRangeRect != null && Game.oneScene.viewRangeRect.width > 120)
         {
            minX = Game.oneScene.viewRangeRect.x + 60;
            maxX = Game.oneScene.viewRangeRect.right - 60;
            if(Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null && Game.oneScene.viewRangeRect2.width > 380)
            {
               if(Game.oneScene.viewRangeRect2.x + 190 > minX)
               {
                  minX = Game.oneScene.viewRangeRect2.x + 190;
               }
               if(Game.oneScene.viewRangeRect2.right - 190 < maxX)
               {
                  maxX = Game.oneScene.viewRangeRect2.right - 190;
               }
            }
            if(safeX < minX)
            {
               safeX = minX;
            }
            else if(safeX > maxX)
            {
               safeX = maxX;
            }
         }
         // Require a verified floor point when scene hit geometry is loaded (never inherit airborne hero height or land in a pit/wall!)
         var hasHitGeom:Boolean = Game.oneScene != null && Game.oneScene.hitRectArr != null && Game.oneScene.hitRectArr.length > 0;
         if(Game.BGHit != null && hasHitGeom)
         {
            groundPt = this.findSafeGroundPoint(safeX,minX,maxX);
            if(groundPt == null)
            {
               return false;
            }
            safeX = groundPt.x;
            safeY = groundPt.y;
         }
         else if(!isFinite(safeY) || safeY >= 50000)
         {
            return false;
         }
         this.cancelSpeedUp(true);
         this.stopWeapons();
         this.mot.x0 = safeX;
         this.mot.y0 = safeY;
         this.mot.vx0 = 0;
         this.mot.vx = 0;
         this.mot.vy0 = 0;
         this.mot.vy = 0;
         this.mot.eVx = 0;
         this.mot.eVy = 0;
         this.mot.ax = 0;
         this.mot.ay = 0;
         this.mot.fi = 0;
         if(this.mot.BDG != null)
         {
            this.mot.BDG.initData();
         }
         // Preserve airJumpNow: let BodyMotion.motionTimer() reset it strictly upon genuine ground contact
         this.img.x = int(safeX);
         this.img.y = int(safeY);
         if(faceRight)
         {
            this.img.flipToLeft();
         }
         else
         {
            this.img.flipToRight();
         }
         if(this.SG != null)
         {
            this.syncOwnedSubsToBody(true);
         }
         if(Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null)
         {
            if(safeX >= Game.oneScene.viewRangeRect2.x + 190 && safeX <= Game.oneScene.viewRangeRect2.right - 190)
            {
               this.mot.viewB = true;
            }
            else
            {
               this.mot.viewB = false;
            }
         }
         else
         {
            this.mot.viewB = false;
         }
         return true;
      }
      
      public function get MX() : Number
      {
         var rect0:Rectangle = this.carDefine.hitRect;
         return this.mot.x0 + rect0.x + rect0.width / 2;
      }
      
      public function get MY() : Number
      {
         var rect0:Rectangle = this.carDefine.hitRect;
         return this.mot.y0 + rect0.y + rect0.height / 2;
      }
      
      public function bodyTimer() : *
      {
         this.SG.inPozision(this.img.rightB,this.mot.x0,this.mot.y0);
         if(this._die == 0)
         {
            this.ai.aiTimer();
         }
         this.skill.skillTimer();
         this.mot.motionTimer();
         this.img.imageTimer();
         this.animation.animationTimer();
         this.attack.attackTimer();
         this.shake.shakeTimer();
         this.img.x = int(this.mot.x0) + this.shake.x;
         this.img.y = int(this.mot.y0) + this.shake.y;
         this.speedUpSkill.speedUpTimer();
         this.plasmaTimer();
         if(this._die > 0)
         {
            ++this.dieBodyTicks;
            if(this.dieEffect != null && this.dieEffect.mc != null)
            {
               if(this.dieEffect.currentFrame == this.dieEffectLastFrame)
               {
                  ++this.dieEffectStallTicks;
               }
               else
               {
                  this.dieEffectLastFrame = this.dieEffect.currentFrame;
                  this.dieEffectStallTicks = 0;
               }
               if(this.dieEffect.label == "electric_effect")
               {
                  if(this.dieEffect.currentFrame >= 29)
                  {
                     --this.electNum;
                     if(this.electNum < 0)
                     {
                        Game.oneScene.shake.startShake(20,1.2,Math.random() * 20,-10,20,1,"random");
                        this.dieEffect = Game.EG.addEffect("car","boom_effect",this.img);
                        this.dieEffectLastFrame = -1;
                        this.dieEffectStallTicks = 0;
                        if(this.pendingSubDestroy && !this.ownedSubsDestroyed && (this.dieEffect == null || this.dieEffect.mc == null))
                        {
                           this.destroyOwnedSubs();
                        }
                     }
                     else
                     {
                        this.dieEffect.gotoAndPlay(1);
                        this.shake.startShake(30,1,Math.random() * 10,-5,5,1,"random");
                     }
                  }
               }
               else if(this.dieEffect.label == "boom_effect")
               {
                  if(this.dieEffect.currentFrame >= 14)
                  {
                     this.img.sp.visible = false;
                     if(this.pendingSubDestroy && !this.ownedSubsDestroyed)
                     {
                        this.destroyOwnedSubs();
                     }
                  }
                  if(this.dieEffect.currentFrame >= 25)
                  {
                     this.img.visible = false;
                  }
               }
               if(this.pendingSubDestroy && !this.ownedSubsDestroyed && (this.dieBodyTicks >= DIE_SUB_DESTROY_FALLBACK_TICKS || this.dieEffectStallTicks >= DIE_EFFECT_STALL_FALLBACK_TICKS))
               {
                  this.destroyOwnedSubs();
               }
            }
            else if(this.pendingSubDestroy && !this.ownedSubsDestroyed)
            {
               this.destroyOwnedSubs();
            }
         }
      }
   }
}

