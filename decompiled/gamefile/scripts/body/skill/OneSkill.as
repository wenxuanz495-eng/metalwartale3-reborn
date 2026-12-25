package body.skill
{
   public class OneSkill
   {

      public var index:int = 0;
      
      public var define:SkillDefine = null;
      
      public var levelDefine:OneLevelSkillDefine = null;
      
      public var nowNum:int = 0;
      
      public var time_t:Number = 0;
      
      public var timeUseB:Boolean = false;
      
      public var timeUseFun:Function = null;
      
      public var timeTimeFun:Function = null;
      
      public var timeCloseFun:Function = null;
      
      public var cool_t:Number = -1;
      
      public var jump_t:Number = 10000;
      
      public var enabled:Boolean = true;
      
      public function OneSkill()
      {
         super();
      }
      
      public function initData_byDefine(d0:OneLevelSkillDefine) : *
      {
         this.levelDefine = d0;
         this.nowNum = d0.maxNum;
         this.time_t = d0.maxTime;
         this.cool_t = -1;
         this.timeUseB = false;
      }
      
      // 0 级未学习时 levelDefine 为默认空定义（maxNum/maxTime 均为 0），
      // 1 级及以上至少 maxNum >= 1（time 类技能 maxTime > 0）。
      public function isUnlocked() : Boolean
      {
         if(this.levelDefine == null)
         {
            return false;
         }
         return this.levelDefine.maxNum > 0 || this.levelDefine.maxTime > 0;
      }
      
       public function useSkill() : Boolean
       {
          if(this.getUseB())
          {
             if(this.define.skillType == "time")
             {
                this.timeUseB = true;
                if(this.timeUseFun is Function)
                {
                   this.timeUseFun();
                }
             }
             else if(this.define.skillType == "number")
             {
                if(Game.gameData != null && Game.gameData.modNoSkillCooldown && this.isUnlocked())
                {
                   this.nowNum = this.levelDefine.maxNum;
                }
                else
                {
                   --this.nowNum;
                }
                if(this.timeTimeFun is Function)
                {
                   this.timeUseB = true;
                }
             }
             return true;
          }
          return false;
      }

      public function closeSkill() : *
       {
          if(this.define.skillType == "time")
          {
             this.timeUseB = false;
             if(Game.gameData != null && Game.gameData.modNoSkillCooldown && this.isUnlocked())
             {
                this.cool_t = -1;
             }
             else if(this.levelDefine.coolingTime > 0)
             {
                this.cool_t = 0;
             }
             if(this.timeCloseFun is Function)
             {
                this.timeCloseFun();
             }
          }
          else if(this.timeTimeFun is Function)
          {
             this.timeUseB = false;
          }
          if(Game.gameData != null && Game.gameData.modNoSkillCooldown && this.isUnlocked())
          {
             this.cool_t = -1;
          }
       }
      
      public function getUseB() : Boolean
      {
         if(Game.gameData != null && Game.gameData.modNoSkillCooldown)
         {
            if(!this.isUnlocked())
            {
               return false;
            }
            return this.enabled;
         }
         if(!this.enabled)
         {
            return false;
         }
         if(this.define.skillType == "time")
         {
            return this.cool_t < 0 && this.time_t >= 0.5;
         }
         if(this.define.skillType == "number")
         {
            if(this.define.name == "lighting")
            {
               return this.nowNum > 0 && (this.cool_t < 0 || this.cool_t > 2);
            }
            return this.nowNum > 0;
         }
         return false;
      }
      
      public function getUseNum() : int
      {
         return this.levelDefine.maxNum - this.nowNum;
      }
      
      public function getCoolPer() : Number
      {
         if(this.cool_t > 0)
         {
            return this.cool_t / this.levelDefine.coolingTime;
         }
         return 0;
      }
      
      public function getTimePer() : Number
      {
         if(this.time_t > 0)
         {
            return this.time_t / this.levelDefine.maxTime;
         }
         return 0;
      }
      
      private function numberTimer() : *
      {
         if(Game.gameData != null && Game.gameData.modNoSkillCooldown && this.isUnlocked())
         {
            this.nowNum = this.levelDefine.maxNum;
            this.cool_t = -1;
            return;
         }
         if(this.nowNum < this.levelDefine.maxNum)
         {
            if(this.cool_t < 0)
            {
               this.cool_t = 0;
            }
            else if(this.cool_t >= this.levelDefine.coolingTime)
            {
               ++this.nowNum;
               this.cool_t = -1;
            }
            else
            {
               this.cool_t += 1 / 30;
            }
         }
         else
         {
            this.cool_t = -1;
         }
      }
      
      private function timeTimer() : *
      {
         var noCoolB:Boolean = Game.gameData != null && Game.gameData.modNoSkillCooldown && this.isUnlocked();
         if(this.timeUseB)
         {
            if(this.time_t <= 0)
            {
               this.time_t = 0;
               this.closeSkill();
            }
            else
            {
               this.time_t -= 1 / 30;
               if(this.timeTimeFun is Function)
               {
                  this.timeTimeFun();
               }
            }
         }
          else
          {
             this.jump_t = 10000;
             if(noCoolB)
             {
                this.time_t = this.levelDefine.maxTime;
             }
             else if(this.time_t >= this.levelDefine.maxTime)
             {
                this.time_t = this.levelDefine.maxTime;
             }
             else if(this.levelDefine.recoveryTime > 0)
             {
                this.time_t += 1 / 30 / this.levelDefine.recoveryTime;
             }
             else
             {
                this.time_t = this.levelDefine.maxTime;
             }
            if(noCoolB)
            {
               this.cool_t = -1;
            }
            else if(this.cool_t >= 0 && this.levelDefine.coolingTime > 0)
            {
               this.cool_t += 1 / 30;
               if(this.cool_t >= this.levelDefine.coolingTime)
               {
                  this.cool_t = -1;
               }
            }
            else
            {
               this.cool_t = -1;
            }
         }
         if(noCoolB)
         {
            this.cool_t = -1;
         }
      }
      
       public function skillTimer() : *
       {
          if(this.enabled)
          {
             if(this.define.skillType == "time")
             {
                this.timeTimer();
             }
             else if(this.define.skillType == "number")
             {
                this.numberTimer();
                if(this.timeTimeFun is Function)
                {
                   this.timeTimer();
                }
             }
          }
       }
   }
}

