package UI.page
{
   import UI.shop.TopDialogBox;
   import flash.display.DisplayObject;
   import flash.display.Sprite;
   import flash.display.Stage;
   import flash.events.Event;
   import flash.events.MouseEvent;
   import flash.geom.Rectangle;
   import flash.utils.getTimer;
   
   public class PageBox extends Sprite
   {

      public static var lastUISwitchAt:int = -1000;

      public static function markUISwitch() : *
      {
         lastUISwitchAt = getTimer();
      }
      
      public var prev_btn:PageTurnButton;
      
      public var next_btn:PageTurnButton;
      
      public var pageArr:Array = [];
      
      public var totalPage:int = 0;
      
      public var nowPage:int = 0;
      
      public var maxPage:int = 5;
      
      public var firstPage:int = 0;
      
      public var table:* = null;
      
      public var fleshFun:Function = null;
      
      public var wheelHitTarget:DisplayObject = null;
      
      public var autoWheelB:Boolean = true;
      
      private var wheelStage:Stage = null;
      
      public function PageBox()
      {
         super();
         this.prev_btn.addEventListener(MouseEvent.CLICK,this.prev);
         this.next_btn.addEventListener(MouseEvent.CLICK,this.next);
         this.addEventListener(Event.ADDED_TO_STAGE,this.onAddedToStage);
         this.addEventListener(Event.REMOVED_FROM_STAGE,this.onRemovedFromStage);
         if(this.stage != null)
         {
            this.bindStageWheel();
         }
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
            if(this.totalPage <= 1)
            {
               return false;
            }
            if(this.nowPage < 0 || this.nowPage >= this.totalPage)
            {
               return false;
            }
            if(this.pageArr == null || this.pageArr.length < this.totalPage || this.pageArr[this.nowPage] == null)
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
      
      private function isPointInWheelArea(st:Stage, px:Number, py:Number) : Boolean
      {
         var target:DisplayObject = null;
         try
         {
            if(this.isPointInObject(st,this,px,py))
            {
               return true;
            }
            target = this.wheelHitTarget;
            if(target == null && this.table is DisplayObject)
            {
               target = this.table as DisplayObject;
            }
            if(target == null && this.parent is DisplayObject)
            {
               target = this.parent as DisplayObject;
            }
            if(target == null || target == this)
            {
               return false;
            }
            if(!this.hasVisibleChain(target))
            {
               return false;
            }
            return this.isPointInObject(st,target,px,py);
         }
         catch(e:Error)
         {
            return false;
         }
      }
      
      private function isModalDialogShown(dlg:DisplayObject) : Boolean
      {
         var td:TopDialogBox = null;
         try
         {
            if(dlg == null)
            {
               return false;
            }
            if(!this.hasVisibleChain(dlg))
            {
               return false;
            }
            if(dlg is TopDialogBox)
            {
               td = dlg as TopDialogBox;
               if(td.back != null)
               {
                  return td.back.visible;
               }
               if(td.mc != null)
               {
                  return Boolean(td.mc.visible);
               }
               return td.visible;
            }
            return dlg.visible;
         }
         catch(e:Error)
         {
            return false;
         }
      }
      
      private function isBlockedByModalOrGame(event:MouseEvent) : Boolean
      {
         var gui:* = null;
         var bagOpen:Boolean = false;
         var node:DisplayObject = null;
         var guard:int = 0;
         try
         {
            gui = Game.uiGroup;
            if(gui == null)
            {
               return false;
            }
            if(gui.gamingUI != null && gui.gamingUI.visible)
            {
               bagOpen = false;
               if(gui._changeUI != null && gui._changeUI.visible)
               {
                  bagOpen = true;
               }
               if(gui.changeUI != null && gui.changeUI.visible)
               {
                  bagOpen = true;
               }
               if(!bagOpen)
               {
                  return true;
               }
            }
            if(gui.menuUI != null && gui.menuUI.visible)
            {
               return true;
            }
            if(gui.gameoverUI != null && gui.gameoverUI.visible)
            {
               return true;
            }
            if(gui.allback != null)
            {
               try
               {
                  if(gui.allback.isSettingsOpen())
                  {
                     return true;
                  }
               }
               catch(allbackErr:Error)
               {
               }
            }
            if(gui.checkTip != null && this.isModalDialogShown(gui.checkTip as DisplayObject))
            {
               return true;
            }
            if(event != null)
            {
               node = event.target as DisplayObject;
               guard = 0;
               while(node != null && guard < 512)
               {
                  if(node is TopDialogBox && this.isModalDialogShown(node))
                  {
                     return true;
                  }
                  if(node == this.stage)
                  {
                     break;
                  }
                  node = node.parent;
                  guard++;
               }
            }
         }
         catch(e:Error)
         {
            return false;
         }
         return false;
      }
      
      private function onStageMouseWheel(e:MouseEvent) : void
      {
         var st:Stage = null;
         var delta:Number = 0;
         var moved:Boolean = false;
         try
         {
            if(e == null || !this.isWheelEligible())
            {
               return;
            }
            st = this.stage;
            if(st == null)
            {
               return;
            }
            if(this.isBlockedByModalOrGame(e))
            {
               return;
            }
            if(!this.isPointInWheelArea(st,st.mouseX,st.mouseY))
            {
               return;
            }
            delta = e.delta;
            if(isNaN(delta) || delta == 0)
            {
               return;
            }
            if(delta > 0)
            {
               if(this.nowPage > 0)
               {
                  this.prev();
                  moved = true;
               }
            }
            else if(this.nowPage < this.totalPage - 1)
            {
               this.next();
               moved = true;
            }
            if(moved)
            {
               e.stopPropagation();
            }
         }
         catch(err:Error)
         {
         }
      }
      
      public function setTotalPage(_totalPage:int, _nowPage:int = -1, showPageB:Boolean = true) : *
      {
         var pb0:PageButton = null;
         var tlen:int = 0;
         this.totalPage = _totalPage;
         for(var n:int = 0; n < this.totalPage; n++)
         {
            pb0 = new PageButton();
            tlen = this.totalPage * (pb0.width + 2) - 2;
            pb0.setText(n + 1);
            addChild(pb0);
            pb0.addEventListener(MouseEvent.CLICK,this.pageClick);
            this.pageArr[n] = pb0;
         }
         this.prev_btn.y = pb0.y + pb0.height / 2;
         this.next_btn.y = pb0.y + pb0.height / 2;
         if(this.maxPage > this.totalPage)
         {
            this.setPagePosition(0,this.totalPage - 1,0);
         }
         else
         {
            this.setPagePosition(0,this.maxPage - 1,0);
         }
         this.fleshAll(_nowPage,showPageB);
      }
      
      public function clear() : *
      {
         var n:* = undefined;
         var pb0:PageButton = null;
         for(n in this.pageArr)
         {
            pb0 = this.pageArr[n];
            pb0.removeEventListener(MouseEvent.CLICK,this.pageClick);
            this.removeChild(pb0);
         }
         this.pageArr.length = 0;
         this.totalPage = 0;
         this.firstPage = 0;
         this.nowPage = 0;
      }
      
      public function fleshByTable(showPageB:Boolean = true) : *
      {
         this.clear();
         this.setTotalPage(this.table.totalPage,this.table.nowPage,showPageB);
      }
      
      private function setPagePosition(r0:int, r1:int, first:int) : *
      {
         var pb0:PageButton = null;
         var tlen:int = 0;
         for(var n:int = r0; n <= r1; n++)
         {
            pb0 = this.pageArr[n];
            tlen = 0;
            if(this.maxPage < this.totalPage)
            {
               tlen = this.maxPage * (pb0.width + 2) - 2;
            }
            else
            {
               tlen = this.totalPage * (pb0.width + 2) - 2;
            }
            pb0.x = -tlen / 2 + (pb0.width + 2) * (n - first);
            pb0.visible = true;
         }
         this.prev_btn.x = this.pageArr[r0].x - 20;
         this.next_btn.x = this.pageArr[r1].x + this.pageArr[r1].width + 20;
      }
      
      private function fleshAll(_nowPage:int = -1, showPageB:Boolean = true) : *
      {
         var n:* = undefined;
         var pb0:PageButton = null;
         var middle_p:int = 0;
         var m:* = undefined;
         var end_p:int = 0;
         var pb1:PageButton = null;
         if(_nowPage >= 0)
         {
            this.nowPage = _nowPage;
            if(_nowPage >= this.totalPage - 1)
            {
               this.nowPage = this.totalPage - 1;
            }
         }
         if(this.table != null && showPageB)
         {
            this.table.showPage(this.nowPage);
         }
         for(n in this.pageArr)
         {
            pb0 = this.pageArr[n];
            pb0.setState(0);
            pb0.actived = true;
         }
         this.pageArr[this.nowPage].setState(1);
         this.pageArr[this.nowPage].actived = false;
         if(this.totalPage > this.maxPage)
         {
            middle_p = int(this.maxPage / 2) + this.firstPage;
            if(this.nowPage < middle_p)
            {
               if(this.firstPage > 0)
               {
                  --this.firstPage;
               }
            }
            else if(this.nowPage > middle_p)
            {
               if(this.firstPage < this.totalPage - this.maxPage)
               {
                  ++this.firstPage;
               }
            }
            for(m in this.pageArr)
            {
               pb1 = this.pageArr[m];
               pb1.visible = false;
            }
            end_p = this.maxPage + this.firstPage - 1;
            this.setPagePosition(this.firstPage,end_p,this.firstPage);
         }
         this.prev_btn.actived = true;
         this.next_btn.actived = true;
         if(this.nowPage == 0)
         {
            this.prev_btn.actived = false;
         }
         else if(this.nowPage == this.totalPage - 1)
         {
            this.next_btn.actived = false;
         }
         if(this.totalPage <= 1)
         {
            this.prev_btn.actived = false;
            this.next_btn.actived = false;
         }
         if(this.fleshFun is Function)
         {
            this.fleshFun();
         }
      }
      
      public function prev(event:MouseEvent = null) : *
      {
         --this.nowPage;
         if(this.nowPage >= 0)
         {
            markUISwitch();
            this.fleshAll();
         }
         else
         {
            this.nowPage = 0;
         }
      }
      
      public function next(event:MouseEvent = null) : *
      {
         ++this.nowPage;
         if(this.nowPage < this.totalPage)
         {
            markUISwitch();
            this.fleshAll();
         }
         else
         {
            this.nowPage = this.totalPage - 1;
         }
      }
      
      private function pageClick(event:MouseEvent) : *
      {
         var pb1:* = event.target;
         var cindex:int = pb1.getText() - 1;
         if(cindex != this.nowPage)
         {
            markUISwitch();
            this.nowPage = cindex;
            this.fleshAll();
         }
      }
      
      public function gotoPage(num0:int) : *
      {
         if(num0 >= 0 && num0 < this.totalPage)
         {
            this.nowPage = num0;
            this.fleshAll();
         }
      }
   }
}

