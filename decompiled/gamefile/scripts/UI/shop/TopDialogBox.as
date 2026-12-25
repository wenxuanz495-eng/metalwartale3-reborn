package UI.shop
{
   import UI.button.PicButton;
   import flash.display.DisplayObject;
   import flash.display.DisplayObjectContainer;
   import flash.display.MovieClip;
   import flash.display.Sprite;
   import flash.events.Event;
   import flash.events.MouseEvent;
   import flash.geom.Point;
   import flash.text.TextField;
   import flash.text.TextFieldAutoSize;
   import flash.text.TextFormat;
   import flash.text.StaticText;
   import goods.GoodsDefine;
   import gs.TweenLite;
   import gs.easing.Back;
   
   public class TopDialogBox extends Sprite
   {
      
      private static const MAX_BUY_NUM:int = 9999999;
      
      public var back:Sprite;
      
      public var mc:*;
      
      public var txt:TextField;
      
      public var yes_btn:PicButton;
      
      public var no_btn:PicButton;
      
      public var m50_btn:PicButton;
      
      public var icon:MovieClip;
      
      public var btnState:int = 0;
      
      public var iconState:int = 0;
      
      public var yesFun:Function = null;
      
      public var noFun:Function = null;
      
      public var m50fun:Function = null;
      
      public var hideDelay:Number = -1;
      
      public var input_txt:TextField;
      
      public var txtBack_mc:Sprite;

      private var inputPanelBack:Sprite = new Sprite();

      private var inputDefaultY:Number = 0;

      private var inputBackDefaultY:Number = 0;
      
      private var baseMcY:Number = NaN;
      
      private var m50DefaultX:Number = 0;
      
      private var m50DefaultY:Number = 0;
      
      private var skillMaxLabel_txt:TextField = new TextField();

      private var pageHint_txt:TextField = new TextField();

      private var tipToast:Sprite = new Sprite();

      private var tipToastTxt:TextField = new TextField();
      
      public var shop_mc:*;
      
      public var goodsDefine:GoodsDefine = null;
      
      public var buyDefine:GoodsDefine = new GoodsDefine();
      
      public var bagNum:int = 0;
      
      public var numberRepeatB:Boolean = false;
      
      public var barterMode:Boolean = false;
      
      public var barterMax:int = 0;
      
      public var barterSourceName:String = "";
      
      public var barterTargetName:String = "";

      public var quantityPurchaseMode:Boolean = false;

      public var quantityPurchaseMax:int = 0;

      public var quantityPurchaseUnitPrice:int = 0;

      public var quantityPurchaseCurrency:String = "";

      public var quantityPurchaseBagText:String = "";
      
      public function TopDialogBox()
      {
         super();
         this.shop_mc = this.mc.shop_mc;
         this.txt = this.mc.txt;
         this.txt.multiline = true;
         this.yes_btn = this.mc.yes_btn;
         this.yes_btn.noLabelB = true;
         this.no_btn = this.mc.no_btn;
         this.m50_btn = this.mc.m50_btn;
         this.icon = this.mc.icon;
         this.input_txt = this.mc.input_txt;
         this.txtBack_mc = this.mc.txtBack_mc;
         this.inputDefaultY = this.input_txt.y;
         this.inputBackDefaultY = this.txtBack_mc.y;
         this.baseMcY = this.mc.y;
         this.m50DefaultX = this.m50_btn.x;
         this.m50DefaultY = this.m50_btn.y;
         var maxLabelFmt:TextFormat = new TextFormat("_sans",15,16777215,false);
         this.skillMaxLabel_txt.defaultTextFormat = maxLabelFmt;
         this.skillMaxLabel_txt.autoSize = TextFieldAutoSize.CENTER;
         this.skillMaxLabel_txt.selectable = false;
         this.skillMaxLabel_txt.mouseEnabled = false;
         this.skillMaxLabel_txt.multiline = false;
         this.skillMaxLabel_txt.wordWrap = false;
         this.skillMaxLabel_txt.visible = false;
         this.m50_btn.addChild(this.skillMaxLabel_txt);
         this.inputPanelBack.graphics.beginFill(0,0.96);
         this.inputPanelBack.graphics.drawRect(-450,-180,900,360);
         this.inputPanelBack.graphics.endFill();
         this.mc.addChildAt(this.inputPanelBack,0);
         this.inputPanelBack.visible = false;
         this.pageHint_txt.defaultTextFormat = this.txt.defaultTextFormat;
         this.pageHint_txt.autoSize = TextFieldAutoSize.CENTER;
         this.pageHint_txt.selectable = false;
         this.pageHint_txt.mouseEnabled = false;
         this.pageHint_txt.visible = false;
         this.mc.addChild(this.pageHint_txt);
         this.tipToast.visible = false;
         this.tipToast.mouseEnabled = false;
         this.tipToast.mouseChildren = false;
         this.tipToastTxt.selectable = false;
         this.tipToastTxt.mouseEnabled = false;
         this.tipToastTxt.multiline = false;
         this.tipToastTxt.wordWrap = false;
         this.tipToastTxt.autoSize = TextFieldAutoSize.LEFT;
         var tipFmt:TextFormat = new TextFormat("_sans",14,16777215,true);
         this.tipToastTxt.defaultTextFormat = tipFmt;
         this.tipToast.addChild(this.tipToastTxt);
         this.addChild(this.tipToast);
         this.hideConsumptionSlogan(this.mc);
         this.txt.autoSize = "left";
         this.txt.wordWrap = false;
         this.yes_btn.setText("yes");
         this.yes_btn.addEventListener(MouseEvent.CLICK,this.click1);
         this.no_btn.addEventListener(MouseEvent.CLICK,this.click2);
         this.m50_btn.addEventListener(MouseEvent.CLICK,this.click3);
         this.no_btn.setText("no");
         this.icon.stop();
         this.input_txt.visible = false;
         this.txtBack_mc.visible = false;
         this.shop_mc.prev_btn.addEventListener(MouseEvent.CLICK,this.prevClick);
         this.shop_mc.next_btn.addEventListener(MouseEvent.CLICK,this.nextClick);
         this.shop_mc.num_txt.addEventListener(Event.CHANGE,this.priceTxtChange);
         this.shop_mc.num_txt.maxChars = 7;
         this.shop_mc.num_txt.restrict = "0-9";
      }

      private function hideConsumptionSlogan(container0:DisplayObjectContainer) : void
      {
         var child0:DisplayObject = null;
         var text0:String = null;
         for(var i:int = container0.numChildren - 1; i >= 0; i--)
         {
            child0 = container0.getChildAt(i);
            if(child0 is StaticText)
            {
               text0 = StaticText(child0).text;
            }
            else if(child0 is TextField)
            {
               text0 = TextField(child0).text;
            }
            else
            {
               text0 = null;
            }
            if(text0 != null && (text0.indexOf("适当娱乐") >= 0 || text0.indexOf("理性消费") >= 0))
            {
               child0.visible = false;
            }
            else if(child0 is DisplayObjectContainer)
            {
               this.hideConsumptionSlogan(DisplayObjectContainer(child0));
            }
         }
      }
      
      public function showReSignCheck(buyCount:int, _yesFun:Function = null, numB:Boolean = true, _bagNum:int = 1, _repeatB:Boolean = true) : *
      {
         var goodsDefine0:GoodsDefine = new GoodsDefine();
         goodsDefine0.name = "签到";
         goodsDefine0.priceType = "Mprice";
         goodsDefine0.Mprice = 10;
         goodsDefine0.Maxbuy = buyCount;
         this.showCheck("");
         this.yesFun = _yesFun;
         this.bagNum = _bagNum;
         this.numberRepeatB = _repeatB;
         this.goodsDefine = goodsDefine0;
         this.shop_mc.num_txt.text = this.goodsDefine.baseNum + "";
         this.txt.visible = false;
         this.shop_mc.visible = true;
         this.shop_mc.title_txt.htmlText = "你要使用M币补签天数吗？";
         this.fleshPrice();
         if(numB)
         {
            this.shop_mc.numCnTxt.x = -142;
            this.shop_mc.price_txt.x = 12;
            this.shop_mc.price_txt.width = 188;
            this.shop_mc.price_txt.autoSize = TextFieldAutoSize.LEFT;
            this.shop_mc.numCnTxt.visible = true;
            this.shop_mc.num_txt.visible = true;
            this.shop_mc.numBack_mc.visible = true;
            this.shop_mc.prev_btn.visible = true;
            this.shop_mc.next_btn.visible = true;
            this.shop_mc.num_txt.type = "input";
            this.txt.selectable = true;
         }
         else
         {
            this.shop_mc.price_txt.autoSize = TextFieldAutoSize.CENTER;
            this.shop_mc.price_txt.x = -201;
            this.shop_mc.price_txt.width = 402;
            this.shop_mc.numCnTxt.visible = false;
            this.shop_mc.num_txt.visible = false;
            this.shop_mc.numBack_mc.visible = false;
            this.shop_mc.prev_btn.visible = false;
            this.shop_mc.next_btn.visible = false;
            this.shop_mc.num_txt.type = "dynamic";
            this.txt.selectable = false;
         }
      }
      
      public function showShopCheck(goodsDefine0:GoodsDefine, _yesFun:Function = null, numB:Boolean = true, _bagNum:int = 1, _repeatB:Boolean = true) : *
      {
         trace("goodsDefine0.baseNum：" + goodsDefine0.baseNum);
         this.showCheck("");
         this.yesFun = _yesFun;
         this.bagNum = _bagNum;
         this.numberRepeatB = _repeatB;
         this.goodsDefine = goodsDefine0;
         this.shop_mc.num_txt.text = this.goodsDefine.baseNum + "";
         this.txt.visible = false;
         this.shop_mc.visible = true;
         this.shop_mc.title_txt.htmlText = "你要购买 <font color=\'#FFFF00\'>" + goodsDefine0.name + "</font> 吗？";
         this.fleshPrice();
         if(numB)
         {
            this.shop_mc.numCnTxt.x = -142;
            this.shop_mc.price_txt.x = 12;
            this.shop_mc.price_txt.width = 188;
            this.shop_mc.price_txt.autoSize = TextFieldAutoSize.LEFT;
            this.shop_mc.numCnTxt.visible = true;
            this.shop_mc.num_txt.visible = true;
            this.shop_mc.numBack_mc.visible = true;
            this.shop_mc.prev_btn.visible = true;
            this.shop_mc.next_btn.visible = true;
            this.shop_mc.num_txt.type = "input";
            this.txt.selectable = true;
         }
         else
         {
            this.shop_mc.price_txt.autoSize = TextFieldAutoSize.CENTER;
            this.shop_mc.price_txt.x = -201;
            this.shop_mc.price_txt.width = 402;
            this.shop_mc.numCnTxt.visible = false;
            this.shop_mc.num_txt.visible = false;
            this.shop_mc.numBack_mc.visible = false;
            this.shop_mc.prev_btn.visible = false;
            this.shop_mc.next_btn.visible = false;
            this.shop_mc.num_txt.type = "dynamic";
            this.txt.selectable = false;
         }
      }
      
      public function showBarterCheck(sourceName:String, targetName:String, maxNum:int, _yesFun:Function = null) : *
      {
         this.showCheck("");
         this.barterMode = true;
         this.barterMax = maxNum;
         this.barterSourceName = sourceName;
         this.barterTargetName = targetName;
         this.yesFun = _yesFun;
         this.buyDefine = new GoodsDefine();
         this.buyDefine.baseNum = 1;
         this.buyDefine.num = 1;
         this.shop_mc.num_txt.text = "1";
         this.txt.visible = false;
         this.shop_mc.visible = true;
         this.shop_mc.title_txt.htmlText = "你要将 <font color=\'#FFFF00\'>" + sourceName + "</font> 兑换为 <font color=\'#FFFF00\'>" + targetName + "</font> 吗？";
         this.shop_mc.numCnTxt.x = -142;
         this.shop_mc.price_txt.x = 12;
         this.shop_mc.price_txt.width = 188;
         this.shop_mc.price_txt.autoSize = TextFieldAutoSize.LEFT;
         this.shop_mc.numCnTxt.visible = true;
         this.shop_mc.num_txt.visible = true;
         this.shop_mc.numBack_mc.visible = true;
         this.shop_mc.prev_btn.visible = true;
         this.shop_mc.next_btn.visible = true;
         this.shop_mc.num_txt.type = "input";
         this.fleshPrice();
      }

      public function showQuantityPurchaseCheck(goodsName:String, currencyName:String, unitPrice:int, maxNum:int, bagText:String, _yesFun:Function = null) : *
      {
         this.showCheck("");
         this.quantityPurchaseMode = true;
         this.quantityPurchaseMax = maxNum;
         this.quantityPurchaseUnitPrice = unitPrice;
         this.quantityPurchaseCurrency = currencyName;
         this.quantityPurchaseBagText = bagText;
         this.yesFun = _yesFun;
         this.buyDefine = new GoodsDefine();
         this.buyDefine.baseNum = 1;
         this.buyDefine.num = 1;
         this.shop_mc.num_txt.text = "1";
         this.txt.visible = false;
         this.shop_mc.visible = true;
         this.shop_mc.title_txt.htmlText = "你要购买 <font color=\'#FFFF00\'>" + goodsName + "</font> 吗？";
         this.shop_mc.numCnTxt.x = -142;
         this.shop_mc.price_txt.x = 12;
         this.shop_mc.price_txt.width = 188;
         this.shop_mc.price_txt.autoSize = TextFieldAutoSize.LEFT;
         this.shop_mc.numCnTxt.visible = true;
         this.shop_mc.num_txt.visible = true;
         this.shop_mc.numBack_mc.visible = true;
         this.shop_mc.prev_btn.visible = true;
         this.shop_mc.next_btn.visible = true;
         this.shop_mc.num_txt.type = "input";
         this.fleshPrice();
      }
      
      public function show50M_unlock(fun0:Function) : *
      {
         this.m50_btn.setText("m50");
         this.m50_btn.x = this.m50DefaultX;
         this.m50_btn.y = this.m50DefaultY;
         this.yes_btn.y = 28;
         this.no_btn.y = 28;
         this.m50_btn.visible = true;
         if(this.m50_btn.pic != null)
         {
            this.m50_btn.pic.visible = true;
         }
         this.skillMaxLabel_txt.visible = false;
         this.m50fun = fun0;
      }
      
      public function fleshPrice() : *
      {
         if(this.quantityPurchaseMode)
         {
            this.fleshBuyNum();
            if(this.buyNum > this.quantityPurchaseMax)
            {
               this.buyNum = this.quantityPurchaseMax;
            }
            this.yes_btn.actived = this.buyNum >= 1 && this.buyNum <= this.quantityPurchaseMax;
            if(Game.gameData != null && Game.gameData.modFreeBuy)
            {
               this.shop_mc.price_txt.htmlText = "需要：<font color=\'#00FF00\'>免费</font>（修改器开启）";
            }
            else
            {
               this.shop_mc.price_txt.htmlText = "需要：<font color=\'#FFFF00\'>" + this.buyNum * this.quantityPurchaseUnitPrice + "</font> " + this.quantityPurchaseCurrency;
            }
            this.shop_mc.bag_txt.htmlText = this.quantityPurchaseBagText;
            return;
         }
         if(this.barterMode)
         {
            this.fleshBuyNum();
            if(this.buyNum > this.barterMax)
            {
               this.buyNum = this.barterMax;
            }
            this.yes_btn.actived = this.buyNum >= 1 && this.buyNum <= this.barterMax;
            if(Game.gameData != null && Game.gameData.modFreeBuy)
            {
               this.shop_mc.price_txt.htmlText = "需要：<font color=\'#00FF00\'>免费</font>（修改器开启）";
            }
            else
            {
               this.shop_mc.price_txt.htmlText = "需要：<font color=\'#FFFF00\'>" + this.buyNum + "</font> 个" + this.barterSourceName;
            }
            this.shop_mc.bag_txt.htmlText = "当前可兑换：<font color=\'#00FF00\'>" + this.barterMax + "</font> 个　兑换后获得：<font color=\'#FFFF00\'>" + this.buyNum + "</font> 个" + this.barterTargetName;
            return;
         }
         this.fleshBuyNum();
         this.buyDefine.init();
         this.buyDefine.fleshPrice_inData(this.goodsDefine);
         trace("buyDefine.baseNum：" + this.buyDefine.baseNum);
         var nowDefine0:GoodsDefine = Game.gameData.getNowGoodsDefine();
         var freeBuyB:Boolean = Game.gameData != null && Game.gameData.modFreeBuy;
         var buyB0:Boolean = this.buyDefine.getBuyB(nowDefine0) || freeBuyB && this.buyDefine.num > 0;
         this.yes_btn.actived = buyB0;
         if(freeBuyB)
         {
            this.shop_mc.price_txt.htmlText = "需要：<font color=\'#00FF00\'>免费</font>（修改器开启）";
         }
         else
         {
            this.shop_mc.price_txt.htmlText = "需要：" + this.buyDefine.getMustText(nowDefine0);
         }
         trace("shop_mc.price_txt：" + this.shop_mc.price_txt.text);
         var bagName0:String = "目标背包";
         if(this.goodsDefine.type == "car")
         {
            bagName0 = "车库";
         }
         else if(this.goodsDefine.type == "sub" || this.goodsDefine.type == "arms")
         {
            bagName0 = "目标武器库";
         }
         var text2:String = bagName0 + "还有空位：<font color=\'#FFFF00\'>" + this.bagNum + "</font> " + "个";
         if(this.buyDefine.name == "签到")
         {
            text2 = "可补签次数：<font color=\'#FFFF00\'>" + this.buyDefine.Maxbuy + "</font> " + "次";
         }
         if(this.numberRepeatB)
         {
            if(this.bagNum < 1)
            {
               text2 += "<font color=\'#FF0000\'>（不足）</font> ";
               this.yes_btn.actived = false;
            }
         }
         else if(this.buyNum > this.bagNum)
         {
            text2 += "<font color=\'#FF0000\'>（不足）</font> ";
            this.yes_btn.actived = false;
         }
         this.shop_mc.bag_txt.htmlText = text2;
      }
      
      public function prevClick(e:*) : *
      {
         this.buyNum -= this.buyDefine.baseNum;
         this.fleshBuyNum();
         this.fleshPrice();
      }
      
      public function nextClick(e:*) : *
      {
         this.buyNum += this.buyDefine.baseNum;
         this.fleshBuyNum();
         this.fleshPrice();
      }
      
      public function priceTxtChange(e:*) : *
      {
         this.fleshPrice();
      }
      
      private function fleshBuyNum() : *
      {
         this.buyNum = int(this.shop_mc.num_txt.text);
         if(this.buyNum <= this.buyDefine.baseNum)
         {
            this.buyNum = this.buyDefine.baseNum;
         }
         if(this.shop_mc.num_txt.text == "")
         {
            this.buyNum = this.buyDefine.baseNum;
         }
         else
         {
            this.shop_mc.num_txt.text = String(this.buyNum);
         }
      }
      
      private function set buyNum(num0:int) : *
      {
         if(num0 > MAX_BUY_NUM)
         {
            num0 = MAX_BUY_NUM;
         }
         if(num0 <= 0)
         {
            this.buyDefine.num = 0;
         }
         else
         {
            this.buyDefine.num = int(num0 / this.buyDefine.baseNum) * this.buyDefine.baseNum;
         }
         if(this.buyDefine.name == "签到" && num0 > this.buyDefine.Maxbuy)
         {
            this.buyDefine.num = this.buyDefine.Maxbuy;
         }
         this.shop_mc.num_txt.text = String(this.buyDefine.num);
      }
      
      private function get buyNum() : int
      {
         return this.buyDefine.num;
      }
      
      public function showTip(str:String, _icon:int) : *
      {
         this.show(str,1,_icon);
      }

      private function showTipToast(str:String, _icon:int) : void
      {
         var text0:String = str;
         text0 = text0.replace(/^\s+|\s+$/g,"");
         text0 = text0.replace(/\r?\n/g," ");
         var prefix:String = "";
         if(_icon == 1)
         {
            prefix = "<font color=\'#39ff88\'>\u2713 </font>";
         }
         else if(_icon == 2)
         {
            prefix = "<font color=\'#ff4d4d\'>\u2715 </font>";
         }
         this.tipToastTxt.htmlText = prefix + text0;
         var tw:Number = this.tipToastTxt.width;
         var th:Number = this.tipToastTxt.height;
         var padX:Number = 16;
         var h:Number = 26;
         var totalW:Number = Math.ceil(tw + padX * 2);
         this.tipToast.graphics.clear();
         this.tipToast.graphics.beginFill(0x041524,0.88);
         this.tipToast.graphics.lineStyle(1,0x38f2ff,0.85);
         this.tipToast.graphics.drawRoundRect(-totalW / 2,0,totalW,h,h / 2,h / 2);
         this.tipToast.graphics.endFill();
         this.tipToastTxt.x = -tw / 2;
         this.tipToastTxt.y = Math.round((h - th) / 2);
         var stageW:Number = 950;
         if(this.stage != null)
         {
            stageW = this.stage.stageWidth;
         }
         var pt:Point = new Point(stageW / 2,32);
         if(this.stage != null)
         {
            pt = this.globalToLocal(pt);
         }
         this.tipToast.x = pt.x;
         this.tipToast.y = pt.y;
         TweenLite.killTweensOf(this.tipToast);
         this.tipToast.alpha = 1;
         this.tipToast.visible = true;
         TweenLite.to(this.tipToast,0.3,{
            "autoAlpha":0,
            "delay":0.9
         });
      }
      
      public function showCheck(str:String, fun1:Function = null, fun2:Function = null, _icon:int = 0) : *
      {
         this.show(str,-1,_icon,1,fun1,fun2);
         Game.SG.playSound("topDialogBox_show");
      }
      
      public function showCheck2(str:String, _btn:int = 0, fun1:Function = null, fun2:Function = null, _icon:int = 0) : *
      {
         this.show(str,-1,_icon,_btn,fun1,fun2);
         Game.SG.playSound("topDialogBox_show");
      }
      
      public function show(str:String, _hideDelay:Number = -1, _icon:int = 0, _btn:int = 0, fun1:Function = null, fun2:Function = null) : *
      {
         this.barterMode = false;
         this.quantityPurchaseMode = false;
         this.yes_btn.actived = true;
         this.txt.visible = true;
         this.shop_mc.visible = false;
         this.iconState = _icon;
         this.btnState = _btn;
         this.yesFun = fun1;
         this.noFun = fun2;
         this.txt.htmlText = str;
         this.visible = true;
         TweenLite.killTweensOf(this.mc);
         this.mc.alpha = 1;
         this.mc.visible = true;
         this.visible = true;
         this.alpha = 1;
         this.mc.y = this.baseMcY;
         this.mc.scaleX = 1;
         this.mc.scaleY = 1;
         this.mouseEnabled = true;
         this.mouseChildren = true;
         this.mc.mouseEnabled = true;
         this.mc.mouseChildren = true;
         this.fleshPosition();
         if(_hideDelay != -1)
         {
            this.hideDelay = _hideDelay;
            this.mc.visible = false;
            this.mc.mouseEnabled = false;
            this.mc.mouseChildren = false;
            this.back.visible = false;
            this.mouseEnabled = false;
            this.mouseChildren = false;
            this.showTipToast(str,_icon);
         }
         else
         {
            TweenLite.killTweensOf(this.tipToast);
            this.tipToast.visible = false;
            this.mc.visible = true;
            this.mc.y = this.baseMcY;
            this.mc.scaleX = 1;
            this.mc.scaleY = 1;
            this.mouseEnabled = true;
            this.mouseChildren = true;
            this.mc.mouseEnabled = true;
            this.mc.mouseChildren = true;
            this.mc.scaleX = 0.7;
            this.mc.scaleY = 0.7;
            this.back.visible = true;
            TweenLite.to(this.mc,0.3,{
               "scaleX":1,
               "scaleY":1,
               "ease":Back.easeOut
            });
         }
         this.input_txt.visible = false;
         this.txtBack_mc.visible = false;
         this.inputPanelBack.visible = false;
         this.input_txt.y = this.inputDefaultY;
         this.txtBack_mc.y = this.inputBackDefaultY;
         this.yes_btn.y = 45;
         this.no_btn.y = 45;
         this.m50_btn.visible = false;
         if(this.m50_btn != null)
         {
            this.m50_btn.x = this.m50DefaultX;
            this.m50_btn.y = this.m50DefaultY;
            this.m50_btn.text = "m50";
            if(this.m50_btn.pic != null)
            {
               this.m50_btn.pic.visible = true;
            }
         }
         this.skillMaxLabel_txt.visible = false;
         this.pageHint_txt.visible = false;
      }

      public function showPagedCheck2(str:String, fun1:Function = null) : *
      {
         this.showCheck2(str,2,fun1);
         this.pageHint_txt.text = "点击确定查看下一页";
         this.pageHint_txt.x = -this.pageHint_txt.width / 2;
         this.pageHint_txt.y = this.yes_btn.y + this.yes_btn.height / 2 + 6;
         this.pageHint_txt.visible = true;
         this.mc.setChildIndex(this.pageHint_txt,this.mc.numChildren - 1);
      }

      public function showFooterCheck2(str:String, footer0:String, fun1:Function = null) : *
      {
         this.showCheck2(str,2,fun1);
         this.pageHint_txt.text = footer0;
         this.pageHint_txt.x = -this.pageHint_txt.width / 2;
         this.pageHint_txt.y = this.yes_btn.y + this.yes_btn.height / 2 + 6;
         this.pageHint_txt.visible = true;
         this.mc.setChildIndex(this.pageHint_txt,this.mc.numChildren - 1);
      }
      
      public function getSelectedNum() : int
      {
         return this.buyNum;
      }
      
      public function showInputText(str:String, inputStr:String, fun1:Function = null, fun2:Function = null) : *
      {
         this.show(str,-1,0,1,fun1,fun2);
         this.inputPanelBack.visible = true;
         this.txt.y = -60;
         this.input_txt.y = this.inputDefaultY + 35;
         this.txtBack_mc.y = this.inputBackDefaultY + 35;
         this.yes_btn.y = 105;
         this.no_btn.y = 105;
         this.input_txt.restrict = null;
         this.input_txt.maxChars = 0;
         this.input_txt.text = inputStr;
         this.input_txt.visible = true;
         this.txtBack_mc.visible = true;
         if(this.input_txt.parent != null)
         {
            this.input_txt.parent.setChildIndex(this.input_txt,this.input_txt.parent.numChildren - 1);
         }
      }
      
      public function showNumberInput(str:String, inputStr:String, fun1:Function = null, fun2:Function = null, maxChars0:int = 8) : *
      {
         this.showInputText(str,inputStr,fun1,fun2);
         this.input_txt.restrict = "0-9";
         this.input_txt.maxChars = maxChars0;
      }
      
      public function showSkillNumberInput(str0:String, defaultValue:String, yesFun0:Function, maxFun0:Function, noFun0:Function = null, maxChars0:int = 3) : *
      {
         this.showNumberInput(str0,defaultValue,yesFun0,noFun0,maxChars0);
         this.txt.y = -82;
         this.txt.x = -this.txt.width / 2;
         var inputMinY0:Number = this.txt.y + this.txt.height + 10;
         var inputMaxY0:Number = 75 - this.input_txt.height;
         if(inputMinY0 > inputMaxY0)
         {
            inputMinY0 = inputMaxY0;
         }
         this.input_txt.y = inputMinY0;
         var backY0:Number = inputMinY0 + (this.inputBackDefaultY - this.inputDefaultY);
         var backMaxY0:Number = 75 - this.txtBack_mc.height;
         if(backY0 > backMaxY0)
         {
            backY0 = backMaxY0;
         }
         this.txtBack_mc.y = backY0;
         this.yes_btn.x = -195;
         this.m50_btn.x = 0;
         this.no_btn.x = 195;
         this.yes_btn.y = 105;
         this.m50_btn.y = 105;
         this.no_btn.y = 105;
         this.m50_btn.visible = true;
         this.m50_btn.actived = true;
         this.m50_btn.text = "一键最高";
         if(this.m50_btn.pic != null)
         {
            this.m50_btn.pic.visible = false;
         }
         this.skillMaxLabel_txt.text = "一键最高";
         this.skillMaxLabel_txt.x = -this.skillMaxLabel_txt.width / 2;
         this.skillMaxLabel_txt.y = -this.skillMaxLabel_txt.height / 2;
         this.skillMaxLabel_txt.visible = true;
         this.m50fun = maxFun0;
      }
      
      public function hide() : *
      {
         TweenLite.killTweensOf(this.tipToast);
         this.tipToast.visible = false;
         this.back.visible = false;
         TweenLite.to(this.mc,0.2,{
            "scaleX":0.7,
            "scaleY":0.7,
            "autoAlpha":0,
            "ease":Back.easeIn
         });
         trace("隐藏————————————————————");
      }
      
      public function hide2() : *
      {
         this.back.visible = false;
         TweenLite.to(this.mc,0.5,{
            "autoAlpha":0,
            "delay":this.hideDelay
         });
      }
      
      public function fleshPosition() : *
      {
         this.yes_btn.setText("yes");
         this.yes_btn.setBack("orange1");
         var y0:int = -15;
         if(this.btnState == 0)
         {
            y0 = 0;
            this.yes_btn.visible = false;
            this.no_btn.visible = false;
         }
         else if(this.btnState == 1)
         {
            this.yes_btn.x = -88;
            this.no_btn.x = 88;
            this.yes_btn.visible = true;
            this.no_btn.visible = true;
         }
         else if(this.btnState == 2)
         {
            this.yes_btn.x = 0;
            this.yes_btn.visible = true;
            this.no_btn.visible = false;
         }
         else if(this.btnState == 3)
         {
            this.no_btn.x = 0;
            this.yes_btn.visible = false;
            this.no_btn.visible = true;
         }
         else if(this.btnState == 4)
         {
            this.yes_btn.x = -88;
            this.no_btn.x = 88;
            this.yes_btn.visible = true;
            this.no_btn.visible = true;
            this.yes_btn.setText("pay");
            this.yes_btn.setBack("blue1");
         }
         else if(this.btnState == 5)
         {
            this.yes_btn.x = -88;
            this.no_btn.x = 88;
            this.yes_btn.visible = true;
            this.no_btn.visible = true;
            this.yes_btn.setText("gotoShop2");
         }
         if(this.iconState == 0)
         {
            this.txt.y = y0 - this.txt.height / 2;
            this.icon.visible = false;
            this.txt.x = -this.txt.width / 2;
         }
         else
         {
            this.txt.y = y0 - this.txt.height / 2;
            this.icon.y = y0;
            this.icon.x = -(this.txt.width + 10 + this.icon.width) / 2 + this.icon.width / 2 - 20;
            this.txt.x = this.icon.x + this.icon.width / 2 + 10;
            this.icon.visible = true;
            this.icon.gotoAndStop(this.iconState);
         }
      }
      
      public function click1(event:MouseEvent) : *
      {
         this.hide();
         if(this.yesFun is Function)
         {
            this.yesFun();
         }
         if(this.yes_btn.text == "pay")
         {
            Game.uiGroup.pay();
         }
      }
      
      public function click2(event:MouseEvent) : *
      {
         this.hide();
         if(this.noFun is Function)
         {
            this.noFun();
         }
      }
      
      public function click3(event:MouseEvent) : *
      {
         this.hide();
         if(this.m50fun is Function)
         {
            this.m50fun();
         }
      }
   }
}

