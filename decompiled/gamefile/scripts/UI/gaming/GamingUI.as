package UI.gaming
{
   import UI.login.HeadBtn;
   import data.StringToDefine;
   import flash.display.DisplayObject;
   import flash.display.DisplayObjectContainer;
   import flash.display.MovieClip;
   import flash.display.Sprite;
   import flash.events.Event;
   import flash.events.IOErrorEvent;
   import flash.events.SecurityErrorEvent;
   import flash.geom.Point;
   import flash.geom.Rectangle;
   import flash.net.URLLoader;
   import flash.net.URLRequest;
   import flash.net.URLRequestMethod;
   import flash.text.TextField;
   import gameAll.data.ArmsItemsData;
   import gameAll.data.ArmsItemsDataGroup;
   import gameAll.data.GameData;
   import gameAll.data.challenge.ChallengeTaskDefine;
   import gameAll.data.collect.CollectTaskDefine;
   import gameAll.define.OneTaskDefine;
   import gs.TweenLite;
   import gs.easing.Back;
   import image.GameSprite;
   import net.SWFLoaderManager;
   
   public class GamingUI extends Sprite
   {
      
      public var nowSaveNum:int = 0;
      
      public var nowState:String = "";
      
      public var GD:GameData;
      
      private var _bossBarTarget:* = null;
      
      public var bossBarB:Boolean = false;
      
      public var w:Number = 950;
      
      public var h:Number = 560;
      
      public var swf:SWFLoaderManager;
      
      public var GS:GameSprite;
      
      public var _mc:*;
      
      public var _mc2:ArenaGamingUI;
      
      public var playerName_txt:TextField;
      
      public var head_btn:HeadBtn;
      
      public var time_txt:TextField;
      
      public var gcoin_txt:TextField;
      
      public var score_txt:TextField;
      
      public var hitRate_txt:TextField;
      
      public var hurtNum_txt:TextField;
      
      public var life_bar:LifeBar;
      
      public var energy_bar:LifeBar;
      
      public var exp_bar:LifeBar;
      
      public var boss_bar:LifeBar2;
      
      public var lv_txt:TextField;
      
      public var expTime_txt:TextField;
      
      public var testTxt:TextField;
      
      public var timeLimit_txt:TextField;
      
      public var task_mc:*;
      
      public var pointer:MovieClip;
      
      public var arms1:GamingArmsIcon;
      
      public var arms2:GamingArmsIcon;
      
      public var arms3:GamingArmsIcon;
      
      public var arms4:GamingArmsIcon;
      
      public var arms5:GamingArmsIcon;
      
      public var arms6:GamingArmsIcon;
      
      public var arms7:GamingArmsIcon;
      
      public var arms8:GamingArmsIcon;
      
      public var arms_icon:Array;
      
      public var arms_y:int = 0;
      
      public var testArr:Array = [];
      
      public var nowArmsType:Array = [3,0,0,0,0,0];
      
      public var skillBox:SkillIconBox;
      
      private var _hudReady:Boolean = false;
      
      private var _hudGroups:Object = null;
      
      private var _hudItems:Object = null;
      
      private var _hudLastRev:int = -1;
      
      private var _hudEditMode:Boolean = false;
      
      private var _hudPausedByEditor:Boolean = false;
      
      private var _hudBossPreviewActive:Boolean = false;
      
      private var _hudLastInBattle:Boolean = false;
      
      private var _hudLastIsArena:Boolean = false;
      
      private var _hudFrameTick:int = 0;
      
      private var _hudBusy:Boolean = false;
      
      private var _hudBusyTicks:int = 0;
      
      private var _hudListenerAdded:Boolean = false;
      
      public function GamingUI()
      {
         super();
         this.w = Game.stageWidth;
         this.h = Game.stageHeight;
      }
      
      public function init() : *
      {
         var i:* = undefined;
         var n:* = undefined;
         var name_Arr:Array = ["playerName_txt","head_btn","time_txt","gcoin_txt","score_txt","hitRate_txt","hurtNum_txt","life_bar","energy_bar","exp_bar","boss_bar","lv_txt","expTime_txt","testTxt","timeLimit_txt","task_mc","pointer"];
         for(i in name_Arr)
         {
            this[name_Arr[i]] = this._mc[name_Arr[i]];
         }
         this._mc2.visible = false;
         this.pointer.stop();
         this.pointer.visible = true;
         this.GS = Game.gameSprite;
         this.GD = Game.gameData;
         this.pointer.mouseChildren = false;
         this.pointer.mouseEnabled = false;
         this.arms_icon = [this.arms1,this.arms2,this.arms3,this.arms4,this.arms5,this.arms6,this.arms7,this.arms8];
         for(n in this.arms_icon)
         {
            this.arms_icon[n].numTxt.text = String(n + 1);
            this.arms_icon[n].setType(this.nowArmsType[n]);
         }
         this.boss_bar.visible = false;
         this.head_btn.goLabel("over");
         this.head_btn.mouseEnabled = false;
         this.testTxt.visible = false;
         this.task_mc.visible = false;
         this.timeLimit_txt.visible = false;
         this.skillBox = new SkillIconBox();
         addChild(this.skillBox);
         this.skillBox.x = 227;
         this.skillBox.y = 470;
         this.arms_y = this.arms1.y;
         this.fleshKeyLabels();
         this.hudEnsureListener();
      }

      public function fleshKeyLabels() : *
      {
         var n:int = 0;
         var skillDefine:* = null;
         var skillIcon:* = null;
         if(this.arms_icon != null)
         {
            for(n = 0; n < this.arms_icon.length; n++)
            {
               this.arms_icon[n].numTxt.text = this.keyName(Game.keysGroup.weaponKeys[n]);
            }
         }
         if(this.skillBox != null)
         {
            for(n = 0; n < Game.defineGroup.skill.arr.length; n++)
            {
               skillDefine = Game.defineGroup.skill.arr[n];
               skillIcon = this.skillBox.arr[n];
               if(skillIcon != null && skillDefine.name == "jump")
               {
                  skillIcon.keyTxt.text = this.keyName(Game.keysGroup.getBinding("jumpSkill"));
               }
               else if(skillIcon != null && Game.keysGroup.skillKeys[skillDefine.name] !== undefined)
               {
                  skillIcon.keyTxt.text = this.keyName(int(Game.keysGroup.skillKeys[skillDefine.name]));
               }
            }
         }
         if(this._hudReady && this._hudLastInBattle)
         {
            this.hudUpdateLabels();
            this.hudPostState();
         }
      }

      private function keyName(code:int) : String
      {
         if(code == 32) return "空格";
         if(code >= 48 && code <= 90) return String.fromCharCode(code);
         return String(code);
      }
      
      public function showState(str0:String = "") : *
      {
         if(str0 == "")
         {
            this._mc.visible = true;
            this._mc2.visible = false;
         }
         else if(str0 == "arena")
         {
            this._mc.visible = false;
            this._mc2.visible = true;
         }
      }
      
      public function fleshNameAndHead() : *
      {
         this.playerName_txt.htmlText = "<font color=\'#FFFF00\'>" + this.GD.playerRank + "</font>  " + this.GD.playerName;
         this.head_btn.setText(this.GD.headLabel);
      }
      
      public function addTestText(str0:String) : *
      {
         var text2:String = null;
         var n:* = undefined;
         if(Game.gameDefine.getTestB())
         {
            this.testArr.unshift(str0);
            this.testArr.length = 20;
            text2 = "";
            for(n in this.testArr)
            {
               text2 = this.testArr[n] + "\n" + text2;
            }
            this.testTxt.text = text2;
         }
      }
      
      public function showTaskBox(str0:String = "") : *
      {
         this.task_mc.visible = true;
         if(str0 != "")
         {
            this.task_mc.txt.htmlText = str0;
         }
      }
      
      public function hideTaskBox() : *
      {
         this.task_mc.visible = false;
      }
      
      public function fleshTaskBox() : *
      {
         var td0:OneTaskDefine = Game.gameData.taskData.nowTask;
         var cd0:ChallengeTaskDefine = Game.gameData.challengeTaskData.nowTask;
         var cd2:CollectTaskDefine = Game.gameData.collectTaskData.nowTask;
         var cd3:CollectTaskDefine = Game.gameData.weekTaskData.nowTask;
         var str0:String = "";
         if(td0.state != "no")
         {
            str0 += td0.getDiffString() + "“" + this.getFontColor(td0.getLevelString(),"#33FF00") + "”";
            str0 += "\n击杀任意怪物";
            str0 += "\n已经击杀 " + this.getFontColor(td0.completeNum + "/" + td0.maxNum,"#33FF00") + " 只";
            if(td0.state == "complete")
            {
               str0 += this.getFontColor("（已完成）","#FFFF00");
            }
            this.showTaskBox(str0);
         }
         else if(cd0 is ChallengeTaskDefine)
         {
            str0 += cd0.getDiffString() + "“" + this.getFontColor(Game.LG.filter.getBeforeLevel(cd0.targetDiff,cd0.targetLevel).name,"#33FF00") + "”";
            str0 += "\n击杀目标“" + this.getFontColor(cd0.enemyName,"#33FF00") + "”";
            str0 += "\n" + this.getFontColor(cd0.getRequest(),"#FF66FF");
            if(cd0.state == "ing")
            {
               if(this.GD.challengeTaskData.getFail(cd0.index) == "timeout")
               {
                  str0 += this.getFontColor("（时间超出，未完成）","#FF0000");
               }
               else if(this.GD.challengeTaskData.getFail(cd0.index) == "died")
               {
                  str0 += this.getFontColor("（死亡一次，未完成）","#FF0000");
               }
               else
               {
                  str0 += this.getFontColor("（进行中……）","#33FF00");
               }
            }
            else if(cd0.state == "complete")
            {
               str0 += this.getFontColor("（已完成）","#FFFF00");
            }
            this.showTaskBox(str0);
         }
         else if(cd2 is CollectTaskDefine)
         {
            str0 += "“第六章-第九章”任意关卡";
            str0 += "\n收集“" + this.getFontColor(cd2.cnItems,"#FF66FF") + "”" + cd2.targetNum + "个\n";
            if(cd2.state == "ing")
            {
               str0 += this.getFontColor("（已收集" + this.GD.collectTaskData.nowNum + "个）","#33FF00");
            }
            else if(cd2.state == "complete")
            {
               str0 += this.getFontColor("（已完成）","#FFFF00");
            }
            this.showTaskBox(str0);
         }
         else if(cd3 is CollectTaskDefine)
         {
            str0 += "任意关卡";
            str0 += "\n杀死怪物" + cd3.targetNum + "个\n";
            if(cd3.state == "ing")
            {
               str0 += this.getFontColor("（已杀死" + this.GD.weekTaskData.nowNum + "个）","#33FF00");
            }
            else if(cd3.state == "complete")
            {
               str0 += this.getFontColor("（已完成）","#FFFF00");
            }
            this.showTaskBox(str0);
         }
         else
         {
            this.hideTaskBox();
         }
      }
      
      public function fleshBar() : *
      {
         var n:* = undefined;
         var id0:ArmsItemsData = null;
         var site0:int = 0;
         var icon0:GamingArmsIcon = null;
         this.GD.gameTime += 1 / 6;
         if(this.GD.gameTime >= (this.nowSaveNum + 1) * 10 * 60)
         {
            Game.eventGroup.weekExtraSave();
            Game.uiGroup.saveDataNoUI();
            ++this.nowSaveNum;
         }
         this.life_bar.inData(this.GD.nowLife,this.GD.maxLife);
         this.exp_bar.inData(this.GD.nowExp,this.GD.maxExp);
         this.gcoin_txt.text = String(this.GD.GCoin);
         this.score_txt.text = String(this.GD.score);
         this.time_txt.text = StringToDefine.getTimeStr(this.GD.gameTime);
         this.hitRate_txt.text = int(this.GD.hitBulletNum / this.GD.bulletNum * 1000) / 10 + " %";
         this.hurtNum_txt.text = int(this.GD.nowHurtNum) + "";
         var armsItems:ArmsItemsDataGroup = this.GD.armsItems;
         var arr0:Array = armsItems.equArr;
         for(n in arr0)
         {
            id0 = arr0[n];
            site0 = id0.site;
            icon0 = this.arms_icon[site0];
            icon0.setEnergy(id0.getEnergyPer());
         }
         if(Boolean(this.GD.nowArmsData))
         {
            this.energy_bar.inData(this.GD.nowArmsData.nowEnergy,this.GD.nowArmsData.maxEnergy);
         }
         else
         {
            this.energy_bar.inData(0,0);
         }
         if(this._bossBarTarget != null)
         {
            this.boss_bar.inData(this._bossBarTarget.define.nowLife,this._bossBarTarget.define.maxLife);
         }
         var bb0:Boolean = this.GD.challengeTaskData.timeTrigger(this.GD.gameTime);
         if(!bb0)
         {
            this.fleshTaskBox();
         }
         this._mc2.fleshBar();
      }
      
      private function getFontColor(str:String, _color1:String = "#999999") : String
      {
         return "<font color=\'" + _color1 + "\'>" + str + "</font>";
      }
      
      public function fleshArms() : *
      {
         var n:* = undefined;
         var icon0:GamingArmsIcon = null;
         var armsItems:ArmsItemsDataGroup = this.GD.armsItems;
         for(n in this.arms_icon)
         {
            icon0 = this.arms_icon[n];
            icon0.inData_byItems(armsItems.getEquipBySite(n));
            icon0.setState(armsItems.armsState[n]);
            icon0.showAlpha();
         }
         this.arms_icon[this.GD.nowArmsIndex].show();
         this.fleshTaskBox();
         this.timeLimit_txt.visible = false;
      }
      
      public function fleshShowArms() : *
      {
      }
      
      public function hideSkillIcon() : *
      {
         this.skillBox.y = 580;
      }
      
      public function showSkillIcon() : *
      {
         TweenLite.to(this.skillBox,0.5,{
            "y":486,
            "ease":Back.easeOut
         });
      }
      
      public function showArmsBar() : *
      {
         var n:* = undefined;
         var icon0:* = undefined;
         var targetX:Number = 0;
         var targetY:Number = 0;
         for(n in this.arms_icon)
         {
            icon0 = this.arms_icon[n];
            if(icon0 == null)
            {
               continue;
            }
            targetY = this.hudGetTargetY("weapon_" + n,this.arms_y);
            targetX = this.hudGetTargetX("weapon_" + n,icon0.x);
            icon0.x = targetX;
            TweenLite.to(icon0,0.5,{
               "y":targetY,
               "ease":Back.easeOut
            });
         }
      }
      
      public function hideArmsBar() : *
      {
         var n:* = undefined;
         var icon0:* = undefined;
         for(n in this.arms_icon)
         {
            icon0 = this.arms_icon[n];
            icon0.y = 580;
         }
      }
      
      public function showBossBar() : *
      {
         var targetX:Number = 0;
         var targetY:Number = 0;
         if(this.boss_bar == null)
         {
            return;
         }
         if(!this.bossBarB)
         {
            this.bossBarB = true;
            this.boss_bar.visible = true;
            targetX = this.hudGetTargetX("bossBar",this.boss_bar.x);
            targetY = this.hudGetTargetY("bossBar",23.5);
            this.boss_bar.x = targetX;
            this.boss_bar.y = targetY - 77;
            this.hudApplyGroup("bossBar");
            this.boss_bar.x = targetX;
            this.boss_bar.y = targetY - 77;
            TweenLite.to(this.boss_bar,0.3,{
               "y":targetY,
               "ease":Back.easeOut
            });
         }
      }
      
      public function hideBossBar() : *
      {
         var targetY:Number = 0;
         if(this._hudBossPreviewActive || this.boss_bar == null)
         {
            return;
         }
         if(this.bossBarB)
         {
            this.bossBarB = false;
            targetY = this.hudGetTargetY("bossBar",23.5);
            TweenLite.to(this.boss_bar,0.3,{
               "y":targetY - 77,
               "ease":Back.easeIn,
               "onComplete":this.hudOnHideBossComplete
            });
         }
      }
      
      public function set bossBarTarget(b0:*) : *
      {
         var type0:int = 0;
         if(this._bossBarTarget != b0)
         {
            this._bossBarTarget = b0;
            if(this._bossBarTarget != null)
            {
               this.showBossBar();
               this.boss_bar.inData(this._bossBarTarget.define.nowLife,this._bossBarTarget.define.maxLife);
               type0 = 0;
               if(this._bossBarTarget.type == "super")
               {
                  type0 = 1;
               }
               else if(this._bossBarTarget.type == "champion")
               {
                  type0 = 2;
               }
               else if(this._bossBarTarget.type == "boss")
               {
                  type0 = 0;
               }
               this.boss_bar.unitName(this._bossBarTarget.define.name,type0,this._bossBarTarget.ai.skill.getCn());
            }
            else
            {
               this.hideBossBar();
            }
         }
      }
      
      public function get bossBarTarget() : *
      {
         return this._bossBarTarget;
      }

      private function hudEnsureListener() : void
      {
         if(!this._hudListenerAdded)
         {
            this.addEventListener(Event.ENTER_FRAME,this.hudOnEnterFrame);
            this._hudListenerAdded = true;
         }
      }

      private function hudOnEnterFrame(e:Event) : void
      {
         var inBattle:Boolean = false;
         var isArena:Boolean = false;
         var wasInBattle:Boolean = false;
         var wasReady:Boolean = false;
         var interval:int = 10;
         try
         {
            this._hudFrameTick++;
            inBattle = this.hudIsNormalBattle();
            isArena = this.hudIsArena();
            wasInBattle = this._hudLastInBattle;
            if(inBattle != this._hudLastInBattle || isArena != this._hudLastIsArena)
            {
               this._hudLastInBattle = inBattle;
               this._hudLastIsArena = isArena;
               if(inBattle)
               {
                  if(!this._hudReady)
                  {
                     this.hudCaptureBaseline();
                  }
                  if(this._hudItems != null)
                  {
                     this.hudApplyAll();
                  }
               }
               else if(wasInBattle)
               {
                  if(this._hudEditMode)
                  {
                     this.hudSetEditMode(false);
                  }
                  this._hudBossPreviewActive = false;
                  this._hudPausedByEditor = false;
                  if(this._bossBarTarget == null && !this.bossBarB && this.boss_bar != null)
                  {
                     this.boss_bar.visible = false;
                  }
               }
               this.hudPostState();
            }
            else if(inBattle && !this._hudReady)
            {
               wasReady = this._hudReady;
               this.hudCaptureBaseline();
               if(this._hudReady && !wasReady)
               {
                  if(this._hudItems != null)
                  {
                     this.hudApplyAll();
                  }
                  this.hudPostState();
               }
            }
            if(inBattle && this._hudReady)
            {
               if(this._hudBusy)
               {
                  this._hudBusyTicks++;
                  if(this._hudBusyTicks > 30)
                  {
                     this._hudBusy = false;
                     this._hudBusyTicks = 0;
                  }
               }
               if(this._hudEditMode)
               {
                  interval = 2;
               }
               else
               {
                  interval = 8;
               }
               if(this._hudFrameTick % interval == 0)
               {
                  this.hudPoll();
               }
            }
         }
         catch(err:Error)
         {
         }
      }

      private function hudIsNormalBattle() : Boolean
      {
         return this.stage != null && this.visible && this._mc != null && this._mc.visible && (this._mc2 == null || !this._mc2.visible);
      }

      private function hudIsArena() : Boolean
      {
         return this.stage != null && this.visible && this._mc2 != null && this._mc2.visible;
      }

      private function hudGetAllIds() : Array
      {
         return ["status","topInfo","vipAuto","vipAutoCont","battleStats","btn_volume","btn_menu","btn_bag","btn_shop","bossBar","skill_0","skill_1","skill_2","skill_3","skill_4","weapon_0","weapon_1","weapon_2","weapon_3","weapon_4","weapon_5","weapon_6","weapon_7"];
      }

      private function hudGetObjectBounds(obj:DisplayObject) : Rectangle
      {
         var b:Rectangle = null;
         if(obj == null || this.stage == null)
         {
            return null;
         }
         try
         {
            b = obj.getBounds(this.stage);
         }
         catch(e:Error)
         {
            b = null;
         }
         return b;
      }

      private function hudGetTightBounds(obj:DisplayObject, excludeA:DisplayObject = null, excludeB:DisplayObject = null) : Rectangle
      {
         var doc:DisplayObjectContainer = obj as DisplayObjectContainer;
         var i:int = 0;
         var child:DisplayObject = null;
         var cb:Rectangle = null;
         var merged:Rectangle = null;
         if(doc == null || this.stage == null)
         {
            return this.hudGetObjectBounds(obj);
         }
         try
         {
            for(i = 0; i < doc.numChildren; i++)
            {
               child = doc.getChildAt(i);
               if(child == null || child == excludeA || child == excludeB)
               {
                  continue;
               }
               cb = this.hudGetObjectBounds(child);
               if(cb != null && cb.width > 0 && cb.height > 0)
               {
                  merged = merged == null ? cb.clone() : merged.union(cb);
               }
            }
         }
         catch(e:Error)
         {
            merged = null;
         }
         if(merged == null)
         {
            return this.hudGetObjectBounds(obj);
         }
         return merged;
      }

      private function hudContainsObject(arr:Array, obj:Object) : Boolean
      {
         var i:int = 0;
         if(arr == null || obj == null)
         {
            return false;
         }
         for(i = 0; i < arr.length; i++)
         {
            if(arr[i] == obj)
            {
               return true;
            }
         }
         return false;
      }

      private function hudSkillKeyText(i:int) : String
      {
         var txt:String = "";
         if(this.skillBox == null || this.skillBox.arr == null)
         {
            return "";
         }
         if(i < 0 || i >= this.skillBox.arr.length || this.skillBox.arr[i] == null)
         {
            return "";
         }
         try
         {
            if(this.skillBox.arr[i].keyTxt != null && this.skillBox.arr[i].keyTxt.text != null)
            {
               txt = String(this.skillBox.arr[i].keyTxt.text);
            }
         }
         catch(e:Error)
         {
            txt = "";
         }
         return txt;
      }

      private function hudFinalizeGroup(id:String, label:String, tempMembers:Array) : Object
      {
         var i:int = 0;
         var minX:Number = 0;
         var minY:Number = 0;
         var maxX:Number = 0;
         var maxY:Number = 0;
         var hasBounds:Boolean = false;
         var tm:Object = null;
         var b:Rectangle = null;
         var obj:DisplayObject = null;
         var pivot:Point = null;
         var localPivot:Point = null;
         var members:Array = [];
         var rec:Object = null;
         var group:Object = null;
         if(tempMembers != null)
         {
            for(i = 0; i < tempMembers.length; i++)
            {
               tm = tempMembers[i];
               if(tm == null)
               {
                  continue;
               }
               b = tm.bounds as Rectangle;
               if(b == null)
               {
                  continue;
               }
               if(!hasBounds)
               {
                  minX = b.x;
                  minY = b.y;
                  maxX = b.x + b.width;
                  maxY = b.y + b.height;
                  hasBounds = true;
               }
               else
               {
                  if(b.x < minX)
                  {
                     minX = b.x;
                  }
                  if(b.y < minY)
                  {
                     minY = b.y;
                  }
                  if(b.x + b.width > maxX)
                  {
                     maxX = b.x + b.width;
                  }
                  if(b.y + b.height > maxY)
                  {
                     maxY = b.y + b.height;
                  }
               }
            }
            for(i = 0; i < tempMembers.length; i++)
            {
               tm = tempMembers[i];
               if(tm == null)
               {
                  continue;
               }
               obj = tm.obj as DisplayObject;
               if(obj == null)
               {
                  continue;
               }
               pivot = new Point(minX,minY);
               localPivot = pivot;
               try
               {
                  if(obj.parent != null)
                  {
                     localPivot = obj.parent.globalToLocal(pivot);
                  }
               }
               catch(e:Error)
               {
                  localPivot = pivot;
               }
               rec = {
                  obj:obj,
                  baseX:Number(tm.baseX),
                  baseY:Number(tm.baseY),
                  baseScaleX:obj.scaleX,
                  baseScaleY:obj.scaleY,
                  baseAlpha:obj.alpha,
                  pivotX:localPivot.x,
                  pivotY:localPivot.y,
                  isArms:Boolean(tm.isArms)
               };
               members.push(rec);
            }
         }
         group = {
            id:id,
            label:label,
            bx:minX,
            by:minY,
            bw:maxX - minX,
            bh:maxY - minY,
            members:members
         };
         return group;
      }

      public function hudCaptureBaseline() : void
      {
         var i:int = 0;
         var n:int = 0;
         var groups:Object = null;
         var temp:Array = null;
         var obj:DisplayObject = null;
         var child:DisplayObject = null;
         var b:Rectangle = null;
         var leftUI:* = null;
         var statusFixed:Array = null;
         var statusExclude:Array = null;
         var topFixed:Array = null;
         var topExclude:Array = null;
         var statusAnon:Array = null;
         var leftObjs:Array = null;
         var heroObj:DisplayObject = null;
         var vipObj:DisplayObject = null;
         var bossObj:DisplayObject = null;
         var oldBossY:Number = 0;
         var oldBossVisible:Boolean = false;
         var oldSkillBoxY:Number = 0;
         var oldArmY:Number = 0;
         var sObj:DisplayObject = null;
         var aObj:DisplayObject = null;
         var keyText:String = "";
         var label:String = "";
         if(this._hudReady)
         {
            return;
         }
         if(this.stage == null || this._mc == null || this.skillBox == null || this.arms_icon == null)
         {
            return;
         }
         if(Game.uiGroup == null || Game.uiGroup.leftUI == null)
         {
            return;
         }
         leftUI = Game.uiGroup.leftUI;
         groups = {};
         temp = [];
         statusAnon = [];
         statusFixed = [this.head_btn,this.life_bar,this.energy_bar,this.exp_bar,this.lv_txt,this.playerName_txt,this.expTime_txt];
         statusExclude = [this.pointer,this.boss_bar,this.task_mc,this.timeLimit_txt,this.testTxt,this.score_txt,this.hitRate_txt,this.hurtNum_txt,this.time_txt,this.gcoin_txt];
         for(i = 0; i < statusFixed.length; i++)
         {
            obj = statusFixed[i] as DisplayObject;
            if(obj == null)
            {
               continue;
            }
            b = this.hudGetObjectBounds(obj);
            if(b == null)
            {
               continue;
            }
            temp.push({
               obj:obj,
               baseX:obj.x,
               baseY:obj.y,
               isArms:false,
               bounds:b
            });
         }
         try
         {
            n = int(this._mc.numChildren);
            for(i = 0; i < n; i++)
            {
               child = this._mc.getChildAt(i) as DisplayObject;
               if(child == null)
               {
                  continue;
               }
               if(this.hudContainsObject(statusFixed,child))
               {
                  continue;
               }
               if(this.hudContainsObject(statusExclude,child))
               {
                  continue;
               }
               b = this.hudGetObjectBounds(child);
               if(b == null)
               {
                  continue;
               }
               if(b.width > 0 && b.height > 0 && b.right <= 520 && b.bottom <= 240)
               {
                  temp.push({
                     obj:child,
                     baseX:child.x,
                     baseY:child.y,
                     isArms:false,
                     bounds:b
                  });
                  statusAnon.push(child);
               }
            }
         }
         catch(e:Error)
         {
         }
         groups.status = this.hudFinalizeGroup("status","状态栏",temp);
         var topInfoTemp:Array = [];
         var statsTemp:Array = [];
         var timeRect:Rectangle = null;
         var statsRect:Rectangle = null;
         var splitX:Number = 965;
         var centerX:Number = 0;
         var statsFixed:Array = null;
         var vipPt:Point = null;
         var shiftX:Number = 0;
         var targetStatsX:Number = 0;
         var mRec:Object = null;
         topFixed = [this.time_txt,this.gcoin_txt];
         statsFixed = [this.hitRate_txt,this.hurtNum_txt,this.score_txt];
         topExclude = [this.pointer,this.boss_bar,this.task_mc,this.timeLimit_txt,this.testTxt,this.score_txt,this.hitRate_txt,this.hurtNum_txt,this.head_btn,this.life_bar,this.energy_bar,this.exp_bar,this.lv_txt,this.playerName_txt,this.expTime_txt,this.time_txt,this.gcoin_txt];
         for(i = 0; i < statusAnon.length; i++)
         {
            topExclude.push(statusAnon[i]);
         }
         for(i = 0; i < topFixed.length; i++)
         {
            obj = topFixed[i] as DisplayObject;
            if(obj == null)
            {
               continue;
            }
            b = this.hudGetObjectBounds(obj);
            if(b == null)
            {
               continue;
            }
            timeRect = timeRect == null ? b.clone() : timeRect.union(b);
            topInfoTemp.push({
               obj:obj,
               baseX:obj.x,
               baseY:obj.y,
               isArms:false,
               bounds:b
            });
         }
         for(i = 0; i < statsFixed.length; i++)
         {
            obj = statsFixed[i] as DisplayObject;
            if(obj == null)
            {
               continue;
            }
            b = this.hudGetObjectBounds(obj);
            if(b == null)
            {
               continue;
            }
            statsRect = statsRect == null ? b.clone() : statsRect.union(b);
            statsTemp.push({
               obj:obj,
               baseX:obj.x,
               baseY:obj.y,
               isArms:false,
               bounds:b
            });
         }
         if(timeRect != null && statsRect != null)
         {
            splitX = (timeRect.right + statsRect.left) * 0.5;
         }
         try
         {
            n = int(this._mc.numChildren);
            for(i = 0; i < n; i++)
            {
               child = this._mc.getChildAt(i) as DisplayObject;
               if(child == null)
               {
                  continue;
               }
               if(this.hudContainsObject(topExclude,child))
               {
                  continue;
               }
               b = this.hudGetObjectBounds(child);
               if(b == null)
               {
                  continue;
               }
               if(b.width > 0 && b.height > 0 && b.left >= 520 && b.bottom <= 240)
               {
                  centerX = b.left + b.width * 0.5;
                  if(centerX < splitX)
                  {
                     topInfoTemp.push({
                        obj:child,
                        baseX:child.x,
                        baseY:child.y,
                        isArms:false,
                        bounds:b
                     });
                  }
                  else
                  {
                     statsTemp.push({
                        obj:child,
                        baseX:child.x,
                        baseY:child.y,
                        isArms:false,
                        bounds:b
                     });
                  }
               }
            }
         }
         catch(e:Error)
         {
         }
         groups.topInfo = this.hudFinalizeGroup("topInfo","时间与G币",topInfoTemp);
         groups.battleStats = this.hudFinalizeGroup("battleStats","命中率/被击中/积分",statsTemp);
         if(groups.battleStats != null && groups.battleStats.bw > 0 && groups.battleStats.bx + groups.battleStats.bw > this.w)
         {
            targetStatsX = groups.topInfo != null && groups.topInfo.bw > 0 ? groups.topInfo.bx - groups.battleStats.bw - 12 : this.w - groups.battleStats.bw - 170;
            if(targetStatsX < 320)
            {
               targetStatsX = 320;
            }
            shiftX = targetStatsX - groups.battleStats.bx;
            groups.battleStats.bx = targetStatsX;
            if(groups.battleStats.members != null)
            {
               for(i = 0; i < groups.battleStats.members.length; i++)
               {
                  mRec = groups.battleStats.members[i];
                  if(mRec != null)
                  {
                     mRec.baseX = Number(mRec.baseX) + shiftX;
                     mRec.pivotX = Number(mRec.pivotX) + shiftX;
                  }
               }
            }
         }
         temp = [];
         heroObj = null;
         try
         {
            heroObj = leftUI.heroai_btn as DisplayObject;
         }
         catch(e:Error)
         {
            heroObj = null;
         }
         if(heroObj != null)
         {
            b = this.hudGetObjectBounds(heroObj);
            if(b != null)
            {
               temp.push({
                  obj:heroObj,
                  baseX:heroObj.x,
                  baseY:heroObj.y,
                  isArms:false,
                  bounds:b
               });
            }
         }
         groups.vipAuto = this.hudFinalizeGroup("vipAuto","VIP托管按钮",temp);
         temp = [];
         vipObj = null;
         try
         {
            vipObj = leftUI.getVipAutoToggle() as DisplayObject;
         }
         catch(e:Error)
         {
            vipObj = null;
         }
         if(vipObj != null)
         {
            b = this.hudGetObjectBounds(vipObj);
            if(b == null || b.width <= 0 || b.height <= 0)
            {
               vipPt = new Point(vipObj.x,vipObj.y);
               try
               {
                  if(vipObj.parent != null)
                  {
                     vipPt = vipObj.parent.localToGlobal(vipPt);
                  }
               }
               catch(e:Error)
               {
               }
               b = new Rectangle(vipPt.x,vipPt.y,114,36);
            }
            temp.push({
               obj:vipObj,
               baseX:vipObj.x,
               baseY:vipObj.y,
               isArms:false,
               bounds:b
            });
         }
         groups.vipAutoCont = this.hudFinalizeGroup("vipAutoCont","连续托管开关",temp);
         temp = [];
         obj = leftUI.volume_btn as DisplayObject;
         if(obj != null)
         {
            b = this.hudGetObjectBounds(obj);
            if(b != null)
            {
               temp.push({
                  obj:obj,
                  baseX:obj.x,
                  baseY:obj.y,
                  isArms:false,
                  bounds:b
               });
            }
         }
         groups.btn_volume = this.hudFinalizeGroup("btn_volume","声音按钮",temp);
         temp = [];
         obj = leftUI.menu_btn as DisplayObject;
         if(obj != null)
         {
            b = this.hudGetObjectBounds(obj);
            if(b != null)
            {
               temp.push({
                  obj:obj,
                  baseX:obj.x,
                  baseY:obj.y,
                  isArms:false,
                  bounds:b
               });
            }
         }
         groups.btn_menu = this.hudFinalizeGroup("btn_menu","菜单按钮",temp);
         temp = [];
         obj = leftUI.toBag_btn as DisplayObject;
         if(obj != null)
         {
            b = this.hudGetObjectBounds(obj);
            if(b != null)
            {
               temp.push({
                  obj:obj,
                  baseX:obj.x,
                  baseY:obj.y,
                  isArms:false,
                  bounds:b
               });
            }
         }
         child = leftUI.fill_tip as DisplayObject;
         if(child != null)
         {
            temp.push({
               obj:child,
               baseX:child.x,
               baseY:child.y,
               isArms:false,
               bounds:null
            });
         }
         groups.btn_bag = this.hudFinalizeGroup("btn_bag","背包按钮",temp);
         temp = [];
         obj = leftUI.shop_btn as DisplayObject;
         if(obj != null)
         {
            b = this.hudGetObjectBounds(obj);
            if(b != null)
            {
               temp.push({
                  obj:obj,
                  baseX:obj.x,
                  baseY:obj.y,
                  isArms:false,
                  bounds:b
               });
            }
         }
         groups.btn_shop = this.hudFinalizeGroup("btn_shop","商城按钮",temp);
         temp = [];
         bossObj = this.boss_bar as DisplayObject;
         if(bossObj != null)
         {
            oldBossY = bossObj.y;
            oldBossVisible = bossObj.visible;
            try
            {
               bossObj.visible = true;
               bossObj.y = 23.5;
               b = this.hudGetObjectBounds(bossObj);
               if(b != null)
               {
                  temp.push({
                     obj:bossObj,
                     baseX:bossObj.x,
                     baseY:23.5,
                     isArms:false,
                     bounds:b
                  });
               }
               groups.bossBar = this.hudFinalizeGroup("bossBar","Boss 血条",temp);
            }
            catch(e:Error)
            {
               groups.bossBar = this.hudFinalizeGroup("bossBar","Boss 血条",temp);
            }
            bossObj.y = oldBossY;
            bossObj.visible = oldBossVisible;
         }
         else
         {
            groups.bossBar = this.hudFinalizeGroup("bossBar","Boss 血条",temp);
         }
         oldSkillBoxY = this.skillBox.y;
         try
         {
            this.skillBox.y = 486;
            for(i = 0; i < 5; i++)
            {
               temp = [];
               sObj = null;
               if(this.skillBox.arr != null && i < this.skillBox.arr.length)
               {
                  sObj = this.skillBox.arr[i] as DisplayObject;
               }
               if(sObj != null)
               {
                  b = null;
                  try
                  {
                     if(this.skillBox.arr[i].boader != null)
                     {
                        b = this.hudGetObjectBounds(this.skillBox.arr[i].boader as DisplayObject);
                     }
                  }
                  catch(e:Error)
                  {
                     b = null;
                  }
                  if(b == null || b.width <= 0 || b.height <= 0)
                  {
                     b = this.hudGetObjectBounds(sObj);
                  }
                  if(b != null)
                  {
                     temp.push({
                        obj:sObj,
                        baseX:sObj.x,
                        baseY:sObj.y,
                        isArms:false,
                        bounds:b
                     });
                  }
               }
               keyText = this.hudSkillKeyText(i);
               label = "技能 " + (i + 1);
               if(keyText != "")
               {
                  label = "技能 " + (i + 1) + " (" + keyText + ")";
               }
               groups["skill_" + i] = this.hudFinalizeGroup("skill_" + i,label,temp);
            }
         }
         catch(e:Error)
         {
         }
         this.skillBox.y = oldSkillBoxY;
         for(i = 0; i < 5; i++)
         {
            if(groups["skill_" + i] == null)
            {
               keyText = this.hudSkillKeyText(i);
               label = "技能 " + (i + 1);
               if(keyText != "")
               {
                  label = "技能 " + (i + 1) + " (" + keyText + ")";
               }
               groups["skill_" + i] = this.hudFinalizeGroup("skill_" + i,label,[]);
            }
         }
         for(i = 0; i < 8; i++)
         {
            temp = [];
            label = "武器 " + (i + 1);
            aObj = null;
            if(i < this.arms_icon.length)
            {
               aObj = this.arms_icon[i] as DisplayObject;
            }
            if(aObj != null)
            {
               oldArmY = aObj.y;
               try
               {
                  aObj.y = this.arms_y;
                  b = this.hudGetTightBounds(aObj,this.arms_icon[i].light as DisplayObject,this.arms_icon[i].icon as DisplayObject);
                  if(b != null)
                  {
                     temp.push({
                        obj:aObj,
                        baseX:aObj.x,
                        baseY:this.arms_y,
                        isArms:true,
                        bounds:b
                     });
                  }
                  groups["weapon_" + i] = this.hudFinalizeGroup("weapon_" + i,label,temp);
               }
               catch(e:Error)
               {
                  groups["weapon_" + i] = this.hudFinalizeGroup("weapon_" + i,label,temp);
               }
               aObj.y = oldArmY;
            }
            else
            {
               groups["weapon_" + i] = this.hudFinalizeGroup("weapon_" + i,label,temp);
            }
         }
         this._hudGroups = groups;
         this._hudReady = true;
         if(this._hudItems != null)
         {
            this.hudApplyAll();
         }
      }

      private function hudGetConfig(id:String) : Object
      {
         var res:Object = {
            dx:0,
            dy:0,
            scale:1,
            alpha:1
         };
         var cfg:Object = null;
         var v:Number = 0;
         try
         {
            if(this._hudItems != null && this._hudItems[id] != null)
            {
               cfg = this._hudItems[id];
               if(cfg.dx != undefined)
               {
                  v = Number(cfg.dx);
                  if(!isNaN(v))
                  {
                     res.dx = v;
                  }
               }
               if(cfg.dy != undefined)
               {
                  v = Number(cfg.dy);
                  if(!isNaN(v))
                  {
                     res.dy = v;
                  }
               }
               if(cfg.scale != undefined)
               {
                  v = Number(cfg.scale);
                  if(!isNaN(v))
                  {
                     res.scale = v;
                  }
               }
               if(cfg.alpha != undefined)
               {
                  v = Number(cfg.alpha);
                  if(!isNaN(v))
                  {
                     res.alpha = v;
                  }
               }
            }
         }
         catch(e:Error)
         {
         }
         if(res.scale < 0.4)
         {
            res.scale = 0.4;
         }
         if(res.scale > 1.5)
         {
            res.scale = 1.5;
         }
         if(res.alpha < 0.2)
         {
            res.alpha = 0.2;
         }
         if(res.alpha > 1)
         {
            res.alpha = 1;
         }
         return res;
      }

      public function hudApplyGroup(id:String) : void
      {
         var group:Object = null;
         var cfg:Object = null;
         var members:Array = null;
         var i:int = 0;
         var m:Object = null;
         var obj:DisplayObject = null;
         var dx:Number = 0;
         var dy:Number = 0;
         var scale:Number = 1;
         var alpha:Number = 1;
         var pivotX:Number = 0;
         var pivotY:Number = 0;
         var targetX:Number = 0;
         var targetY:Number = 0;
         if(!this._hudReady || this._hudGroups == null)
         {
            return;
         }
         group = this._hudGroups[id];
         if(group == null)
         {
            return;
         }
         cfg = this.hudGetConfig(id);
         dx = Number(cfg.dx);
         dy = Number(cfg.dy);
         scale = Number(cfg.scale);
         alpha = Number(cfg.alpha);
         members = group.members as Array;
         if(members == null)
         {
            return;
         }
         for(i = 0; i < members.length; i++)
         {
            m = members[i];
            if(m == null)
            {
               continue;
            }
            obj = m.obj as DisplayObject;
            if(obj == null)
            {
               continue;
            }
            try
            {
               pivotX = Number(m.pivotX);
               pivotY = Number(m.pivotY);
               targetX = pivotX + (Number(m.baseX) - pivotX) * scale + dx;
               targetY = pivotY + (Number(m.baseY) - pivotY) * scale + dy;
               obj.scaleX = Number(m.baseScaleX) * scale;
               obj.scaleY = Number(m.baseScaleY) * scale;
               obj.x = targetX;
               if(id == "bossBar")
               {
                  if(this.bossBarB || this._hudBossPreviewActive)
                  {
                     obj.y = targetY;
                  }
               }
               else if(id.indexOf("weapon_") == 0)
               {
                  if(this._hudEditMode || obj.y < 570)
                  {
                     obj.y = targetY;
                  }
               }
               else
               {
                  obj.y = targetY;
               }
               if(Boolean(m.isArms))
               {
                  try
                  {
                     GamingArmsIcon(obj).setCustomAlpha(alpha);
                  }
                  catch(e2:Error)
                  {
                     obj.alpha = Number(m.baseAlpha) * alpha;
                  }
               }
               else
               {
                  obj.alpha = Number(m.baseAlpha) * alpha;
               }
            }
            catch(e:Error)
            {
            }
         }
      }

      public function hudApplyAll() : void
      {
         var ids:Array = this.hudGetAllIds();
         var i:int = 0;
         for(i = 0; i < ids.length; i++)
         {
            this.hudApplyGroup(String(ids[i]));
         }
      }

      private function hudGetTargetX(id:String, fallback:Number) : Number
      {
         var group:Object = null;
         var cfg:Object = null;
         var m:Object = null;
         var members:Array = null;
         var pivotX:Number = 0;
         if(!this._hudReady || this._hudGroups == null)
         {
            return fallback;
         }
         group = this._hudGroups[id];
         if(group == null)
         {
            return fallback;
         }
         members = group.members as Array;
         if(members == null || members.length <= 0)
         {
            return fallback;
         }
         m = members[0];
         if(m == null)
         {
            return fallback;
         }
         cfg = this.hudGetConfig(id);
         pivotX = Number(m.pivotX);
         return pivotX + (Number(m.baseX) - pivotX) * Number(cfg.scale) + Number(cfg.dx);
      }

      private function hudGetTargetY(id:String, fallback:Number) : Number
      {
         var group:Object = null;
         var cfg:Object = null;
         var m:Object = null;
         var members:Array = null;
         var pivotY:Number = 0;
         if(!this._hudReady || this._hudGroups == null)
         {
            return fallback;
         }
         group = this._hudGroups[id];
         if(group == null)
         {
            return fallback;
         }
         members = group.members as Array;
         if(members == null || members.length <= 0)
         {
            return fallback;
         }
         m = members[0];
         if(m == null)
         {
            return fallback;
         }
         cfg = this.hudGetConfig(id);
         pivotY = Number(m.pivotY);
         return pivotY + (Number(m.baseY) - pivotY) * Number(cfg.scale) + Number(cfg.dy);
      }

      public function hudSetEditMode(enabled:Boolean) : void
      {
         if(enabled)
         {
            if(this._hudEditMode)
            {
               return;
            }
            this._hudEditMode = true;
            if(Game.gamingTimerB == true)
            {
               this._hudPausedByEditor = true;
               try
               {
                  Game.eventGroup.pauseGame();
               }
               catch(e:Error)
               {
               }
            }
            if(this._bossBarTarget == null && !this.bossBarB)
            {
               this._hudBossPreviewActive = true;
               if(this.boss_bar != null)
               {
                  this.boss_bar.visible = true;
                  try
                  {
                     this.boss_bar.inData(10000,10000);
                     this.boss_bar.unitName("Boss 血条预览",0,"拖动/缩放/调透明");
                  }
                  catch(e:Error)
                  {
                  }
               }
            }
            this.hudApplyAll();
         }
         else
         {
            if(!this._hudEditMode)
            {
               return;
            }
            this._hudEditMode = false;
            if(this._hudBossPreviewActive)
            {
               this._hudBossPreviewActive = false;
               if(this._bossBarTarget == null && !this.bossBarB && this.boss_bar != null)
               {
                  this.boss_bar.visible = false;
               }
            }
            if(this._hudPausedByEditor)
            {
               this._hudPausedByEditor = false;
               if(!Game.gamingTimerB)
               {
                  try
                  {
                     Game.eventGroup.resumeGame();
                  }
                  catch(e:Error)
                  {
                  }
               }
            }
            this.hudApplyAll();
         }
      }

      private function hudOnHideBossComplete() : void
      {
         if(!this.bossBarB && !this._hudBossPreviewActive && this.boss_bar != null)
         {
            this.boss_bar.visible = false;
         }
      }

      private function hudUpdateLabels() : void
      {
         var i:int = 0;
         var g:Object = null;
         var txt:String = "";
         if(this._hudGroups == null)
         {
            return;
         }
         for(i = 0; i < 5; i++)
         {
            g = this._hudGroups["skill_" + i];
            if(g != null)
            {
               txt = this.hudSkillKeyText(i);
               g.label = "技能 " + (i + 1);
               if(txt != "")
               {
                  g.label = "技能 " + (i + 1) + " (" + txt + ")";
               }
            }
         }
         for(i = 0; i < 8; i++)
         {
            g = this._hudGroups["weapon_" + i];
            if(g != null)
            {
               g.label = "武器 " + (i + 1);
            }
         }
      }

      private function hudBuildStatePayload() : Object
      {
         var payload:Object = null;
         var defaultsMap:Object = {};
         var groupsArr:Array = [];
         var ids:Array = null;
         var i:int = 0;
         var g:Object = null;
         var g2:Object = null;
         payload = {
            inBattle:this._hudLastInBattle,
            isArena:this._hudLastIsArena,
            edit:this._hudEditMode,
            rev:this._hudLastRev,
            stageW:this.w,
            stageH:this.h
         };
         try
         {
            ids = this.hudGetAllIds();
            if(this._hudGroups != null)
            {
               for(i = 0; i < ids.length; i++)
               {
                  g = this._hudGroups[ids[i]];
                  if(g != null)
                  {
                     g2 = {
                        id:g.id,
                        label:g.label,
                        x:Number(g.bx),
                        y:Number(g.by),
                        w:Number(g.bw),
                        h:Number(g.bh)
                     };
                     defaultsMap[g.id] = g2;
                     groupsArr.push(g2);
                  }
               }
            }
            payload.defaults = defaultsMap;
            payload.groups = groupsArr;
            if(this._hudItems != null)
            {
               payload.items = this._hudItems;
            }
         }
         catch(e:Error)
         {
         }
         return payload;
      }

      private function hudPostState() : void
      {
         var payload:Object = null;
         var body:String = null;
         var req:URLRequest = null;
         var loader:URLLoader = null;
         try
         {
            payload = this.hudBuildStatePayload();
            if(payload == null)
            {
               return;
            }
            body = JSON.stringify(payload);
            if(body == null)
            {
               return;
            }
            req = new URLRequest("api/hud-layout/state");
            req.contentType = "application/json";
            req.method = URLRequestMethod.POST;
            req.data = body;
            loader = new URLLoader();
            loader.addEventListener(Event.COMPLETE,this.hudOnPostComplete);
            loader.addEventListener(IOErrorEvent.IO_ERROR,this.hudOnPostError);
            loader.addEventListener(SecurityErrorEvent.SECURITY_ERROR,this.hudOnPostError);
            loader.load(req);
         }
         catch(e:Error)
         {
         }
      }

      private function hudPoll() : void
      {
         var req:URLRequest = null;
         var loader:URLLoader = null;
         if(this._hudBusy)
         {
            return;
         }
         this._hudBusy = true;
         this._hudBusyTicks = 0;
         try
         {
            req = new URLRequest("api/hud-layout/poll");
            req.method = URLRequestMethod.GET;
            loader = new URLLoader();
            loader.addEventListener(Event.COMPLETE,this.hudOnPollComplete);
            loader.addEventListener(IOErrorEvent.IO_ERROR,this.hudOnPollError);
            loader.addEventListener(SecurityErrorEvent.SECURITY_ERROR,this.hudOnPollError);
            loader.load(req);
         }
         catch(e:Error)
         {
            this._hudBusy = false;
            this._hudBusyTicks = 0;
         }
      }

      private function hudOnPostComplete(e:Event) : void
      {
         var raw:* = null;
         try
         {
            raw = URLLoader(e.currentTarget).data;
         }
         catch(err:Error)
         {
            raw = null;
         }
         this.hudHandleResponse(raw);
      }

      private function hudOnPostError(e:Event) : void
      {
      }

      private function hudOnPollComplete(e:Event) : void
      {
         var raw:* = null;
         this._hudBusy = false;
         this._hudBusyTicks = 0;
         try
         {
            raw = URLLoader(e.currentTarget).data;
         }
         catch(err:Error)
         {
            raw = null;
         }
         this.hudHandleResponse(raw);
      }

      private function hudOnPollError(e:Event) : void
      {
         this._hudBusy = false;
         this._hudBusyTicks = 0;
      }

      private function hudHandleResponse(raw:*) : void
      {
         var text:String = null;
         var resp:Object = null;
         var wantEdit:Boolean = false;
         var hasRev:Boolean = false;
         var rev:int = 0;
         var itemsObj:Object = null;
         if(raw == null)
         {
            return;
         }
         try
         {
            if(raw is String)
            {
               text = String(raw);
               if(text == null || text.length == 0)
               {
                  return;
               }
               resp = JSON.parse(text);
            }
            else if(raw is Object)
            {
               resp = raw;
            }
            else
            {
               return;
            }
         }
         catch(err:Error)
         {
            return;
         }
         if(resp == null)
         {
            return;
         }
         try
         {
            if(resp["edit"] != undefined && resp["edit"] != null)
            {
               wantEdit = Boolean(resp["edit"]);
               if(wantEdit && !this.hudIsNormalBattle())
               {
                  wantEdit = false;
               }
               if(wantEdit != this._hudEditMode)
               {
                  this.hudSetEditMode(wantEdit);
               }
            }
            hasRev = resp["rev"] != undefined && resp["rev"] != null;
            if(hasRev)
            {
               rev = int(resp["rev"]);
               if(rev != this._hudLastRev)
               {
                  this._hudLastRev = rev;
                  itemsObj = resp["items"] as Object;
                  if(itemsObj != null && !(itemsObj is Array) && !(itemsObj is String) && !(itemsObj is Number) && !(itemsObj is Boolean))
                  {
                     this._hudItems = itemsObj;
                  }
                  else
                  {
                     this._hudItems = null;
                  }
                  this.hudApplyAll();
               }
            }
            else if(this._hudLastRev == -1 && resp["items"] != null)
            {
               itemsObj = resp["items"] as Object;
               if(itemsObj != null && !(itemsObj is Array) && !(itemsObj is String) && !(itemsObj is Number) && !(itemsObj is Boolean))
               {
                  this._hudLastRev = 0;
                  this._hudItems = itemsObj;
                  this.hudApplyAll();
               }
            }
         }
         catch(err2:Error)
         {
         }
      }
   }
}

