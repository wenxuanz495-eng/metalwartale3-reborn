package UI.button
{
   import flash.display.DisplayObject;
   import flash.display.SimpleButton;
   import flash.display.Sprite;
   import flash.display.Stage;
   import flash.events.Event;
   import flash.events.MouseEvent;
   import flash.geom.Point;
   import flash.geom.Rectangle;
   
   public class SountoScrollBar extends Sprite
   {
      
      public var autoWheelB:Boolean = true;
      
      private var wheelStage:Stage = null;
      
      public var target:*;
      
      public var targetY:int = 0;
      
      public var btn:SimpleButton;
      
      public var limitHigh:int = 170;
      
      public var dragB:Boolean = false;
      
      public var downPoint:Point = new Point();
      
      public var scrollCover:Sprite;
      
      public var back:*;
      
      public var downFun:Function;
      
      public var upFun:Function;
      
      public function SountoScrollBar()
      {
         super();
         this.addEventListener(Event.ADDED_TO_STAGE,this.onAddedToStage);
         this.addEventListener(Event.REMOVED_FROM_STAGE,this.onRemovedFromStage);
         if(this.stage != null)
         {
            this.bindStageWheel();
         }
         if(this.scrollCover == null)
         {
            return;
         }
         this.scrollCover.visible = false;
         this.btn.addEventListener(MouseEvent.MOUSE_MOVE,this.btnMove);
         this.btn.addEventListener(MouseEvent.MOUSE_DOWN,this.btnDown);
         this.btn.addEventListener(MouseEvent.MOUSE_UP,this.btnUp);
         this.scrollCover.addEventListener(MouseEvent.MOUSE_MOVE,this.btnMove);
         this.scrollCover.addEventListener(MouseEvent.MOUSE_UP,this.btnUp);
      }
      
      private function onAddedToStage(e:Event) : void
      {
         this.bindStageWheel();
      }
      
      private function onRemovedFromStage(e:Event) : void
      {
         this.unbindStageWheel();
      }
      
      private function bindStageWheel() : void
      {
         var st:Stage = null;
         try
         {
            st = this.stage;
            if(st == null)
            {
               return;
            }
            if(this.wheelStage == st)
            {
               return;
            }
            this.unbindStageWheel();
            this.wheelStage = st;
            st.addEventListener(MouseEvent.MOUSE_WHEEL,this.onStageMouseWheel,false,0,true);
         }
         catch(e:Error)
         {
         }
      }
      
      private function unbindStageWheel() : void
      {
         try
         {
            if(this.wheelStage != null)
            {
               this.wheelStage.removeEventListener(MouseEvent.MOUSE_WHEEL,this.onStageMouseWheel);
               this.wheelStage = null;
            }
         }
         catch(e:Error)
         {
         }
      }
      
      private function hasVisibleChain(obj:DisplayObject) : Boolean
      {
         var node:DisplayObject = null;
         var guard:int = 0;
         try
         {
            if(obj == null || this.stage == null)
            {
               return false;
            }
            node = obj;
            guard = 0;
            while(node != null && guard < 512)
            {
               if(!node.visible)
               {
                  return false;
               }
               if(node == this.stage)
               {
                  return true;
               }
               node = node.parent;
               guard++;
            }
         }
         catch(e:Error)
         {
            return false;
         }
         return false;
      }
      
      private function isWheelEligible() : Boolean
      {
         var contentH:Number = 0;
         try
         {
            if(!this.autoWheelB)
            {
               return false;
            }
            if(this.stage == null)
            {
               return false;
            }
            if(!this.hasVisibleChain(this))
            {
               return false;
            }
            if(this.target == null || !(this.target is DisplayObject))
            {
               return false;
            }
            if(!this.hasVisibleChain(this.target as DisplayObject))
            {
               return false;
            }
            if(this.btn == null)
            {
               return false;
            }
            if(this.limitHigh - this.btn.height <= 0)
            {
               return false;
            }
            contentH = Number(this.target.height);
            if(isNaN(contentH) || contentH <= 0)
            {
               return false;
            }
            if(contentH <= this.limitHigh)
            {
               return false;
            }
            if(contentH + 30 - this.limitHigh <= 0)
            {
               return false;
            }
            return true;
         }
         catch(e:Error)
         {
            return false;
         }
      }
      
      private function isPointInObject(st:Stage, obj:DisplayObject, px:Number, py:Number) : Boolean
      {
         var rect:Rectangle = null;
         try
         {
            if(st == null || obj == null)
            {
               return false;
            }
            rect = obj.getBounds(st);
            if(rect == null || rect.width <= 0 || rect.height <= 0)
            {
               return false;
            }
            if(px < rect.x || px > rect.x + rect.width)
            {
               return false;
            }
            if(py < rect.y || py > rect.y + rect.height)
            {
               return false;
            }
            return true;
         }
         catch(e:Error)
         {
            return false;
         }
      }
      
      private function getWheelHitScore(st:Stage, px:Number, py:Number) : int
      {
         try
         {
            if(this.isPointInObject(st,this,px,py))
            {
               return 4;
            }
            if(this.target is DisplayObject && this.isPointInObject(st,this.target as DisplayObject,px,py))
            {
               return 2;
            }
            if(this.parent is DisplayObject && this.isPointInObject(st,this.parent as DisplayObject,px,py))
            {
               return 1;
            }
         }
         catch(e:Error)
         {
         }
         return -1;
      }
      
      private function canHandleWheel(st:Stage, px:Number, py:Number) : Boolean
      {
         var score:int = -1;
         var p:DisplayObject = null;
         var n:int = 0;
         var i:int = 0;
         var selfIndex:int = 0;
         var child:DisplayObject = null;
         var other:SountoScrollBar = null;
         var otherScore:int = -1;
         try
         {
            score = this.getWheelHitScore(st,px,py);
            if(score < 0)
            {
               return false;
            }
            p = this.parent;
            if(p == null)
            {
               return true;
            }
            selfIndex = p.getChildIndex(this);
            n = p.numChildren;
            for(i = 0; i < n; i++)
            {
               child = p.getChildAt(i);
               if(child == this)
               {
                  continue;
               }
               if(!(child is SountoScrollBar))
               {
                  continue;
               }
               other = child as SountoScrollBar;
               if(other == null)
               {
                  continue;
               }
               if(!other.isWheelEligible())
               {
                  continue;
               }
               otherScore = other.getWheelHitScore(st,px,py);
               if(otherScore < 0)
               {
                  continue;
               }
               if(otherScore > score)
               {
                  return false;
               }
               if(otherScore == score && i < selfIndex)
               {
                  return false;
               }
            }
            return true;
         }
         catch(e:Error)
         {
            return true;
         }
      }
      
      private function onStageMouseWheel(e:MouseEvent) : void
      {
         var st:Stage = null;
         var px:Number = 0;
         var py:Number = 0;
         var contentH:Number = 0;
         var scrollRange:Number = 0;
         var step:Number = 0.1;
         var per:Number = 0;
         try
         {
            if(e == null)
            {
               return;
            }
            if(!this.isWheelEligible())
            {
               return;
            }
            st = this.stage;
            if(st == null)
            {
               return;
            }
            px = st.mouseX;
            py = st.mouseY;
            if(!this.canHandleWheel(st,px,py))
            {
               return;
            }
            if(e.delta == 0 || isNaN(e.delta))
            {
               return;
            }
            contentH = Number(this.target.height);
            scrollRange = contentH + 30 - this.limitHigh;
            if(!isNaN(scrollRange) && scrollRange > 0)
            {
               step = 72 / scrollRange;
            }
            if(isNaN(step) || step <= 0)
            {
               step = 0.1;
            }
            per = this.getPer() - e.delta * step;
            if(per < 0)
            {
               per = 0;
            }
            else if(per > 1)
            {
               per = 1;
            }
            this.setPer(per);
            e.stopPropagation();
         }
         catch(err:Error)
         {
         }
      }
      
      public function swapToTask() : *
      {
         var btn0:SimpleButton = Game.swfLoaderManager.getResource("newui","taskScrollBar");
         this.swapBar(btn0,false);
      }
      
      private function swapBar(btn0:SimpleButton, hideBackB:Boolean) : *
      {
         this.btn.removeEventListener(MouseEvent.MOUSE_MOVE,this.btnMove);
         this.btn.removeEventListener(MouseEvent.MOUSE_DOWN,this.btnDown);
         this.btn.removeEventListener(MouseEvent.MOUSE_UP,this.btnUp);
         this.removeChild(this.btn);
         this.btn = btn0;
         this.addChildAt(this.btn,0);
         this.btn.addEventListener(MouseEvent.MOUSE_MOVE,this.btnMove);
         this.btn.addEventListener(MouseEvent.MOUSE_DOWN,this.btnDown);
         this.btn.addEventListener(MouseEvent.MOUSE_UP,this.btnUp);
         this.back.visible = hideBackB;
      }
      
      public function setHigh(_limitHigh:int) : *
      {
         if(this.back == null || this.back.mc1 == null || this.back.mc2 == null)
         {
            return;
         }
         this.limitHigh = _limitHigh;
         this.back.mc1.height = this.limitHigh;
         this.back.mc2.y = this.back.mc1.y + this.back.mc1.height;
      }
      
      public function setTarget(_target:*, firstB:Boolean = true) : *
      {
         if(_target == null || this.btn == null)
         {
            return;
         }
         this.target = _target;
         if(firstB)
         {
            this.targetY = this.target.y;
         }
         if(this.target.height <= this.limitHigh)
         {
            this.btn.mouseEnabled = false;
            this.btn.alpha = 0.3;
         }
         else
         {
            this.btn.mouseEnabled = true;
            this.btn.alpha = 1;
         }
      }
      
      public function btnDown(event:*) : *
      {
         this.dragB = true;
         this.downPoint.x = mouseX - this.btn.x;
         this.downPoint.y = mouseY - this.btn.y;
         this.scrollCover.visible = true;
         if(this.downFun is Function)
         {
            this.downFun();
         }
      }
      
      public function btnUp(event:*) : *
      {
         this.dragB = false;
         this.scrollCover.visible = false;
         if(this.upFun is Function)
         {
            this.upFun();
         }
      }
      
      public function btnMove(event:MouseEvent) : *
      {
         var y0:int = 0;
         if(this.dragB)
         {
            y0 = this.btn.y;
            y0 = mouseY - this.downPoint.y;
            if(y0 < 0)
            {
               y0 = 0;
            }
            else if(y0 > this.limitHigh - this.btn.height)
            {
               y0 = this.limitHigh - this.btn.height;
            }
            this.btn.y = y0;
            this.fleshTarget();
         }
      }
      
      public function getPer() : Number
      {
         var range:Number = 0;
         try
         {
            if(this.btn == null)
            {
               return 0;
            }
            range = this.limitHigh - this.btn.height;
            if(isNaN(range) || range <= 0)
            {
               return 0;
            }
            return this.btn.y / range;
         }
         catch(e:Error)
         {
            return 0;
         }
      }
      
      public function setPer(num0:Number) : *
      {
         try
         {
            if(this.btn == null)
            {
               return;
            }
            if(isNaN(num0))
            {
               return;
            }
            if(num0 < 0)
            {
               num0 = 0;
            }
            else if(num0 > 1)
            {
               num0 = 1;
            }
            this.btn.y = (this.limitHigh - this.btn.height) * num0;
            this.fleshTarget();
         }
         catch(e:Error)
         {
         }
      }
      
      public function fleshTarget() : *
      {
         if(this.target != null)
         {
            this.target.y = -this.getPer() * (this.target.height + 30 - this.limitHigh) + this.targetY;
         }
      }
   }
}

