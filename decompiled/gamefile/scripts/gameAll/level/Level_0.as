package gameAll.level
{
   import UI.gaming.GamingUI;
   import body.lieutenant.LieutenantBody;
   import enemy.charger.ChargerBody;
   import enemy.gundam.GundamBody;
   import flash.display.DisplayObject;
   import flash.display.MovieClip;
   import flash.geom.Point;
   import gameAll.data.ArmsItemsData;
   import gameAll.data.ArmsItemsDataGroup;
   
   public class Level_0 extends Levels
   {
      
      private var state:String = "no";
      
      private var lieu:LieutenantBody;
      
      private var gundam:GundamBody;
      
      private var magic_cube:MovieClip;
      
      private var gundamText:String = "";
      
      private var cubePoint:Point;
      
      private var gamingUI:GamingUI;
      
      private var replayMode:Boolean = false;

      private var finaleScheduled:Boolean = false;

      private var gundamCubeTicks:int = 0;

      private var chargerRegroupTicks:int = 0;

      private var chargerSpawned:Boolean = false;

      private var chargerDialogueStarted:Boolean = false;

      private var chargerDefeated:Boolean = false;

      private var zone2WeaponApplied:Boolean = false;

      private var zone3WeaponApplied:Boolean = false;

      private var zone4WeaponApplied:Boolean = false;
      
      public function Level_0()
      {
         super();
      }

      private function hasPrologueClearRecord() : Boolean
      {
         if(Game.gameData == null || Game.gameData.newLevelData == null)
         {
            return false;
         }
         var scoreObj:Object = Game.gameData.newLevelData.scoreObj;
         if(scoreObj == null)
         {
            return false;
         }
         var keys:Array = ["p1_0_0","p1_1_0","p1_2_0","p1_3_0"];
         var i:int = 0;
         while(i < keys.length)
         {
            var k:String = keys[i];
            if(scoreObj.hasOwnProperty(k) && scoreObj[k] != null)
            {
               return true;
            }
            i++;
         }
         return false;
      }

      private function hasWeaponFamily(group:ArmsItemsDataGroup, familyId:String, exactLabel:String) : Boolean
      {
         if(group == null)
         {
            return false;
         }
         if(group.getItemsByBase(familyId,false) != null)
         {
            return true;
         }
         if(exactLabel != null && exactLabel != "" && group.getItemsByBase(exactLabel,true) != null)
         {
            return true;
         }
         return false;
      }
      
      private function checkReplayPrologue() : Boolean
      {
         if(Game.gameData == null)
         {
            return false;
         }
         if(Game.gameData.newLevelData != null && Game.gameData.newLevelData.p1 != null && Game.gameData.newLevelData.p1.lockNum > 1)
         {
            return true;
         }
         if(this.hasPrologueClearRecord())
         {
            return true;
         }
         if(Game.gameData.modUnlockPrologue || Game.gameData.modUnlockAll || Game.gameData.modAllLevelsPassed)
         {
            return true;
         }
         return false;
      }

      override public function startLevel() : *
      {
         this.resetPrologueState();
         super.startLevel();
         this.replayMode = this.checkReplayPrologue();
         Game.gameData.setValue_byLevel();
         this.gamingUI = Game.uiGroup.gamingUI;
         this.gamingUI.fleshShowArms();
         if(!this.replayMode)
         {
            this.gamingUI.hideSkillIcon();
            this.gamingUI.hideArmsBar();
            Game.uiGroup.leftUI.hideBtn();
            addOnceFun(this.ctrlTipShow,1 / 5);
            hero.changeRocket(1);
            hero.changePlasma(1);
         }
         Game.uiGroup.fleshNew();
         Game.payController2.payCtrl("getTotalRecharged",true);
      }

      private function resetPrologueState() : *
      {
         removeFun(this.waitLieuForCharger);
         removeFun(this.gundamHitCube);
         if(this.lieu != null)
         {
            if(this.lieu.ai != null)
            {
               this.lieu.ai.stopScriptedAttack();
            }
            this.lieu.destroyOwnedSubs();
         }
         this.state = "no";
         this.lieu = null;
         this.gundam = null;
         this.magic_cube = null;
         this.cubePoint = null;
         this.gundamText = "";
         this.finaleScheduled = false;
         this.gundamCubeTicks = 0;
         this.chargerRegroupTicks = 0;
         this.chargerSpawned = false;
         this.chargerDialogueStarted = false;
         this.chargerDefeated = false;
         this.zone2WeaponApplied = false;
         this.zone3WeaponApplied = false;
         this.zone4WeaponApplied = false;
      }

      private function applyZoneWeaponOnce(zoneKey:String, weaponId:String) : Boolean
      {
         if(this.lieu == null || this.lieu.die > 0 || this.lieu.ai == null)
         {
            return false;
         }
         if(zoneKey == "enemy2")
         {
            if(this.zone2WeaponApplied)
            {
               return false;
            }
            this.zone2WeaponApplied = true;
         }
         else if(zoneKey == "enemy3")
         {
            if(this.zone3WeaponApplied)
            {
               return false;
            }
            this.zone3WeaponApplied = true;
         }
         else if(zoneKey == "enemy4")
         {
            if(this.zone4WeaponApplied)
            {
               return false;
            }
            this.zone4WeaponApplied = true;
         }
         else
         {
            return false;
         }
         return this.lieu.ai.applyZoneWeapon(weaponId);
      }

      override public function closeLevel() : *
      {
         if(this.lieu != null)
         {
            this.lieu.ai.cutsceneLocked = true;
            this.lieu.ai.enabled = false;
            this.lieu.haltForCutscene();
            this.lieu.destroyOwnedSubs();
         }
         if(this.magic_cube != null && this.magic_cube.parent != null)
         {
            this.magic_cube.parent.removeChild(this.magic_cube);
         }
         if(hero != null)
         {
            hero.hitHurtB = 0;
            if(hero.key != null)
            {
               hero.key.enabled = true;
            }
         }
         this.resetPrologueState();
         super.closeLevel();
      }
      
      private function test() : *
      {
         hero.mot.x0 = 3750;
         hero.mot.y0 = 400;
         Game.oneScene.inPositionMiddle(hero.mot.x0,hero.mot.y0);
         this.lieutenantShow();
      }
      
      override public function showDownUI() : *
      {
      }
      
      private function addCube() : *
      {
         if(this.cubePoint == null)
         {
            return;
         }
         this.magic_cube = Game.swfLoaderManager.getResource("items","magic_cube");
         if(this.magic_cube == null)
         {
            return;
         }
         this.magic_cube.x = this.cubePoint.x;
         this.magic_cube.y = this.cubePoint.y;
         Game.gameSprite.effectL.addChild(this.magic_cube);
      }
      
      private function lieuDespise() : *
      {
         if(this.lieu != null && this.lieu.die == 0)
         {
            this.lieu.ai.cutsceneLocked = true;
            this.lieu.ai.enabled = false;
            this.lieu.haltForCutscene();
            if(hero != null && hero.mot != null && Math.abs(this.lieu.mot.x0 - hero.mot.x0) > 460)
            {
               var safeX:Number = this.lieu.ai.computeRelocateX(false);
               this.lieu.teleportToSafePoint(safeX,hero.mot.y0,true);
            }
            Game.dialogboxGroup.showDialog(this.lieu,"原能魔方！！");
         }
         hero.hitHurtB = 1;
         this.gundam = BG.addGundam();
         if(this.gundam != null)
         {
            this.gundam.plotInvincible = true;
            this.gundam.setLevel(1000);
            this.gundam.img.goPlayLoop_break("plane");
            this.gundam.changeState("plane");
            this.gundam.ai.enabled = false;
            this.gundam.mot.x0 = 5400;
            if(this.magic_cube != null)
            {
               this.gundam.mot.y0 = this.magic_cube.y + 130;
            }
            this.gundam.mot.toStop();
            this.gundam.mot.stopFollow();
         }
      }
      
      private function gundamShow() : *
      {
         if(this.gundam == null || this.magic_cube == null)
         {
            this.scheduleFinaleSequence();
            return;
         }
         this.gundam.img.flipToRight();
         this.gundam.speedUp(1);
         this.gundam.mot.followPoint(this.magic_cube.x,this.magic_cube.y + 130);
         if(this.gamingUI != null)
         {
            this.gamingUI.bossBarTarget = this.gundam;
         }
         this.gundamCubeTicks = 0;
         addFun(this.gundamHitCube);
      }

      private function showArmsBarSafe() : void
      {
         if(this.gamingUI != null)
         {
            this.gamingUI.showArmsBar();
         }
      }

      private function finishFinaleRecovery() : void
      {
         if(this.lieu != null)
         {
            if(this.lieu.ai != null)
            {
               this.lieu.ai.stopScriptedAttack();
            }
            if(this.lieu.die > 0)
            {
               this.lieu.destroyOwnedSubs();
            }
         }
         if(hero != null)
         {
            hero.hitHurtB = 0;
            if(hero.key != null)
            {
               hero.key.enabled = true;
            }
         }
         if(this.gamingUI != null)
         {
            this.gamingUI.bossBarTarget = null;
            this.gamingUI.hideBossBar();
            this.gamingUI.showArmsBar();
         }
         if(Game.oneScene != null)
         {
            Game.oneScene.unLockView();
         }
         if(this.BG != null)
         {
            this.BG.unlockArr(this.BG.heroCar_arr);
         }
      }

      private function scheduleFinaleSequence() : void
      {
         if(this.finaleScheduled)
         {
            return;
         }
         this.finaleScheduled = true;
         removeFun(this.gundamHitCube);
         if(this.magic_cube != null && this.magic_cube.parent != null)
         {
            this.magic_cube.parent.removeChild(this.magic_cube);
         }
         if(this.lieu != null)
         {
            Game.dialogboxGroup.showDialog(this.lieu,"？？？？？？？",null,3);
         }
         if(this.gundam != null && Game.oneScene != null && Game.oneScene.moveRectArr != null && Game.oneScene.moveRectArr.length > 1)
         {
            this.gundam.mot.followPoint(Game.oneScene.moveRectArr[1].x - 200,441 - 300 / Math.sqrt(3));
         }
         addOnceFun(this.gundamChange,3 / 5);
         addOnceFun(this.gundamSay1,2 / 5);
         addOnceFun(this.gundamSay2,5 / 5);
         addOnceFun(this.gundamSay3,1 / 5);
         addOnceFun(this.gundamSay4,2 / 5);
         addOnceFun(this.lieuAgainst,0.5 / 5);
         addOnceFun(this.lieuDie,0.5 / 5);
         addOnceFun(this.heroSeeLieu,2 / 5);
         addOnceFun(this.heroSay,4 / 5);
         addOnceFun(this.gundamLieu,3.2 / 5);
         addOnceFun(this.gundamChange3,4.2 / 5);
         addOnceFun(this.gundamLeave,0.8 / 5);
         addOnceFun(this.getItms,1.2 / 5);
         addOnceFun(this.showArmsBarSafe,4 / 5);
         addOnceFun(this.showArms,0.5 / 5);
         addOnceFun(this.showEnegry,5 / 4);
         addOnceFun(this.showEnegry2,5 / 4);
         addOnceFun(this.finishFinaleRecovery,3 / 5);
      }
      
      private function gundamHitCube() : *
      {
         if(this.gundam == null || this.magic_cube == null)
         {
            this.scheduleFinaleSequence();
            return;
         }
         ++this.gundamCubeTicks;
         var cx:Number = this.gundam.mot.x0 - this.magic_cube.x;
         var cy:Number = this.gundam.mot.y0 - 130 - this.magic_cube.y;
         if((Math.abs(cx) < 200 && Math.abs(cy) < 200) || this.gundamCubeTicks >= 240)
         {
            this.scheduleFinaleSequence();
         }
      }
      
      private function gundamChange() : *
      {
         if(this.gundam != null)
         {
            this.gundam.changeState("fly");
            this.gundam.ai.nowAttackOrder = "Gundam_fly_2";
            this.gundam.img.flipToRight();
         }
         if(this.lieu != null && this.lieu.die == 0)
         {
            if(this.gundam != null && this.gundam.die == 0)
            {
               this.lieu.ai.startScriptedAttack(this.gundam);
            }
            else
            {
               this.lieu.ai.cutsceneLocked = true;
               this.lieu.ai.enabled = false;
               this.lieu.haltForCutscene();
            }
         }
      }
      
      private function gundamSay1() : *
      {
         if(this.gundam != null)
         {
            Game.dialogboxGroup.showDialog(this.gundam,"蝼蚁们！你们的力量微不足道！");
         }
      }
      
      private function gundamSay2() : *
      {
         if(this.lieu != null)
         {
            this.lieu.ai.cutsceneLocked = true;
            this.lieu.ai.enabled = false;
            this.lieu.ai.followB = false;
            this.lieu.toStop();
            if(this.gundam == null || this.gundam.die > 0)
            {
               this.lieu.haltForCutscene();
            }
         }
         if(this.gundam == null)
         {
            hero.key.enabled = true;
            return;
         }
         hero.key.enabled = false;
         hero.toStop();
         var cx:Number = hero.img.x - Game.oneScene.getPositionMiddle().x;
         var mx0:Number = 0;
         var my0:Number = 441 - 250 / Math.sqrt(3);
         var dic0:String = "no";
         if(cx > 0)
         {
            mx0 = hero.img.x - 300;
            this.gundam.img.flipToLeft();
            dic0 = "left";
         }
         else
         {
            mx0 = hero.img.x + 300;
            this.gundam.img.flipToRight();
            dic0 = "right";
         }
         var cxx:Number = this.gundam.img.x - mx0;
         var cxt:Number = Math.abs(cxx / 2000);
         trace("cxt:" + cxt);
         this.gundam.speedUp(cxt,dic0);
         this.gundam.mot.followPoint(mx0,my0);
      }
      
      private function gundamSay3() : *
      {
         if(this.gundam != null)
         {
            Game.dialogboxGroup.showDialog(this.gundam,"来吧！接受审判之光的制裁吧！",null,3);
         }
      }
      
      private function gundamSay4() : *
      {
         if(this.lieu != null && this.lieu.ai != null)
         {
            this.lieu.ai.stopScriptedAttack();
         }
         if(this.gundam != null)
         {
            this.gundam.armsDefine.inData("Gundam_fly_2",0);
            this.gundam.attack.startAttackOnce();
         }
      }
      
      private function lieuAgainst() : *
      {
         if(this.lieu != null && this.lieu.die == 0)
         {
            this.lieu.ai.stopScriptedAttack();
            this.lieu.ai.cutsceneLocked = true;
            this.lieu.ai.enabled = false;
            this.lieu.cancelSpeedUp(true);
            var cx:Number = this.lieu.img.x - hero.img.x;
            var cxt:Number = Math.abs(cx / 1000);
            if(cx > 0)
            {
               this.lieu.img.flipToRight();
            }
            else
            {
               this.lieu.img.flipToLeft();
            }
            this.lieu.speedUp(cxt);
            this.lieu.toJump();
         }
      }
      
      private function lieuDie() : *
      {
         var hi:int = 0;
         var hSub:* = null;
         var hIdx:int = -1;
         if(this.lieu != null)
         {
            this.lieu.toDie();
         }
         if(!this.replayMode && (Game.gameData == null || Game.gameData.subItems == null || Game.gameData.subItems.equArr.length == 0))
         {
            if(hero != null && hero.SG != null)
            {
               if(hero.SG.arr != null && Game.BG != null && Game.BG.sub_arr != null)
               {
                  for(hi = 0; hi < hero.SG.arr.length; hi++)
                  {
                     hSub = hero.SG.arr[hi];
                     if(hSub != null)
                     {
                        if(hSub.attack != null)
                        {
                           hSub.attack.stopAttack();
                           hSub.attack.stopLoop();
                        }
                        hIdx = Game.BG.sub_arr.indexOf(hSub);
                        if(hIdx >= 0)
                        {
                           Game.BG.sub_arr.splice(hIdx,1);
                        }
                        if(hSub.img != null && hSub.img.parent != null)
                        {
                           hSub.img.parent.removeChild(hSub.img);
                        }
                     }
                  }
               }
               if(hero.mot != null)
               {
                  hero.SG.heroX = int(hero.mot.x0);
                  hero.SG.heroY = int(hero.mot.y0);
               }
               hero.SG.fleshByArr(["elecGun_lv1"]);
            }
         }
         if(hero != null && hero.key != null)
         {
            hero.key.enabled = true;
         }
      }
      
      private function heroSeeLieu() : *
      {
         if(this.lieu != null)
         {
            Game.dialogboxGroup.showDialog(this.lieu,"想成为英雄的话， 就一定要坚持自己的正义。接下来靠你了…");
         }
      }
      
      private function heroSay() : *
      {
         Game.dialogboxGroup.showDialog(hero,"不！罗杰中尉！",null,3);
      }
      
      private function gundamLieu() : *
      {
         if(this.lieu != null)
         {
            this.lieu.destroyOwnedSubs();
            BG.delBody_inArr(BG.heroCar_arr,this.lieu);
         }
         if(this.gundam != null)
         {
            Game.dialogboxGroup.showDialog(this.gundam,"那个中尉居然舍身为你挡了一枪！人类还真有意思，我，等你来复仇！");
         }
         hero.hitHurtB = 0;
      }
      
      private function gundamChange3() : *
      {
         if(this.gundam != null)
         {
            this.gundam.changeState("plane");
            this.gundam.img.flipToRight();
            this.gundam.mot.followPoint(this.gundam.mot.x0 - 100,this.gundam.mot.y0);
         }
      }
      
      private function gundamLeave() : *
      {
         if(this.gundam != null)
         {
            this.gundam.mot.followPoint(-2800,-1300);
            this.gundam.img.flipToRight();
            this.gundam.speedUp(0.6);
            this.gundam.hitHurtB = 1;
         }
         if(this.gamingUI != null)
         {
            this.gamingUI.bossBarTarget = null;
            this.gamingUI.hideBossBar();
         }
      }
      
      private function getItms() : *
      {
         Game.dialogboxGroup.showGameTip("1-1-5");
         if(!this.replayMode && Game.gameData != null && Game.gameData.armsItems != null)
         {
            if(!this.hasWeaponFamily(Game.gameData.armsItems,"fireFairy","fireFairy_lv1"))
            {
               var addedArms:ArmsItemsData = Game.gameData.armsItems.addItems("fireFairy_lv1");
               if(addedArms != null && Game.gameData.armsItems.getEquipBySite(1) == null)
               {
                  Game.gameData.armsItems.bag_to_equip(addedArms.site,1);
               }
            }
            if(this.gamingUI != null)
            {
               this.gamingUI.fleshArms();
            }
         }
      }
      
      private function showArms() : *
      {
         if(this.gamingUI != null && this.gamingUI.arms2 != null)
         {
            var jumpicon:DisplayObject = this.gamingUI.arms2;
            var p0:Point = jumpicon.localToGlobal(new Point());
            p0.x += jumpicon.width / 2;
            Game.dialogboxGroup.showSkillTip("1-1-6",p0);
         }
         BG.clearArr(BG.Gundam_arr);
         this.gundam = null;
      }
      
      private function showEnegry() : *
      {
         if(this.gamingUI != null && this.gamingUI.arms2 != null)
         {
            var jumpicon:DisplayObject = this.gamingUI.arms2;
            var p0:Point = jumpicon.localToGlobal(new Point());
            p0.x += jumpicon.width / 2;
            p0.y += jumpicon.height - 5;
            p0.x -= 35;
            p0.y -= 31;
            Game.dialogboxGroup.showSkillTip("1-1-7",p0);
         }
      }
      
      private function showEnegry2() : *
      {
         Game.dialogboxGroup.showSkillTip("1-1-8",new Point(123,42));
      }
      
      private function ctrlTipShow() : *
      {
         Game.dialogboxGroup.showGameTip("1-1-1");
      }
      
      private function lieutenantShow() : *
      {
         if(this.lieu != null && this.lieu.die == 0)
         {
            return;
         }
         var lieu0:LieutenantBody = BG.addLieutenantBody();
         var pp0:Point = Game.oneScene.getPositionMiddle();
         lieu0.mot.x0 = pp0.x - 500;
         lieu0.mot.y0 = pp0.y;
         lieu0.img.x = int(lieu0.mot.x0);
         lieu0.img.y = int(lieu0.mot.y0);
         lieu0.img.flipToLeft();
         lieu0.initOwnedSubs(["snake_lv1","protonImpact_lv1","lightningBall_lv4"]);
         lieu0.mot.viewB = false;
         lieu0.ai.followBody = hero;
         lieu0.ai.cutsceneLocked = false;
         lieu0.ai.enabled = true;
         lieu0.ai.followB = true;
         lieu0.ai.shootB = true;
         lieu0.moveToRight();
         lieu0.speedUp(0.4);
         BG.allEnemyAttackHero(lieu0);
         this.lieu = lieu0;
         this.applyZoneWeaponOnce("enemy2","soya_lv6");
         this.state = "lieuShow";
      }
      
      private function skillShow() : *
      {
         if(this.gamingUI != null)
         {
            this.gamingUI.showSkillIcon();
         }
         if(!this.replayMode && Game.gameData != null && Game.gameData.playerData != null)
         {
            var curSkills:Array = Game.gameData.playerData.getFullSkillArr();
            var nextSkills:Array = [
               curSkills.length > 0 && int(curSkills[0]) > 1 ? int(curSkills[0]) : 1,
               curSkills.length > 1 && int(curSkills[1]) > 1 ? int(curSkills[1]) : 1,
               curSkills.length > 2 && int(curSkills[2]) > 1 ? int(curSkills[2]) : 1,
               curSkills.length > 3 ? int(curSkills[3]) : 0,
               curSkills.length > 4 ? int(curSkills[4]) : 0
            ];
            Game.gameData.playerData.setFullSkillArr(nextSkills);
            Game.eventGroup.fleshSkill();
         }
      }
      
      private function skillTeach() : *
      {
         if(this.gamingUI == null || this.gamingUI.skillBox == null || this.gamingUI.skillBox.arr == null || this.gamingUI.skillBox.arr.length <= 1 || this.gamingUI.skillBox.arr[1] == null)
         {
            return;
         }
         var jumpicon:DisplayObject = this.gamingUI.skillBox.arr[1];
         var p0:Point = jumpicon.localToGlobal(new Point());
         p0.x += jumpicon.width / 2;
         Game.dialogboxGroup.showSkillTip("1-1-3",p0,10);
      }
      
      private function skillTeach2() : *
      {
         if(this.gamingUI == null || this.gamingUI.skillBox == null || this.gamingUI.skillBox.arr == null || this.gamingUI.skillBox.arr.length <= 3 || this.gamingUI.skillBox.arr[3] == null)
         {
            return;
         }
         var jumpicon:DisplayObject = this.gamingUI.skillBox.arr[3];
         var p0:Point = jumpicon.localToGlobal(new Point());
         p0.x += jumpicon.width;
         Game.dialogboxGroup.showSkillTip("1-1-31",p0,4);
      }
      
      private function lieuTalk2() : *
      {
         if(this.lieu != null && this.lieu.die == 0)
         {
            var cx0:Number = this.lieu.img.x - hero.img.x;
            var xx0:Number = -70;
            if(cx0 > 0)
            {
               xx0 = 70;
            }
            Game.dialogboxGroup.showDialog(this.lieu,"这些特殊功能都有冷却时间，谨慎使用！");
            this.lieu.ai.cutsceneLocked = false;
            this.lieu.ai.enabled = true;
         }
      }
      
      override public function bodyDie(b0:*) : *
      {
         super.bodyDie(b0);
         if(b0 != null && b0.type == "boss")
         {
            this.chargerDefeated = true;
            removeFun(this.waitLieuForCharger);
            if(this.state == "chargerRegroup")
            {
               this.chargerDialogueStarted = true;
               this.state = "chargerOver";
            }
            if(this.lieu != null && this.lieu.die == 0)
            {
               this.lieu.ai.cutsceneLocked = true;
               this.lieu.ai.enabled = false;
               this.lieu.haltForCutscene();
               if(hero != null && hero.mot != null && (this.lieu.ai.isStrictlyOutsideLockedZone() || Math.abs(this.lieu.mot.x0 - hero.mot.x0) > 460))
               {
                  var safeBossX:Number = this.lieu.ai.computeRelocateX(false);
                  this.lieu.teleportToSafePoint(safeBossX,hero.mot.y0,true);
               }
            }
            if(this.gamingUI != null)
            {
               this.gamingUI.hideBossBar();
            }
            if(b0.img != null)
            {
               this.cubePoint = new Point(b0.img.x,b0.img.y - 70);
            }
            else if(hero != null && hero.img != null)
            {
               this.cubePoint = new Point(hero.img.x + 180,hero.img.y - 70);
            }
            addOnceFun(this.addCube,1 / 5);
            addOnceFun(this.lieuDespise,3 / 5);
            addOnceFun(this.gundamShow,3 / 5);
         }
      }
      
      override public function bodyAdd(b0:*) : *
      {
         if(b0 is ChargerBody)
         {
            b0.ai.bilvArr = [1,1];
            this.chargerSpawned = true;
            if(this.lieu != null && this.lieu.die == 0 && !this.chargerDefeated && !this.finaleScheduled && this.state != "chargerRegroup")
            {
               this.lieu.ai.cutsceneLocked = false;
               this.lieu.ai.enabled = true;
            }
         }
      }
      
      private function waitLieuForCharger() : void
      {
         if(this.chargerDefeated || this.finaleScheduled)
         {
            removeFun(this.waitLieuForCharger);
            return;
         }
         if(this.lieu == null || this.lieu.die > 0 || hero == null || hero.mot == null)
         {
            this.completeChargerRegroup();
            return;
         }
         var locked:Boolean = Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null;
         var leftSafe:Number = locked ? Game.oneScene.viewRangeRect2.x + 190 : hero.mot.x0 - 300;
         var rightSafe:Number = locked ? Game.oneScene.viewRangeRect2.right - 190 : hero.mot.x0 + 300;
         var inZone:Boolean = this.lieu.mot.x0 >= leftSafe && this.lieu.mot.x0 <= rightSafe;
         var nearHero:Boolean = Math.abs(this.lieu.mot.x0 - hero.mot.x0) <= 440;
         if(inZone && nearHero)
         {
            this.completeChargerRegroup();
            return;
         }
         ++this.chargerRegroupTicks;
         var destX:Number = hero.mot.x0 - 150;
         if(leftSafe + 20 <= rightSafe - 20)
         {
            if(destX < leftSafe + 20)
            {
               destX = leftSafe + 20;
            }
            else if(destX > rightSafe - 20)
            {
               destX = rightSafe - 20;
            }
         }
         else if(locked)
         {
            destX = Game.oneScene.viewRangeRect2.x + Game.oneScene.viewRangeRect2.width / 2;
         }
         if(this.chargerRegroupTicks >= 60)
         {
            this.lieu.teleportToSafePoint(destX,hero.mot.y0,hero.mot.x0 >= destX);
            this.completeChargerRegroup();
            return;
         }
         this.lieu.mot.viewB = false;
         this.lieu.stopWeapons();
         if(this.lieu.mot.vy0 < -4)
         {
            this.lieu.mot.vy0 = 0;
         }
         var dx:Number = destX - this.lieu.mot.x0;
         if(dx >= 0)
         {
            this.lieu.moveToRight();
         }
         else
         {
            this.lieu.moveToLeft();
         }
         if(Math.abs(dx) > 220 && !this.lieu.getSpeedUpB())
         {
            this.lieu.speedUp(0.25);
         }
      }
      
      private function completeChargerRegroup() : void
      {
         removeFun(this.waitLieuForCharger);
         if(this.chargerDefeated || this.finaleScheduled || this.chargerDialogueStarted)
         {
            return;
         }
         this.chargerDialogueStarted = true;
         this.state = "chargerShow";
         if(this.lieu != null && this.lieu.die == 0)
         {
            this.applyZoneWeaponOnce("enemy4","amplitude_lv3");
            this.lieu.haltForCutscene();
            if(Game.oneScene != null && Game.oneScene.lockB && Game.oneScene.viewRangeRect2 != null)
            {
               if(this.lieu.mot.x0 >= Game.oneScene.viewRangeRect2.x + 190 && this.lieu.mot.x0 <= Game.oneScene.viewRangeRect2.right - 190)
               {
                  this.lieu.mot.viewB = true;
               }
            }
            Game.dialogboxGroup.showDialog(this.lieu,"快，主控室遭到攻击！我们必须抓紧时间！");
            if(this.chargerSpawned)
            {
               this.lieu.ai.cutsceneLocked = false;
               this.lieu.ai.enabled = true;
            }
         }
         addOnceFun(this.lieuSay10,3 / 5);
      }
      
      override protected function hitAreaEvent(id0:String, isEventOrderDefineGroupB:Boolean = true) : *
      {
         if(id0 == "enemy1")
         {
            Game.dialogboxGroup.showGameTip("1-1-2");
         }
         else if(id0 == "enemy2")
         {
            addOnceFun(this.lieutenantShow,9 / 5);
         }
         else if(id0 == "enemy3")
         {
            this.applyZoneWeaponOnce("enemy3","microwave_lv3");
         }
         else if(id0 == "enemy4")
         {
            Game.oneScene.showScreenEffect();
            this.state = "chargerRegroup";
            this.chargerRegroupTicks = 0;
            this.chargerSpawned = false;
            this.chargerDialogueStarted = false;
            this.chargerDefeated = false;
            if(this.lieu != null && this.lieu.die == 0)
            {
               this.applyZoneWeaponOnce("enemy4","amplitude_lv3");
               this.lieu.mot.viewB = false;
               this.lieu.ai.cutsceneLocked = true;
               this.lieu.ai.enabled = false;
               this.lieu.stopWeapons();
               addFun(this.waitLieuForCharger);
            }
            else
            {
               this.completeChargerRegroup();
            }
         }
      }
      
      public function lieuSay10() : *
      {
         if(this.chargerDefeated || this.finaleScheduled)
         {
            return;
         }
         if(this.lieu != null && this.lieu.die == 0)
         {
            Game.dialogboxGroup.showDialog(this.lieu,"要是原能魔方被夺走，那就麻烦大了，那可是人类胜利的关键！",null,6);
         }
      }
      
      override public function unlockView() : *
      {
         var cx0:Number = NaN;
         var xx0:Number = NaN;
         if(this.state == "lieuShow")
         {
            this.state = "lieuShowing";
            if(this.lieu != null && this.lieu.die == 0)
            {
               this.lieu.ai.cutsceneLocked = true;
               this.lieu.ai.enabled = false;
               this.lieu.haltForCutscene();
               if(hero != null && hero.mot != null && Math.abs(this.lieu.mot.x0 - hero.mot.x0) > 420)
               {
                  var visX:Number = this.lieu.ai.computeRelocateX(false);
                  this.lieu.teleportToSafePoint(visX,hero.mot.y0,hero.mot.x0 >= visX);
               }
               cx0 = this.lieu.img.x - hero.img.x;
               xx0 = -70;
               if(cx0 > 0)
               {
                  xx0 = 70;
               }
               Game.dialogboxGroup.showDialog(this.lieu,"嘿！列兵！你的超合金战车拥有2种特殊功能！我来帮你激活它们！");
            }
            addOnceFun(this.skillShow,4 / 5);
            addOnceFun(this.skillTeach,0.5 / 5);
            addOnceFun(this.skillTeach2,3 / 5);
            addOnceFun(this.lieuTalk2,4 / 5);
            addOnceFun(super.unlockView,3 / 5);
         }
         else if(this.state == "chargerShow" || this.state == "chargerRegroup")
         {
            this.state = "chargerShowing";
         }
         else
         {
            super.unlockView();
         }
      }
      
      override protected function enemyOverEvent(id0:String) : *
      {
      }
      
      private function grantPrologueExitWeapon() : void
      {
         if(!this.replayMode && Game.gameData != null && Game.gameData.subItems != null)
         {
            if(!this.hasWeaponFamily(Game.gameData.subItems,"elecGun","elecGun_lv1"))
            {
               var items0:ArmsItemsData = Game.gameData.subItems.addItems("elecGun_lv1");
               if(items0 != null && Game.gameData.subItems.getEquipBySite(0) == null)
               {
                  Game.gameData.subItems.bag_to_equip(items0.site,0);
               }
            }
         }
      }

      override public function exitEvent() : *
      {
         this.grantPrologueExitWeapon();
         if(this.gamingUI != null)
         {
            this.gamingUI.showArmsBar();
            this.gamingUI.showSkillIcon();
         }
         if(Game.uiGroup != null && Game.uiGroup.leftUI != null)
         {
            Game.uiGroup.leftUI.showBtn();
         }
         super.exitEvent();
      }
   }
}

