package gameAll.data
{
   import data.TextWay;
   import flash.utils.getTimer;
   import goods.StarGiftData;
   
   public class GiftData
   {
      
      public static var VERSION:Number = 1.15;
      
      public var oneYuanB:Boolean = false;
      
      public var unlock_arr:Array = new Array();
      
      public var levelunlock_arr:Array = new Array();
      
      public var onePayArr:Array = [];
      
      public var nowGetIndex:int = -1;
      
      public var haveConB:Boolean = false;
      
      public var conClaimed:Array = [];
      
      public var pay29B:Boolean = false;
      
      public var nationalDayGiftB:Boolean = false;
      
      public var nationalDayPayB:Boolean = false;
      
      public var haveSuperNum:int = 0;
      
      private var _killAirshipNum:String = "0";
      
      private var _temp_killAirshipNum:String = "0";
      
      public var buchangB:Boolean = false;
      
      public var turntableflag:String = "";
      
      public var snowyuanshiflag:String = "";
      
      public var unioncontriG:String = "";
      
      public var unioncontriM:String = "";
      
      public var unioncontriGift:String = "";
      
      public var unionShoped:String = "";
      
      public var unionCityFighted:String = "";
      
      public var starShoped:String = "";

      public var starMBCompensated:String = "";
      
      public var growShoped:String = "";
      
      public var prize51:String = "";
      
      public var prize51_2:String = "";
      
      public var unionTask:String = "";
      
      public var unionTaskGeted:String = "";
      
      public var unionFightPrize:String = "";

      public var unionBattleDifficulty:int = 0;

      public var unionBattleMask:int = 0;

      public var unionBattleCooldown:Number = 0;
      
      public var unionBuild:String = "";
      
      public var TechBuild:String = "";
      
      public var saveDataVersion:Number = 1.15;
      
      private var _initTimeZone:Number;
      
      public function GiftData()
      {
         super();
         this.init();
      }
      
      public function init() : *
      {
         this.oneYuanB = false;
         var i:int = 0;
         while(i < 100)
         {
            this.unlock_arr[i] = 0;
            i++;
         }
         this.levelGiftInit();
         this.onePayInit();
         this.haveConB = false;
         this.conClaimed = [false,false,false,false,false,false,false,false,false,false,false,false];
         this.pay29B = false;
         this.nationalDayGiftB = false;
         this.nationalDayPayB = false;
         this.killAirshipNum = 0;
         this.haveSuperNum = 0;
         var initDate:Date = new Date();
         this._initTimeZone = initDate.timezoneOffset;
      }
      
      private function isNowVersion(obj:Object) : Boolean
      {
         if(!obj.hasOwnProperty("saveDataVersion"))
         {
            return false;
         }
         if(VERSION > obj.saveDataVersion)
         {
            return false;
         }
         return true;
      }
      
      public function onePayInit() : *
      {
         var i:int = 0;
         while(i < 100)
         {
            this.onePayArr[i] = 0;
            i++;
         }
      }
      
      public function levelGiftInit() : *
      {
         var i:int = 0;
         while(i < 100)
         {
            this.levelunlock_arr[i] = 0;
            i++;
         }
      }
      
      public function inData_byObj(obj:Object) : *
      {
         var n:* = undefined;
         var bb0:Boolean = false;
         var m:* = undefined;
         var pro0:String = null;
         var i:* = undefined;
         var pro_arr:Array = ["oneYuanB"];
         for(n in pro_arr)
         {
            pro0 = pro_arr[n];
            this[pro0] = obj[pro0];
         }
         bb0 = this.isNowVersion(obj);
         this.saveDataVersion = VERSION;
         for(m in this.unlock_arr)
         {
            if(obj.unlock_arr[m] == 1)
            {
               if(m >= 11)
               {
                  if(bb0)
                  {
                     this.unlock_arr[m] = 1;
                  }
                  else
                  {
                     this.unlock_arr[m] = 0;
                  }
               }
               else
               {
                  this.unlock_arr[m] = 1;
               }
            }
            else
            {
               this.unlock_arr[m] = 0;
            }
         }
         if(!obj.hasOwnProperty("levelunlock_arr"))
         {
            this.levelGiftInit();
         }
         else
         {
            for(m in this.levelunlock_arr)
            {
               if(obj.levelunlock_arr[m] == 1)
               {
                  this.levelunlock_arr[m] = 1;
               }
               else
               {
                  this.levelunlock_arr[m] = 0;
               }
            }
         }
         if(!obj.hasOwnProperty("onePayArr"))
         {
            this.onePayInit();
         }
         else
         {
            for(i in this.onePayArr)
            {
               if(obj.onePayArr[i] == 1)
               {
                  this.onePayArr[i] = 1;
               }
               else
               {
                  this.onePayArr[i] = 0;
               }
            }
         }
         if(!obj.hasOwnProperty("haveConB"))
         {
            this.haveConB = false;
         }
         else
         {
            this.haveConB = obj.haveConB;
         }
         if(obj.hasOwnProperty("conClaimed") && obj.conClaimed is Array)
         {
            this.conClaimed = obj.conClaimed.concat();
         }
         else
         {
            this.conClaimed = [false,false,false,false,false,false,false,false,false,false,false,false];
         }
         while(this.conClaimed.length < 12)
         {
            this.conClaimed.push(false);
         }
         if(!obj.hasOwnProperty("pay29B"))
         {
            this.pay29B = false;
         }
         else
         {
            this.pay29B = obj.pay29B;
         }
         if(!obj.hasOwnProperty("nationalDayGiftB"))
         {
            this.nationalDayGiftB = false;
            this.nationalDayPayB = false;
            this.killAirshipNum = 0;
         }
         else
         {
            this.nationalDayGiftB = obj.nationalDayGiftB;
            this.nationalDayPayB = obj.nationalDayPayB;
            this.killAirshipNum = obj.killAirshipNum;
         }
         Game.testText.addTestText("killAirshipNum:" + this.killAirshipNum);
         Game.testText.addTestText("temp_killAirshipNum:" + this.killAirshipNum);
         if(this.temp_killAirshipNum > 0)
         {
            this.killAirshipNum += this.temp_killAirshipNum;
            this.temp_killAirshipNum = 0;
         }
         Game.testText.addTestText("killAirshipNum:" + this.killAirshipNum);
         if(!obj.hasOwnProperty("haveSuperNum"))
         {
            this.haveSuperNum = 0;
         }
         else
         {
            this.haveSuperNum = obj.haveSuperNum;
         }
         if(!obj.hasOwnProperty("buchangB"))
         {
            this.buchangB = false;
         }
         else
         {
            this.buchangB = obj.buchangB;
         }
         this.turntableflag = this.readStringField(obj,"turntableflag");
         this.snowyuanshiflag = this.readStringField(obj,"snowyuanshiflag");
         this.unioncontriG = this.readStringField(obj,"unioncontriG");
         this.unioncontriM = this.readStringField(obj,"unioncontriM");
         this.unionBuild = this.readStringField(obj,"unionBuild");
         this.TechBuild = this.readStringField(obj,"TechBuild");
         this.unioncontriGift = this.readStringField(obj,"unioncontriGift");
         this.unionShoped = this.readStringField(obj,"unionShoped");
         this.unionCityFighted = this.readStringField(obj,"unionCityFighted");
          if(obj.hasOwnProperty("unionBattleDifficulty"))
          {
             this.unionBattleDifficulty = Math.max(0,Math.min(3,int(obj.unionBattleDifficulty)));
          }
          else
          {
             this.unionBattleDifficulty = 0;
          }
          if(obj.hasOwnProperty("unionBattleMask"))
          {
             this.unionBattleMask = Math.max(0,Math.min(31,int(obj.unionBattleMask)));
          }
          else
          {
             this.unionBattleMask = 0;
          }
          if(obj.hasOwnProperty("unionBattleCooldown"))
          {
             this.unionBattleCooldown = Number(obj.unionBattleCooldown);
             if(isNaN(this.unionBattleCooldown))
             {
                this.unionBattleCooldown = 0;
             }
          }
          else
          {
             this.unionBattleCooldown = 0;
          }
         this.starShoped = this.readStringField(obj,"starShoped");
         this.starMBCompensated = this.readStringField(obj,"starMBCompensated");
         this.growShoped = this.readStringField(obj,"growShoped");
         this.prize51 = this.readStringField(obj,"prize51");
         this.prize51_2 = this.readStringField(obj,"prize51_2");
         this.unionTask = this.readStringField(obj,"unionTask");
         this.unionTaskGeted = this.readStringField(obj,"unionTaskGeted");
         this.unionFightPrize = this.readStringField(obj,"unionFightPrize");
      }
      
      public function newDayCtrl() : *
      {
         this.oneYuanB = false;
      }
      
      public function getUnlock(index0:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.unlock_arr[index0];
      }
      
      public function setUnlock(index0:int) : *
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.unlock_arr[index0] = 1;
      }
      
      public function getLevelUnlock(index0:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.levelunlock_arr[index0];
      }
      
      private function readStringField(obj:Object, key:String) : String
      {
         if(obj == null || !obj.hasOwnProperty(key) || obj[key] == null)
         {
            return "";
         }
         return String(obj[key]);
      }

      private function getNowTimestamp() : Number
      {
         return Game.timeDate.getSaveDate.getDateClass().getTime() + getTimer();
      }

      private function extractTimestamp(raw:String) : Number
      {
         if(raw == null || raw == "")
         {
            return NaN;
         }
         var idx:int = raw.indexOf("_");
         if(idx <= 0)
         {
            return NaN;
         }
         var prefix:String = raw.substring(0,idx);
         if(prefix == "")
         {
            return NaN;
         }
         var num:Number = Number(prefix);
         if(!isFinite(num) || num <= 0)
         {
            return NaN;
         }
         return num;
      }

      private function extractIntPayload(raw:String) : int
      {
         if(raw == null || raw == "")
         {
            return 0;
         }
         var idx:int = raw.indexOf("_");
         if(idx < 0 || idx >= raw.length - 1)
         {
            return 0;
         }
         var payload:String = raw.substring(idx + 1);
         if(payload == "")
         {
            return 0;
         }
         var num:Number = Number(payload);
         if(!isFinite(num) || num < 0)
         {
            return 0;
         }
         return int(num);
      }

      private function isSameValidDay(raw:String, lastDataNum:Number, lastDate:Date, nowData:Date) : Boolean
      {
         if(raw == null || raw.indexOf("_") <= 0 || !isFinite(lastDataNum) || lastDataNum <= 0)
         {
            return false;
         }
         return nowData.fullYear == lastDate.fullYear && nowData.month == lastDate.month && nowData.date == lastDate.date;
      }

      private function splitPipePayload(raw:String) : Array
      {
         if(raw == null || raw == "")
         {
            return [];
         }
         var idx:int = raw.indexOf("_");
         if(idx < 0 || idx >= raw.length - 1)
         {
            return [];
         }
         var payload:String = raw.substring(idx + 1);
         if(payload == "")
         {
            return [];
         }
         return payload.split("|");
      }

      private function splitRawPipe(raw:String) : Array
      {
         if(raw == null || raw == "")
         {
            return [];
         }
         return raw.split("|");
      }

      private function parseStrictInt(raw:String) : Number
      {
         if(raw == null || raw == "")
         {
            return NaN;
         }
         var num:Number = Number(raw);
         if(!isFinite(num) || num != int(num))
         {
            return NaN;
         }
         return num;
      }

      private function incrementDailyCounter(raw:String) : String
      {
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         var lastDataNum:Number = this.extractTimestamp(raw);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return raw != null ? raw : "";
         }
         var lastDate:Date = new Date(lastDataNum);
         var lastCount:int = 0;
         if(this.isSameValidDay(raw,lastDataNum,lastDate,nowData))
         {
            lastCount = this.extractIntPayload(raw);
         }
         return nowDataNum + "_" + (lastCount + 1);
      }

      private function addPairCountEntry(raw:String, id:int, isDaily:Boolean) : String
      {
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         var lastDataNum:Number = this.extractTimestamp(raw);
         if(isDaily && this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return raw != null ? raw : "";
         }
         var lastDate:Date = new Date(lastDataNum);
         var idArr:Array = [];
         if(!isDaily || this.isSameValidDay(raw,lastDataNum,lastDate,nowData))
         {
            idArr = this.splitPipePayload(raw);
         }
         var order:Array = [];
         var map:Object = {};
         var i:int = 0;
         while(i < idArr.length)
         {
            var seg:String = String(idArr[i]);
            if(seg != "")
            {
               var parts:Array = seg.split(":");
               if(parts.length >= 2)
               {
                  var idNum:Number = this.parseStrictInt(parts[0]);
                  var cntNum:Number = this.parseStrictInt(parts[1]);
                  if(isFinite(idNum) && isFinite(cntNum) && cntNum >= 0)
                  {
                     var key:String = String(int(idNum));
                     if(!map.hasOwnProperty(key))
                     {
                        order.push(key);
                        map[key] = int(cntNum);
                     }
                     else if(int(cntNum) > int(map[key]))
                     {
                        map[key] = int(cntNum);
                     }
                  }
               }
            }
            i++;
         }
         var targetKey:String = String(id);
         if(map.hasOwnProperty(targetKey))
         {
            map[targetKey] = int(map[targetKey]) + 1;
         }
         else
         {
            order.push(targetKey);
            map[targetKey] = 1;
         }
         var cleanArr:Array = [];
         i = 0;
         while(i < order.length)
         {
            var k:String = String(order[i]);
            cleanArr.push(k + ":" + int(map[k]));
            i++;
         }
         return nowDataNum + "_" + cleanArr.join("|");
      }

      private function findPairCountInArr(idArr:Array, id:int) : int
      {
         var best:int = 0;
         var i:int = 0;
         while(i < idArr.length)
         {
            var seg:String = String(idArr[i]);
            if(seg != "")
            {
               var parts:Array = seg.split(":");
               if(parts.length >= 2)
               {
                  var idNum:Number = this.parseStrictInt(parts[0]);
                  var cntNum:Number = this.parseStrictInt(parts[1]);
                  if(isFinite(idNum) && isFinite(cntNum) && cntNum >= 0 && int(idNum) == id)
                  {
                     if(int(cntNum) > best)
                     {
                        best = int(cntNum);
                     }
                  }
               }
            }
            i++;
         }
         return best;
      }

      private function addBuildCountEntry(raw:String, id:int, isnormal:Boolean) : String
      {
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         var lastDataNum:Number = this.extractTimestamp(raw);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return raw != null ? raw : "";
         }
         var lastDate:Date = new Date(lastDataNum);
         var idArr:Array = [];
         if(this.isSameValidDay(raw,lastDataNum,lastDate,nowData))
         {
            idArr = this.splitPipePayload(raw);
         }
         var order:Array = [];
         var mapN:Object = {};
         var mapE:Object = {};
         var i:int = 0;
         while(i < idArr.length)
         {
            var seg:String = String(idArr[i]);
            if(seg != "")
            {
               var parts:Array = seg.split(":");
               if(parts.length >= 3)
               {
                  var idNum:Number = this.parseStrictInt(parts[0]);
                  var nNum:Number = this.parseStrictInt(parts[1]);
                  var eNum:Number = this.parseStrictInt(parts[2]);
                  if(isFinite(idNum) && isFinite(nNum) && isFinite(eNum) && nNum >= 0 && eNum >= 0)
                  {
                     var key:String = String(int(idNum));
                     if(!mapN.hasOwnProperty(key))
                     {
                        order.push(key);
                        mapN[key] = int(nNum);
                        mapE[key] = int(eNum);
                     }
                     else
                     {
                        if(int(nNum) > int(mapN[key]))
                        {
                           mapN[key] = int(nNum);
                        }
                        if(int(eNum) > int(mapE[key]))
                        {
                           mapE[key] = int(eNum);
                        }
                     }
                  }
               }
            }
            i++;
         }
         var targetKey:String = String(id);
         if(!mapN.hasOwnProperty(targetKey))
         {
            order.push(targetKey);
            mapN[targetKey] = 0;
            mapE[targetKey] = 0;
         }
         if(isnormal)
         {
            mapN[targetKey] = int(mapN[targetKey]) + 1;
         }
         else
         {
            mapE[targetKey] = int(mapE[targetKey]) + 1;
         }
         var cleanArr:Array = [];
         i = 0;
         while(i < order.length)
         {
            var k:String = String(order[i]);
            cleanArr.push(k + ":" + int(mapN[k]) + ":" + int(mapE[k]));
            i++;
         }
         return nowDataNum + "_" + cleanArr.join("|");
      }

      private function findBuildCountInArr(idArr:Array, id:int, isnormal:Boolean) : int
      {
         var best:int = 0;
         var i:int = 0;
         while(i < idArr.length)
         {
            var seg:String = String(idArr[i]);
            if(seg != "")
            {
               var parts:Array = seg.split(":");
               if(parts.length >= 3)
               {
                  var idNum:Number = this.parseStrictInt(parts[0]);
                  var nNum:Number = this.parseStrictInt(parts[1]);
                  var eNum:Number = this.parseStrictInt(parts[2]);
                  if(isFinite(idNum) && isFinite(nNum) && isFinite(eNum) && nNum >= 0 && eNum >= 0 && int(idNum) == id)
                  {
                     var val:int = isnormal ? int(nNum) : int(eNum);
                     if(val > best)
                     {
                        best = val;
                     }
                  }
               }
            }
            i++;
         }
         return best;
      }

      private function normalizeUnionTask(nowData:Date, forceNowTs:Boolean = false) : Array
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionTask);
         var lastDate:Date = new Date(lastDataNum);
         var found:Array = [];
         var goals:Array = [];
         var states:Array = [];
         var validCount:int = 0;
         var sameDay:Boolean = this.isSameValidDay(this.unionTask,lastDataNum,lastDate,nowData);
         var i:int = 0;
         if(sameDay)
         {
            var rawArr:Array = this.splitPipePayload(this.unionTask);
            i = 0;
            while(i < rawArr.length)
            {
               var seg:String = String(rawArr[i]);
               if(seg != "")
               {
                  var parts:Array = seg.split(":");
                  if(parts.length == 3)
                  {
                     var tidNum:Number = this.parseStrictInt(parts[0]);
                     var goalNum:Number = this.parseStrictInt(parts[1]);
                     var stNum:Number = this.parseStrictInt(parts[2]);
                     if(isFinite(tidNum) && isFinite(goalNum) && isFinite(stNum) && tidNum >= 1 && tidNum <= 10 && goalNum >= 0 && (stNum == 0 || stNum == 1 || stNum == 2))
                     {
                        var tid:int = int(tidNum);
                        var gVal:int = int(goalNum);
                        var sVal:int = int(stNum);
                        if(!found[tid])
                        {
                           found[tid] = true;
                           goals[tid] = gVal;
                           states[tid] = sVal;
                           validCount++;
                        }
                        else
                        {
                           if(sVal > int(states[tid]))
                           {
                              states[tid] = sVal;
                           }
                           if(gVal > int(goals[tid]))
                           {
                              goals[tid] = gVal;
                           }
                        }
                     }
                  }
               }
               i++;
            }
         }
         var entries:Array = [];
         var k:int = 1;
         while(k <= 10)
         {
            if(sameDay && validCount > 0 && found[k])
            {
               entries.push(k + ":" + int(goals[k]) + ":" + int(states[k]));
            }
            else
            {
               entries.push(k + ":0:0");
            }
            k++;
         }
         var useTs:Number = (!sameDay || validCount == 0 || forceNowTs) ? nowData.getTime() : lastDataNum;
         var canonical:String = useTs + "_" + entries.join("|");
         if(this.unionTask != canonical)
         {
            this.unionTask = canonical;
         }
         return entries;
      }

      public function AddTurntable() : void
      {
         this.turntableflag = this.incrementDailyCounter(this.turntableflag);
      }
      
      public function GetTurntableCount() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.turntableflag);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.turntableflag,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.turntableflag);
         }
         this.turntableflag = nowData.getTime() + "_0";
         return 0;
      }
      
      public function AddSnowYuanshi() : void
      {
         this.snowyuanshiflag = this.incrementDailyCounter(this.snowyuanshiflag);
      }
      
      public function GetSnowYuanshiCount() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.snowyuanshiflag);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.snowyuanshiflag,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.snowyuanshiflag);
         }
         this.snowyuanshiflag = nowData.getTime() + "_0";
         return 0;
      }
      
      public function AddUnionContriG() : void
      {
         this.unioncontriG = this.incrementDailyCounter(this.unioncontriG);
      }
      
      public function GetUnionContriG() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unioncontriG);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unioncontriG,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.unioncontriG);
         }
         this.unioncontriG = nowData.getTime() + "_0";
         return 0;
      }
      
      public function AddUnionContriM() : void
      {
         this.unioncontriM = this.incrementDailyCounter(this.unioncontriM);
      }
      
      public function GetUnionContriM() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unioncontriM);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unioncontriM,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.unioncontriM);
         }
         this.unioncontriM = nowData.getTime() + "_0";
         return 0;
      }
      
      public function AddUnionCityFightId(id:int) : void
      {
         this.unionCityFighted = this.addPairCountEntry(this.unionCityFighted,id,true);
      }
      
      public function GetUnionCityFightID(id:int) : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionCityFighted);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unionCityFighted,lastDataNum,lastDate,nowData))
         {
            return this.findPairCountInArr(this.splitPipePayload(this.unionCityFighted),id);
         }
         this.unionCityFighted = nowData.getTime() + "_" + id + ":0";
         return 0;
      }
      
      public function AddUnionContriGift() : void
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.unioncontriGift = this.incrementDailyCounter(this.unioncontriGift);
      }
      
      public function GetUnionContriGift() : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         var lastDataNum:Number = this.extractTimestamp(this.unioncontriGift);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unioncontriGift,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.unioncontriGift);
         }
         this.unioncontriGift = nowData.getTime() + "_0";
         return 0;
      }
      
      public function AddStarShopedByID(id:int) : void
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.starShoped = this.addPairCountEntry(this.starShoped,id,false);
      }
      
      public function GetStarAdd() : AdditionalData
      {
         var ids:String = null;
         var idd:int = 0;
         var sd:StarGiftData = null;
         var j:int = 0;
         var adddstr:String = null;
         var adddname:String = null;
         var adddnum:Number = Number(NaN);
         var add:AdditionalData = new AdditionalData();
         var idArr:Array = this.splitPipePayload(this.starShoped);
         var i:int = 0;
         while(i < idArr.length)
         {
            ids = String(idArr[i]);
            if(ids != "")
            {
               var parts:Array = ids.split(":");
               var idNum:Number = parts.length >= 1 ? this.parseStrictInt(parts[0]) : NaN;
               if(isFinite(idNum))
               {
                  idd = int(idNum);
                  sd = Game.startGiftDefineGroup != null ? Game.startGiftDefineGroup.GetOneGift(idd) : null;
                  if(sd != null && sd.AddArr != null)
                  {
                     j = 0;
                     while(j < sd.AddArr.length)
                     {
                        adddstr = String(sd.AddArr[j]);
                        var addParts:Array = adddstr.split(",");
                        if(addParts.length >= 2)
                        {
                           adddname = addParts[0];
                           adddnum = Number(addParts[1]);
                           if(isFinite(adddnum))
                           {
                              add[adddname] += adddnum;
                           }
                        }
                        j++;
                     }
                  }
               }
            }
            i++;
         }
         return add;
      }
      
      public function GetStarShopedByID(id:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.findPairCountInArr(this.splitPipePayload(this.starShoped),id);
      }

      public function AddStarMBCompensatedByID(id:int) : void
      {
         var idArr:Array = this.splitPipePayload(this.starMBCompensated);
         if(this.findPairCountInArr(idArr,id) > 0)
         {
            return;
         }
         this.starMBCompensated = this.addPairCountEntry(this.starMBCompensated,id,false);
      }

      public function GetStarMBCompensatedByID(id:int) : int
      {
         return this.findPairCountInArr(this.splitPipePayload(this.starMBCompensated),id);
      }
      
      public function AddGrowShopedByID(id:int) : void
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.growShoped = this.addPairCountEntry(this.growShoped,id,false);
      }
      
      public function GetGrowAdd() : AdditionalData
      {
         var ids:String = null;
         var idd:int = 0;
         var sd:StarGiftData = null;
         var j:int = 0;
         var adddstr:String = null;
         var adddname:String = null;
         var adddnum:Number = Number(NaN);
         var add:AdditionalData = new AdditionalData();
         var idArr:Array = this.splitPipePayload(this.growShoped);
         var i:int = 0;
         while(i < idArr.length)
         {
            ids = String(idArr[i]);
            if(ids != "")
            {
               var parts:Array = ids.split(":");
               var idNum:Number = parts.length >= 1 ? this.parseStrictInt(parts[0]) : NaN;
               if(isFinite(idNum))
               {
                  idd = int(idNum);
                  sd = Game.growGiftDefineGroup != null ? Game.growGiftDefineGroup.GetOneGift(idd) : null;
                  if(sd != null && sd.AddArr != null)
                  {
                     j = 0;
                     while(j < sd.AddArr.length)
                     {
                        adddstr = String(sd.AddArr[j]);
                        var addParts:Array = adddstr.split(",");
                        if(addParts.length >= 2)
                        {
                           adddname = addParts[0];
                           adddnum = Number(addParts[1]);
                           if(isFinite(adddnum))
                           {
                              add[adddname] += adddnum;
                           }
                        }
                        j++;
                     }
                  }
               }
            }
            i++;
         }
         return add;
      }
      
      public function GetGrowShopedByID(id:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.findPairCountInArr(this.splitPipePayload(this.growShoped),id);
      }
      
      public function AddUnionShopedByID(id:int) : void
      {
         this.unionShoped = this.addPairCountEntry(this.unionShoped,id,true);
      }
      
      public function GetUnionShopedByID(id:int) : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionShoped);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unionShoped,lastDataNum,lastDate,nowData))
         {
            return this.findPairCountInArr(this.splitPipePayload(this.unionShoped),id);
         }
         this.unionShoped = nowData.getTime() + "_" + id + ":0";
         return 0;
      }
      
      public function AddPrize51ByID(id:int) : void
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.prize51 = this.addPairCountEntry(this.prize51,id,true);
      }
      
      public function GetPrize51ByID(id:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         var lastDataNum:Number = this.extractTimestamp(this.prize51);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.prize51,lastDataNum,lastDate,nowData))
         {
            return this.findPairCountInArr(this.splitPipePayload(this.prize51),id);
         }
         this.prize51 = nowData.getTime() + "_" + id + ":0";
         return 0;
      }
      
      public function AddPrize51_2ByID(id:int) : void
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         var idArr:Array = this.splitRawPipe(this.prize51_2);
         var order:Array = [];
         var map:Object = {};
         var i:int = 0;
         while(i < idArr.length)
         {
            var seg:String = String(idArr[i]);
            if(seg != "")
            {
               var parts:Array = seg.split(":");
               if(parts.length >= 2)
               {
                  var idNum:Number = this.parseStrictInt(parts[0]);
                  var cntNum:Number = this.parseStrictInt(parts[1]);
                  if(isFinite(idNum) && isFinite(cntNum) && cntNum >= 0)
                  {
                     var key:String = String(int(idNum));
                     if(!map.hasOwnProperty(key))
                     {
                        order.push(key);
                        map[key] = int(cntNum);
                     }
                     else if(int(cntNum) > int(map[key]))
                     {
                        map[key] = int(cntNum);
                     }
                  }
               }
            }
            i++;
         }
         var targetKey:String = String(id);
         if(map.hasOwnProperty(targetKey))
         {
            map[targetKey] = int(map[targetKey]) + 1;
         }
         else
         {
            order.push(targetKey);
            map[targetKey] = 1;
         }
         var cleanArr:Array = [];
         i = 0;
         while(i < order.length)
         {
            var k:String = String(order[i]);
            cleanArr.push(k + ":" + int(map[k]));
            i++;
         }
         this.prize51_2 = cleanArr.join("|");
      }
      
      public function GetPrize51_2ByID(id:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.findPairCountInArr(this.splitRawPipe(this.prize51_2),id);
      }
      
      public function AddUnionBuildByID(id:int, isnormal:Boolean) : void
      {
         this.unionBuild = this.addBuildCountEntry(this.unionBuild,id,isnormal);
      }
      
      public function GetUnionBuildByID(id:int, isnormal:Boolean) : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionBuild);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unionBuild,lastDataNum,lastDate,nowData))
         {
            return this.findBuildCountInArr(this.splitPipePayload(this.unionBuild),id,isnormal);
         }
         this.unionBuild = nowData.getTime() + "_" + id + ":0:0";
         return 0;
      }
      
      public function AddTechBuildByID(id:int, isnormal:Boolean) : void
      {
         this.TechBuild = this.addBuildCountEntry(this.TechBuild,id,isnormal);
      }
      
      public function GetTechBuildByID(id:int, isnormal:Boolean) : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.TechBuild);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.TechBuild,lastDataNum,lastDate,nowData))
         {
            return this.findBuildCountInArr(this.splitPipePayload(this.TechBuild),id,isnormal);
         }
         this.TechBuild = nowData.getTime() + "_" + id + ":0:0";
         return 0;
      }
      
      public function SetUnionTaskState(id:int, state:int) : void
      {
         if(id < 1 || id > 10 || (state != 0 && state != 1 && state != 2))
         {
            return;
         }
         var lastDataNum:Number = this.extractTimestamp(this.unionTask);
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return;
         }
         var nowData:Date = new Date(nowDataNum);
         var entries:Array = this.normalizeUnionTask(nowData,true);
         var parts:Array = String(entries[id - 1]).split(":");
         var curGoal:int = int(parts[1]);
         var curState:int = int(parts[2]);
         if(curState == 2 && state < 2)
         {
            return;
         }
         entries[id - 1] = id + ":" + curGoal + ":" + state;
         this.unionTask = nowData.getTime() + "_" + entries.join("|");
      }
      
      public function AddUnionTaskGoal(id:int, num:int = 1) : void
      {
         if(id < 1 || id > 10 || num <= 0)
         {
            return;
         }
         var lastDataNum:Number = this.extractTimestamp(this.unionTask);
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return;
         }
         var nowData:Date = new Date(nowDataNum);
         var entries:Array = this.normalizeUnionTask(nowData,true);
         var parts:Array = String(entries[id - 1]).split(":");
         var curGoal:int = int(parts[1]) + num;
         var curState:int = int(parts[2]);
         entries[id - 1] = id + ":" + curGoal + ":" + curState;
         this.unionTask = nowData.getTime() + "_" + entries.join("|");
      }
      
      public function GetUnionTaskByID(id:int) : String
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionTask);
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return "";
         }
         var nowData:Date = new Date(nowDataNum);
         var entries:Array = this.normalizeUnionTask(nowData,false);
         if(id >= 1 && id <= 10)
         {
            return String(entries[id - 1]);
         }
         return "";
      }
      
      public function getNowUnionTaskID() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionTask);
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(lastDataNum,nowDataNum))
         {
            return -2;
         }
         var nowData:Date = new Date(nowDataNum);
         var entries:Array = this.normalizeUnionTask(nowData,false);
         if(entries == null || entries.length != 10)
         {
            return -2;
         }
         var i:int = 0;
         while(i < 10)
         {
            var parts:Array = String(entries[i]).split(":");
            if(parts.length != 3)
            {
               return -2;
            }
            var st:int = int(parts[2]);
            if(st == 0 || st == 1)
            {
               return int(parts[0]);
            }
            if(st != 2)
            {
               return -2;
            }
            i++;
         }
         return -1;
      }
      
      public function isUnionTaskTimeAnomaly() : Boolean
      {
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(this.extractTimestamp(this.unionTask),nowDataNum) || this.checkIsCheat(this.extractTimestamp(this.unionTaskGeted),nowDataNum))
         {
            return true;
         }
         return false;
      }
      
      public function isAllUnionTasksCompleted() : Boolean
      {
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.checkIsCheat(this.extractTimestamp(this.unionTask),nowDataNum))
         {
            return false;
         }
         var entries:Array = this.normalizeUnionTask(new Date(nowDataNum),false);
         if(entries == null || entries.length != 10)
         {
            return false;
         }
         var i:int = 0;
         while(i < 10)
         {
            var parts:Array = String(entries[i]).split(":");
            if(parts.length != 3 || int(parts[0]) != i + 1 || int(parts[2]) != 2)
            {
               return false;
            }
            i++;
         }
         return true;
      }
      
      public function canClaimUnionTaskOverPrize() : Boolean
      {
         if(!this.isUnionTaskTimeAnomaly() && this.isAllUnionTasksCompleted() && this.GetUnionTaskGeted() < 1)
         {
            return true;
         }
         return false;
      }
      
      public function tryClaimUnionTask(expectedTaskId:int, requiredGoal:int) : Boolean
      {
         if(expectedTaskId < 1 || expectedTaskId > 10 || requiredGoal < 0)
         {
            return false;
         }
         var nowDataNum:Number = this.getNowTimestamp();
         if(this.isUnionTaskTimeAnomaly() || this.checkIsCheat(this.extractTimestamp(this.unionTask),nowDataNum))
         {
            return false;
         }
         var nowData:Date = new Date(nowDataNum);
         var entries:Array = this.normalizeUnionTask(nowData,false);
         if(entries == null || entries.length != 10)
         {
            return false;
         }
         var activeId:int = 0;
         var i:int = 0;
         while(i < 10)
         {
            var curParts:Array = String(entries[i]).split(":");
            if(curParts.length >= 3 && (int(curParts[2]) == 0 || int(curParts[2]) == 1))
            {
               activeId = int(curParts[0]);
               break;
            }
            i++;
         }
         if(activeId != expectedTaskId)
         {
            return false;
         }
         var parts:Array = String(entries[expectedTaskId - 1]).split(":");
         if(parts.length < 3)
         {
            return false;
         }
         var curGoal:int = int(parts[1]);
         var curState:int = int(parts[2]);
         if(curState == 2 || curGoal < requiredGoal)
         {
            return false;
         }
         entries[expectedTaskId - 1] = expectedTaskId + ":" + curGoal + ":2";
         this.unionTask = nowDataNum + "_" + entries.join("|");
         var afterStr:String = this.GetUnionTaskByID(expectedTaskId);
         var afterParts:Array = afterStr != null ? afterStr.split(":") : [];
         if(afterParts.length >= 3 && int(afterParts[2]) == 2)
         {
            return true;
         }
         return false;
      }
      
      public function tryClaimUnionTaskOverPrize() : Boolean
      {
         if(!this.canClaimUnionTaskOverPrize())
         {
            return false;
         }
         this.unionTaskGeted = this.incrementDailyCounter(this.unionTaskGeted);
         if(!this.isUnionTaskTimeAnomaly() && this.GetUnionTaskGeted() >= 1)
         {
            return true;
         }
         return false;
      }
      
      public function AddUnionFightPrize(str:String) : void
      {
         if(this.unionFightPrize == null)
         {
            this.unionFightPrize = "";
         }
         if(str == null || str == "")
         {
            return;
         }
         this.unionFightPrize += str + "|";
      }

      public function getUnionBattleDifficulty() : int
      {
         return Math.max(0,Math.min(3,this.unionBattleDifficulty));
      }

      public function getUnionBattleCooldownLeft() : int
      {
         var left0:Number = this.unionBattleCooldown - new Date().time;
         if(left0 <= 0)
         {
            this.unionBattleCooldown = 0;
            return 0;
         }
         return Math.ceil(left0 / 1000);
      }

      public function getUnionBattleCityCompleted(cityId0:int) : Boolean
      {
         if(cityId0 < 1 || cityId0 > 5)
         {
            return false;
         }
         return (this.unionBattleMask & 1 << (cityId0 - 1)) != 0;
      }

      public function getUnionBattleRemainingCount() : int
      {
         var completed0:int = 0;
         for(var cityId0:int = 1; cityId0 <= 5; cityId0++)
         {
            if(this.getUnionBattleCityCompleted(cityId0))
            {
               completed0++;
            }
         }
         return 5 - completed0;
      }

      public function completeUnionBattleCity(cityId0:int) : int
      {
         if(this.getUnionBattleCooldownLeft() > 0 || this.getUnionBattleCityCompleted(cityId0))
         {
            return 0;
         }
         this.unionBattleMask |= 1 << (cityId0 - 1);
         if(this.unionBattleMask == 31)
         {
            this.unionBattleMask = 0;
            if(this.unionBattleDifficulty < 3)
            {
               this.unionBattleDifficulty++;
               return 2;
            }
            this.unionBattleDifficulty = 0;
            this.unionBattleCooldown = new Date().time + 600000;
            return 3;
         }
         return 1;
      }
      
      public function GetUnionFightGeted(str:String) : Boolean
      {
         if(this.unionFightPrize == null || str == null || str == "")
         {
            return false;
         }
         if(this.unionFightPrize.indexOf(str) >= 0)
         {
            return true;
         }
         return false;
      }
      
      public function AddUnionTaskGeted() : void
      {
         if(this.checkIsCheat(this.extractTimestamp(this.unionTask),this.getNowTimestamp()))
         {
            return;
         }
         this.unionTaskGeted = this.incrementDailyCounter(this.unionTaskGeted);
      }
      
      public function GetUnionTaskGeted() : int
      {
         var lastDataNum:Number = this.extractTimestamp(this.unionTaskGeted);
         var lastDate:Date = new Date(lastDataNum);
         var nowDataNum:Number = this.getNowTimestamp();
         var nowData:Date = new Date(nowDataNum);
         if(this.checkIsCheat(lastDataNum,nowDataNum) || this.checkIsCheat(this.extractTimestamp(this.unionTask),nowDataNum))
         {
            return 999;
         }
         if(this.isSameValidDay(this.unionTaskGeted,lastDataNum,lastDate,nowData))
         {
            return this.extractIntPayload(this.unionTaskGeted);
         }
         this.unionTaskGeted = nowData.getTime() + "_0";
         return 0;
      }
      
      public function setLevelUnlock(index0:int) : *
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.levelunlock_arr[index0] = 1;
      }
      
      public function getOneUnlock(index0:int) : int
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return 0;
         }
         return this.onePayArr[index0];
      }
      
      public function setOneUnlock(index0:int) : *
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         this.onePayArr[index0] = 1;
      }
      
      public function getGiftOneUnlock(index0:int) : *
      {
         if(Game.gameData != null && Game.gameData.modInfiniteGift)
         {
            return;
         }
         var num0:int = int(this.onePayArr[index0]);
         if(--num0 < 0)
         {
            num0 = 0;
         }
         this.onePayArr[index0] = num0;
      }
      
      public function inData_onePay(num0:int) : String
      {
         var n:* = undefined;
         var arr0:Array = Game.gameDefine.gift.onePay_arr;
         var index0:int = -1;
         var money0:int = 0;
         for(n in arr0)
         {
            if(num0 < arr0[n])
            {
               index0 = n - 1;
               break;
            }
            index0 = n;
         }
         if(index0 >= 0)
         {
            money0 = int(arr0[index0]);
            ++this.onePayArr[index0];
            this.nowGetIndex = index0;
            return "您获得了1个" + money0 + "M币的一次性离线福利礼包。\n请到“离线福利活动”中领取。";
         }
         this.nowGetIndex = -1;
         return "";
      }
      
      public function checkIsCheat(n1:Number, n2:Number) : Boolean
      {
         if(n2 < n1)
         {
            return true;
         }
         var ndate:Date = new Date();
         if(this._initTimeZone == ndate.timezoneOffset)
         {
            return false;
         }
         return true;
      }
      
      public function get killAirshipNum() : int
      {
         return int(TextWay.getText(this._killAirshipNum));
      }
      
      public function set killAirshipNum(v0:int) : *
      {
         this._killAirshipNum = TextWay.toCode(String(v0));
      }
      
      public function get temp_killAirshipNum() : int
      {
         return int(TextWay.getText(this._temp_killAirshipNum));
      }
      
      public function set temp_killAirshipNum(v0:int) : *
      {
         this._temp_killAirshipNum = TextWay.toCode(String(v0));
      }
   }
}

