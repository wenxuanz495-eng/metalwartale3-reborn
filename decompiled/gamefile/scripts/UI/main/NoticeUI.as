package UI.main
{
   import UI.button.SountoScrollBar;
   import flash.display.SimpleButton;
   import flash.display.Sprite;
   import flash.events.Event;
   import flash.events.IOErrorEvent;
   import flash.events.MouseEvent;
   import flash.net.URLLoader;
   import flash.net.URLLoaderDataFormat;
   import flash.net.URLRequest;
   import flash.text.TextField;
   import flash.text.TextFormat;
   
   public class NoticeUI extends Sprite
   {
      
      public var sBar:SountoScrollBar = new SountoScrollBar();
      
      public var cover_mc:Sprite;
      
      public var context_mc:Sprite = new Sprite();
      
      public var return_btn:SimpleButton;
      
      public var get_btn:SimpleButton;
      
      private var notice_txt:TextField;
      
      private var thanksTitle_txt:TextField;
      
      private var thanksBody_txt:TextField;
      
      private var noticeLoader:URLLoader;
      
      private var thanksLoader:URLLoader;
      
      private var wheelTargetY:Number = 0;
      
      private var wheelTweening:Boolean = false;
      
      public function NoticeUI()
      {
         super();
         addChild(this.context_mc);
         this.context_mc.x = this.cover_mc.x;
         this.context_mc.y = this.cover_mc.y;
         this.sBar.x = 634 - 2;
         this.sBar.y = 100 + 3;
         addChild(this.sBar);
         this.sBar.autoWheelB = false;
         this.sBar.setHigh(this.cover_mc.height - 6);
         this.context_mc.mask = this.cover_mc;
         this.get_btn.addEventListener(MouseEvent.CLICK,this.getGift);
         this.initNoticeUI();
      }
      
      private function initNoticeUI() : void
      {
         if(this.notice_txt == null)
         {
            this.notice_txt = new TextField();
            this.notice_txt.width = Math.max(480,this.cover_mc.width - 28);
            this.notice_txt.multiline = true;
            this.notice_txt.wordWrap = true;
            this.notice_txt.selectable = false;
            this.notice_txt.mouseWheelEnabled = false;
            this.notice_txt.defaultTextFormat = new TextFormat("_sans",14,65331,null,null,null,null,null,null,0,0,3,2);
            this.notice_txt.x = 0;
            this.notice_txt.y = 0;
            this.notice_txt.height = Math.max(this.cover_mc.height,this.notice_txt.textHeight + 24);
            this.context_mc.addChild(this.notice_txt);
            this.sBar.setTarget(this.context_mc);
            this.context_mc.addEventListener(MouseEvent.MOUSE_WHEEL,this.scrollNotice);
            this.cover_mc.addEventListener(MouseEvent.MOUSE_WHEEL,this.scrollNotice);
            this.loadNotice();
         }
         if(this.thanksTitle_txt == null)
         {
            this.thanksTitle_txt = new TextField();
            this.thanksTitle_txt.x = 668;
            this.thanksTitle_txt.y = 108;
            this.thanksTitle_txt.width = 208;
            this.thanksTitle_txt.height = 30;
            this.thanksTitle_txt.selectable = false;
            this.thanksTitle_txt.mouseEnabled = false;
            this.thanksTitle_txt.defaultTextFormat = new TextFormat("_sans",16,16763972,null,null,null,null,null,"center");
            this.thanksTitle_txt.text = "感谢公告";
            addChild(this.thanksTitle_txt);
         }
         if(this.thanksBody_txt == null)
         {
            this.thanksBody_txt = new TextField();
            this.thanksBody_txt.x = 668;
            this.thanksBody_txt.y = 164;
            this.thanksBody_txt.width = 208;
            this.thanksBody_txt.height = 280;
            this.thanksBody_txt.multiline = true;
            this.thanksBody_txt.wordWrap = true;
            this.thanksBody_txt.selectable = false;
            this.thanksBody_txt.mouseWheelEnabled = true;
            this.thanksBody_txt.defaultTextFormat = new TextFormat("_sans",13,14218239,null,null,null,null,null,null,0,0,3,2);
            this.thanksBody_txt.text = "正在加载感谢公告...";
            addChild(this.thanksBody_txt);
            this.loadThanks();
         }
      }
      
      private function loadNotice() : void
      {
         this.noticeLoader = new URLLoader();
         this.noticeLoader.dataFormat = URLLoaderDataFormat.TEXT;
         this.noticeLoader.addEventListener(Event.COMPLETE,this.noticeLoaded);
         this.noticeLoader.addEventListener(IOErrorEvent.IO_ERROR,this.noticeLoadFailed);
         this.noticeLoader.load(new URLRequest("游戏更新公告.txt?time=" + new Date().time));
      }
      
      private function noticeLoaded(event:Event) : void
      {
         var text0:String = String(this.noticeLoader.data);
         if(text0.length > 0 && text0.charCodeAt(0) == 65279)
         {
            text0 = text0.substr(1);
         }
         text0 = text0.split("\r\n").join("\n").split("\r").join("\n");
         if(this.notice_txt != null)
         {
            this.notice_txt.text = text0;
            this.notice_txt.height = Math.max(this.cover_mc.height,this.notice_txt.textHeight + 24);
            this.context_mc.y = this.cover_mc.y;
            this.wheelTargetY = this.cover_mc.y;
            this.sBar.setTarget(this.context_mc,true);
            this.sBar.setPer(0);
         }
         this.clearNoticeLoader();
      }
      
      private function noticeLoadFailed(event:IOErrorEvent) : void
      {
         this.clearNoticeLoader();
      }
      
      private function clearNoticeLoader() : void
      {
         if(this.noticeLoader != null)
         {
            this.noticeLoader.removeEventListener(Event.COMPLETE,this.noticeLoaded);
            this.noticeLoader.removeEventListener(IOErrorEvent.IO_ERROR,this.noticeLoadFailed);
            this.noticeLoader = null;
         }
      }
      
      private function loadThanks() : void
      {
         this.thanksLoader = new URLLoader();
         this.thanksLoader.dataFormat = URLLoaderDataFormat.TEXT;
         this.thanksLoader.addEventListener(Event.COMPLETE,this.thanksLoaded);
         this.thanksLoader.addEventListener(IOErrorEvent.IO_ERROR,this.thanksLoadFailed);
         this.thanksLoader.load(new URLRequest("感谢公告.txt?time=" + new Date().time));
      }
      
      private function thanksLoaded(event:Event) : void
      {
         var text0:String = String(this.thanksLoader.data);
         if(text0.length > 0 && text0.charCodeAt(0) == 65279)
         {
            text0 = text0.substr(1);
         }
         text0 = text0.split("\r\n").join("\n").split("\r").join("\n");
         if(this.thanksBody_txt != null)
         {
            this.thanksBody_txt.text = text0.length > 0 ? text0 : "感谢公告加载失败，请稍后重试。";
         }
         this.clearThanksLoader();
      }
      
      private function thanksLoadFailed(event:IOErrorEvent) : void
      {
         if(this.thanksBody_txt != null)
         {
            this.thanksBody_txt.text = "感谢公告加载失败，请稍后重试。";
         }
         this.clearThanksLoader();
      }
      
      private function clearThanksLoader() : void
      {
         if(this.thanksLoader != null)
         {
            this.thanksLoader.removeEventListener(Event.COMPLETE,this.thanksLoaded);
            this.thanksLoader.removeEventListener(IOErrorEvent.IO_ERROR,this.thanksLoadFailed);
            this.thanksLoader = null;
         }
      }
      
      private function scrollNotice(event:MouseEvent) : void
      {
         var maxScroll:Number = 0;
         if(this.sBar == null || this.context_mc == null || this.cover_mc == null)
         {
            return;
         }
         maxScroll = this.context_mc.height + 30 - this.sBar.limitHigh;
         if(maxScroll <= 0)
         {
            return;
         }
         this.wheelTargetY = this.context_mc.y - event.delta * 36;
         if(this.wheelTargetY < this.cover_mc.y - maxScroll)
         {
            this.wheelTargetY = this.cover_mc.y - maxScroll;
         }
         else if(this.wheelTargetY > this.cover_mc.y)
         {
            this.wheelTargetY = this.cover_mc.y;
         }
         if(!this.wheelTweening)
         {
            this.wheelTweening = true;
            this.addEventListener(Event.ENTER_FRAME,this.tweenNoticeScroll);
         }
         event.stopPropagation();
      }
      
      private function tweenNoticeScroll(event:Event) : void
      {
         var maxScroll:Number = this.context_mc.height + 30 - this.sBar.limitHigh;
         if(maxScroll <= 0)
         {
            this.stopNoticeTween();
            return;
         }
         this.context_mc.y += (this.wheelTargetY - this.context_mc.y) * 0.35;
         if(Math.abs(this.wheelTargetY - this.context_mc.y) < 0.5)
         {
            this.context_mc.y = this.wheelTargetY;
            this.stopNoticeTween();
         }
         if(this.context_mc.y < this.cover_mc.y - maxScroll)
         {
            this.context_mc.y = this.cover_mc.y - maxScroll;
         }
         else if(this.context_mc.y > this.cover_mc.y)
         {
            this.context_mc.y = this.cover_mc.y;
         }
         this.sBar.setPer((this.cover_mc.y - this.context_mc.y) / maxScroll);
      }
      
      private function stopNoticeTween() : void
      {
         if(this.wheelTweening)
         {
            this.wheelTweening = false;
            this.removeEventListener(Event.ENTER_FRAME,this.tweenNoticeScroll);
         }
      }
      
      public function fleshData() : *
      {
         this.initNoticeUI();
         if(Game.gameData.giftData.buchangB)
         {
            this.get_btn.visible = false;
         }
         else
         {
            this.get_btn.visible = true;
         }
      }
      
      public function getGift(e:*) : *
      {
         var gift10:Array = [];
         gift10.push("GCoin,\t\t\t10000000,\t\t\t\t1");
         gift10.push("materials,\tsuperalloy_X,\t\t\t200");
         Game.gameData.giftData.buchangB = true;
         Game.uiGroup.addGift_byArr(gift10,true);
         this.fleshData();
      }
   }
}
