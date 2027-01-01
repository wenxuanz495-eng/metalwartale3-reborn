package other
{
   import data.INIT;
   
   public class FunGroup
   {
      
      private var _list:Array = new Array();
      
      private var funArr:Array = new Array();
      
      private var t0:int = 0;
      
      public var enabled:Boolean = true;
      
      public function FunGroup()
      {
         super();
      }
      
      public function addFun(fun:Function) : *
      {
         if(fun == null)
         {
            return;
         }
         this._list.push(fun);
      }
      
      public function removeFun(fun:Function) : *
      {
         var fn:int = this._list.indexOf(fun);
         if(fn >= 0)
         {
            this._list.splice(fn,1);
         }
      }
      
      public function addOnceFun(fun:Function, time0:Number) : *
      {
         if(fun == null)
         {
            return;
         }
         this.funArr.push(new OnceFun(fun,int(time0 * INIT.FPS)));
      }
      
      public function removeOnceFun(fun:Function) : *
      {
         var n:* = undefined;
         var fn:int = -1;
         for(n in this.funArr)
         {
            if(this.funArr[n].fun == fun)
            {
               fn = n;
               break;
            }
         }
         if(fn >= 0)
         {
            this.funArr.splice(fn,1);
            trace("删除事件成功");
         }
         else
         {
            trace("没找到事件：" + fn);
         }
      }
      
      public function ClearAllFun() : *
      {
         this.t0 = 0;
         this._list.splice(0);
         this.funArr.splice(0);
      }
      
      protected function FTimer() : *
      {
         var i:int = 0;
         var snap:Array = null;
         var fn:Function = null;
         var f0:OnceFun = null;
         if(this.enabled)
         {
            snap = this._list.concat();
            for(i = 0; i < snap.length; i++)
            {
               if(!this.enabled)
               {
                  return;
               }
               fn = snap[i] as Function;
               if(fn == null || this._list.indexOf(fn) < 0)
               {
                  continue;
               }
               try
               {
                  fn();
               }
               catch(err:Error)
               {
                  trace("[MWT_CAUGHT_ERROR][FunGroup] 回调异常: " + err);
               }
            }
            if(!this.enabled)
            {
               return;
            }
            if(this.funArr.length > 0)
            {
               f0 = this.funArr[0];
               if(f0 == null)
               {
                  this.funArr.shift();
                  this.t0 = 0;
               }
               else if(this.t0 >= f0.t0)
               {
                  f0 = this.funArr.shift();
                  this.t0 = 0;
                  if(f0 != null && f0.fun != null)
                  {
                     try
                     {
                        f0.fun();
                     }
                     catch(err:Error)
                     {
                        trace("[MWT_CAUGHT_ERROR][FunGroup] 回调异常: " + err);
                     }
                  }
               }
               else
               {
                  ++this.t0;
               }
            }
         }
      }
      
      public function FTimer2() : *
      {
         this.FTimer();
      }
   }
}

