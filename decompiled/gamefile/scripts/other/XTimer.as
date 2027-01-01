package other
{
   public class XTimer
   {
      
      internal var _list:Array = new Array();
      
      public var stopB:Boolean = false;
      
      public var multiple:int = 1;
      
      public var n0:int = 1;
      
      public function XTimer(_multiple:int = 1)
      {
         super();
         this.multiple = _multiple;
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
      
      public function clear() : *
      {
         this._list.length = 0;
      }
      
      public function FTimer() : *
      {
         var i:int = 0;
         var snap:Array = null;
         var fn:Function = null;
         if(!this.stopB)
         {
            if(this.n0 >= this.multiple)
            {
               snap = this._list.concat();
               for(i = 0; i < snap.length; i++)
               {
                  if(this.stopB)
                  {
                     break;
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
                     trace("[MWT_CAUGHT_ERROR][XTimer] 回调异常: " + err);
                  }
               }
               this.n0 = 1;
            }
            else
            {
               ++this.n0;
            }
         }
      }
   }
}

