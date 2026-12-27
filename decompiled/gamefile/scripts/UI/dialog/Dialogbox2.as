package UI.dialog
{
   import fl.motion.Color;
   import flash.display.Bitmap;
   import flash.display.BitmapData;
   import flash.display.DisplayObject;
   import flash.display.DisplayObjectContainer;
   import flash.display.Graphics;
   import flash.display.MovieClip;
   import flash.display.Shape;
   import flash.display.Sprite;
   import flash.geom.Point;
   import flash.geom.Rectangle;
   import flash.text.TextField;
   import flash.utils.Dictionary;
   import gs.TweenLite;
   import gs.easing.Bounce;
   import gs.easing.Strong;
   
   public class Dialogbox2 extends MovieClip
   {
      
      public var refreshB:Boolean = true;
      
      private var x1:int = 42;
      
      private var x2:int = 90;
      
      private var y1:int = 41;
      
      private var y2:int = 56;
      
      public var sp:Sprite = new Sprite();
      
      public var mx:Number = 0;
      
      public var my:Number = 0;
      
      public var arr:Array = [];
      
      public var bmpArr:Array = [];
      
      private var _w:int = 0;
      
      private var _h:int = 0;
      
      private var mw:int = 0;
      
      private var mh:int = 0;
      
      private var ct:Color = new Color();
      
      private var textSp:MovieClip;
      
      private var origTextBounds:Dictionary = new Dictionary(true);
      
      private var text:TextField = new TextField();
      
      private var str:String = "";
      
      private var type_t:int = -1;
      
      private var showTime:int = 150;
      
      private var show_t:int = -1;
      
      internal var showSp:MovieClip;
      
      internal var hideSp:MovieClip;
      
      internal var loopSp:MovieClip;
      
      public var label:String = "";
      
      public var addB:Boolean = false;
      
      public var followBody:*;
      
      public var px:Number = 0;
      
      public var py:Number = 0;
      
      private var line0:Shape = new Shape();
      
      private var linePoint:Point = new Point();
      
      public function Dialogbox2()
      {
         super();
         addChild(this.sp);
      }
      
      public function init() : *
      {
         if(this.addB)
         {
         }
         this.addB = true;
      }
      
      public function show(con:DisplayObjectContainer, text0:String, _x0:int, _y0:int, _mx:Number = 0, _my:Number = 0, _followBody:* = null, _time:Number = 5, _linePoint:Point = null, textOrMc:Boolean = false) : *
      {
         var lenx:Number = NaN;
         enabled = true;
         this.visible = true;
         TweenLite.killTweensOf(this.ct);
         TweenLite.killTweensOf(this);
         TweenLite.killTweensOf(this.sp);
         this.followBody = _followBody;
         con.addChild(this);
         this.showSp.gotoAndPlay(2);
         this.hideText();
         if(this.followBody != null)
         {
            this.px = _x0;
            this.py = _y0;
            x = this.followBody.img.x + _x0;
            y = this.followBody.img.y + _y0;
         }
         else
         {
            x = _x0;
            y = _y0;
         }
         this.mx = _mx;
         this.my = _my;
         this.showTime = _time * 30;
         this.show_t = 0;
         this.str = text0;
         var w0:int = 0;
         var h0:int = 0;
         var innerW:int = 0;
         var b:Rectangle = null;
         var contentW:Number = 0;
         var contentH:Number = 0;
         if(textOrMc)
         {
            this.textSp.gotoAndStop("no");
            this.text.text = text0;
            this.text.wordWrap = true;
            this.text.multiline = true;
            lenx = Math.sqrt(this.str.length);
            w0 = lenx * 18 + 60;
            h0 = lenx * 12 + 40;
            innerW = Math.max(w0 - 36, 160);
            if(innerW > 420)
            {
               innerW = 420;
            }
            this.text.width = innerW;
            this.text.height = 400;
            this.text.text = text0;
            w0 = Math.max(w0, Math.min(Math.ceil(this.text.textWidth) + 52, 470));
            h0 = Math.max(h0, Math.min(Math.ceil(this.text.textHeight) + 50, 320));
         }
         else
         {
            this.text.text = "";
            this.textSp.gotoAndStop(text0);
            this.fitTextSpFields(this.textSp);
            w0 = this.textSp.width + 40;
            h0 = this.textSp.height + 40;
            b = this.textSp.getBounds(this.textSp);
            if(b != null && b.width > 0 && b.height > 0)
            {
               contentW = Math.max(this.textSp.width, b.right);
               contentH = Math.max(this.textSp.height, b.bottom);
               w0 = Math.ceil(contentW) + 44;
               h0 = Math.ceil(contentH) + 44;
               if(w0 > 540)
               {
                  w0 = 540;
               }
            }
         }
         this.show2(w0,h0);
         this.linePoint = _linePoint;
         this.drawLine();
         this.init();
      }
      
      private function drawLine() : *
      {
         var gh:Graphics = null;
         if(this.linePoint is Point)
         {
            gh = this.line0.graphics;
            gh.clear();
            gh.lineStyle(0,124155);
            if(this.linePoint.x < 0)
            {
               gh.lineTo(-10,0);
            }
            else
            {
               gh.lineTo(10,0);
            }
            gh.lineTo(this.linePoint.x,this.linePoint.y);
         }
      }
      
      private function show2(w0:int, h0:int) : *
      {
         var gh:Graphics = this.line0.graphics;
         gh.clear();
         this.sp.visible = true;
         if(this._h < 20)
         {
            this._w = 5;
            this._h = 10;
         }
         this.fleshSize();
         this.ct.brightness = 1;
         this.useColor();
         this.mw = w0;
         this.mh = h0;
         this.sp.alpha = 1;
         TweenLite.to(this.ct,0.2,{
            "brightness":0,
            "ease":Bounce.easeIn,
            "onUpdate":this.useColor,
            "onComplete":this.tweenShow
         });
      }
      
      private function tweenShow() : *
      {
         if(this._h < 20)
         {
            this._h = 2;
         }
         TweenLite.to(this,0.2,{
            "w":this.mw,
            "ease":Strong.easeOut,
            "onComplete":this.tweenToH
         });
         this.ct.brightness = 1;
         this.useColor();
      }
      
      private function tweenToH() : *
      {
         TweenLite.to(this,0.2,{
            "h":this.mh,
            "ease":Strong.easeOut,
            "onComplete":this.tweenToAlpha
         });
      }
      
      private function tweenToAlpha() : *
      {
         TweenLite.to(this.ct,0.2,{
            "brightness":0,
            "onUpdate":this.useColor
         });
         TweenLite.to(this.sp,0.2,{
            "alpha":0.8,
            "ease":Strong.easeOut
         });
         this.showText();
      }
      
      private function useColor() : *
      {
         this.sp.transform.colorTransform = this.ct;
      }
      
      public function hide() : *
      {
         this.hideSp.gotoAndPlay(2);
         this.ct.brightness = 1;
         this.useColor();
         this.mw = 5;
         this.mh = 2;
         this.hideText();
         TweenLite.to(this.ct,0.1,{
            "brightness":1,
            "ease":Bounce.easeIn,
            "onUpdate":this.useColor
         });
         TweenLite.to(this,0.2,{
            "h":this.mh,
            "ease":Strong.easeOut,
            "onComplete":this.tweenToH2
         });
      }
      
      private function tweenToH2() : *
      {
         TweenLite.to(this,0.2,{
            "w":this.mw,
            "ease":Strong.easeOut,
            "delay":0.05,
            "onComplete":this.tweenToAlpha2
         });
         this.line0.graphics.clear();
      }
      
      private function tweenToAlpha2() : *
      {
         this.sp.visible = false;
         this.addB = false;
      }
      
      public function set w(value:int) : *
      {
         this._w = value;
         this.fleshSize();
      }
      
      public function set h(value:int) : *
      {
         this._h = value;
         this.fleshSize();
      }
      
      public function get w() : int
      {
         return this._w;
      }
      
      public function get h() : int
      {
         return this._h;
      }
      
      private function showText() : *
      {
         this.textSp.visible = true;
         this.textSp.x = this.sp.x + 20;
         this.textSp.y = this.sp.y + 20;
         this.text.x = this.sp.x + 20;
         this.text.y = this.sp.y + 20;
         if(this.text.text != "")
         {
            this.text.wordWrap = true;
            this.text.multiline = true;
            this.text.width = Math.max(40,this.sp.width - 36);
            this.text.height = Math.max(30,this.sp.height - 32);
         }
         else
         {
            this.text.width = 10;
            this.text.height = 10;
         }
         this.text.visible = true;
      }
      
      private function fitTextSpFields(container:DisplayObjectContainer) : void
      {
         var i:int = 0;
         var child:DisplayObject = null;
         var tf:TextField = null;
         var orig:Object = null;
         var origW:Number = 0;
         var origH:Number = 0;
         var tw:Number = 0;
         var th:Number = 0;
         var targetW:Number = 0;
         if(container == null)
         {
            return;
         }
         i = 0;
         while(i < container.numChildren)
         {
            child = container.getChildAt(i);
            tf = child as TextField;
            if(tf != null)
            {
               orig = this.origTextBounds[tf] as Object;
               if(orig == null)
               {
                  orig = {
                     "w":tf.width,
                     "h":tf.height,
                     "ww":tf.wordWrap
                  };
                  this.origTextBounds[tf] = orig;
               }
               origW = Number(orig.w);
               origH = Number(orig.h);
               if(tf.text != null && tf.text != "")
               {
                  tf.multiline = true;
                  if(!Boolean(orig.ww))
                  {
                     tf.wordWrap = false;
                     tf.width = Math.max(origW,20);
                  }
                  else
                  {
                     tf.wordWrap = true;
                     tf.width = Math.max(origW,20);
                  }
                  tw = Math.ceil(tf.textWidth) + 12;
                  if(tw < 20)
                  {
                     tw = 20;
                  }
                  targetW = Math.max(origW,Math.min(tw,460));
                  tf.wordWrap = true;
                  tf.width = targetW;
                  tf.height = Math.max(origH,300);
                  th = Math.ceil(tf.textHeight) + 14;
                  tf.height = Math.max(origH,th);
               }
            }
            else if(child is DisplayObjectContainer)
            {
               this.fitTextSpFields(child as DisplayObjectContainer);
            }
            i++;
         }
      }
      
      private function hideText() : *
      {
         this.text.visible = false;
         this.text.text = "";
         this.textSp.visible = false;
      }
      
      public function inSoundData(_showSound:*, _hideSound:*, _loop:*) : *
      {
      }
      
      public function inBackData(sp0:*) : *
      {
         var n:* = undefined;
         var bmp00:Bitmap = null;
         addChild(this.line0);
         this.text = sp0.txt;
         this.text.wordWrap = true;
         this.text.multiline = true;
         sp0.removeChild(sp0.txt);
         this.text.text = "";
         addChild(this.text);
         this.textSp = sp0.textSp;
         this.textSp.stop();
         addChild(this.textSp);
         this.showSp = sp0.showSp;
         this.hideSp = sp0.hideSp;
         this.loopSp = sp0.loopSp;
         sp0.removeChild(sp0.showSp);
         sp0.removeChild(sp0.hideSp);
         sp0.removeChild(sp0.loopSp);
         sp0.showSp.stop();
         sp0.hideSp.stop();
         sp0.loopSp.stop();
         var rect0:Rectangle = sp0.getRect(sp0);
         var x3:int = rect0.width;
         var y3:int = rect0.height;
         var bmp0:BitmapData = new BitmapData(rect0.width,rect0.height,true,0);
         bmp0.draw(sp0);
         this.arr[0] = new BitmapData(this.x1,this.y1,true,0);
         this.arr[0].copyPixels(bmp0,new Rectangle(0,0,this.x1,this.y1),new Point());
         this.arr[1] = new BitmapData(this.x2 - this.x1,this.y1,true,0);
         this.arr[1].copyPixels(bmp0,new Rectangle(this.x1,0,this.x2 - this.x1,this.y1),new Point());
         this.arr[2] = new BitmapData(x3 - this.x2,this.y1,true,0);
         this.arr[2].copyPixels(bmp0,new Rectangle(this.x2,0,x3 - this.x2,this.y1),new Point());
         this.arr[3] = new BitmapData(this.x1,this.y2 - this.y1,true,0);
         this.arr[3].copyPixels(bmp0,new Rectangle(0,this.y1,this.x1,this.y2 - this.y1),new Point());
         this.arr[4] = new BitmapData(this.x2 - this.x1,this.y2 - this.y1,true,0);
         this.arr[4].copyPixels(bmp0,new Rectangle(this.x1,this.y1,this.x2 - this.x1,this.y2 - this.y1),new Point());
         this.arr[5] = new BitmapData(x3 - this.x2,this.y2 - this.y1,true,0);
         this.arr[5].copyPixels(bmp0,new Rectangle(this.x2,this.y1,x3 - this.x2,this.y2 - this.y1),new Point());
         this.arr[6] = new BitmapData(this.x1,y3 - this.y2,true,0);
         this.arr[6].copyPixels(bmp0,new Rectangle(0,this.y2,this.x1,y3 - this.y2),new Point());
         this.arr[7] = new BitmapData(this.x2 - this.x1,y3 - this.y2,true,0);
         this.arr[7].copyPixels(bmp0,new Rectangle(this.x1,this.y2,this.x2 - this.x1,y3 - this.y2),new Point());
         this.arr[8] = new BitmapData(x3 - this.x2,y3 - this.y2,true,0);
         this.arr[8].copyPixels(bmp0,new Rectangle(this.x2,this.y2,x3 - this.x2,y3 - this.y2),new Point());
         for(n in this.arr)
         {
            bmp00 = new Bitmap(this.arr[n],"auto",false);
            this.bmpArr[n] = bmp00;
            this.sp.addChild(this.bmpArr[n]);
         }
         this._w = 5;
         this._h = 10;
         this.fleshSize();
      }
      
      public function fleshSize() : *
      {
         var w0:int = this._w;
         var h0:int = this._h;
         var w1:int = w0 - this.bmpArr[0].width - this.bmpArr[2].width;
         if(w1 < 0)
         {
            this.sp.scaleX = w0 / (this.bmpArr[0].width + this.bmpArr[2].width);
            w1 = 0;
         }
         else
         {
            this.sp.scaleX = 1;
         }
         var h1:int = h0 - this.bmpArr[0].height - this.bmpArr[6].height;
         if(h1 < 0)
         {
            this.sp.scaleY = h0 / (this.bmpArr[0].height + this.bmpArr[6].height);
            h1 = 0;
         }
         else
         {
            this.sp.scaleY = 1;
         }
         this.bmpArr[0].x = 0;
         this.bmpArr[0].y = 0;
         this.bmpArr[1].x = this.bmpArr[0].width;
         this.bmpArr[1].y = 0;
         this.bmpArr[1].width = w1;
         this.bmpArr[2].x = this.bmpArr[1].x + this.bmpArr[1].width;
         this.bmpArr[2].y = 0;
         this.bmpArr[3].x = 0;
         this.bmpArr[3].y = this.bmpArr[0].height;
         this.bmpArr[3].height = h1;
         this.bmpArr[4].x = this.bmpArr[0].width;
         this.bmpArr[4].y = this.bmpArr[0].height;
         this.bmpArr[4].width = w1;
         this.bmpArr[4].height = h1;
         this.bmpArr[5].x = this.bmpArr[1].x + this.bmpArr[1].width;
         this.bmpArr[5].y = this.bmpArr[0].height;
         this.bmpArr[5].height = h1;
         this.bmpArr[6].x = 0;
         this.bmpArr[6].y = this.bmpArr[3].y + this.bmpArr[3].height;
         this.bmpArr[7].x = this.bmpArr[0].width;
         this.bmpArr[7].y = this.bmpArr[3].y + this.bmpArr[3].height;
         this.bmpArr[7].width = w1;
         this.bmpArr[8].x = this.bmpArr[1].x + this.bmpArr[1].width;
         this.bmpArr[8].y = this.bmpArr[3].y + this.bmpArr[3].height;
         this.sp.x = int(-(this.bmpArr[0].width + this.bmpArr[1].width + this.bmpArr[2].width) * this.sp.scaleX * this.mx);
         this.sp.y = int(-(this.bmpArr[0].height + this.bmpArr[3].height + this.bmpArr[6].height) * this.sp.scaleY * this.my);
      }
      
      public function clear() : *
      {
         TweenLite.killTweensOf(this.ct);
         TweenLite.killTweensOf(this);
         TweenLite.killTweensOf(this.sp);
         this.followBody = null;
         this.line0.graphics.clear();
         this.showSp.gotoAndStop(1);
         this.hideSp.gotoAndStop(1);
         this.loopSp.gotoAndStop(1);
         this.show_t = -1;
         this.type_t = -1;
         this._w = 5;
         this._h = 10;
         this.visible = false;
         this.fleshSize();
         enabled = false;
      }
      
      public function timer() : *
      {
         if(this.refreshB)
         {
            if(this.show_t >= this.showTime)
            {
               this.hide();
               this.show_t = -1;
            }
            else if(this.show_t >= 0)
            {
               if(this.followBody != null)
               {
                  x = this.followBody.img.x + this.px;
                  y = this.followBody.img.y + this.py;
               }
               ++this.show_t;
            }
         }
      }
   }
}

