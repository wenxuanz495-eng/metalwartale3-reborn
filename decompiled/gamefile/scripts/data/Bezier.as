package data
{
   import flash.geom.Point;
   
   public class Bezier
   {
      
      private static var p0:Point;
      
      private static var p1:Point;
      
      private static var p2:Point;
      
      private static var step:uint;
      
      private static var ax:int;
      
      private static var ay:int;
      
      private static var bx:int;
      
      private static var by:int;
      
      private static var A:Number;
      
      private static var B:Number;
      
      private static var C:Number;
      
      private static var total_length:Number;
      
      public function Bezier()
      {
         super();
      }
      
      private static function s(t:Number) : Number
      {
         var val:Number = A * t * t + B * t + C;
         if(val <= 0 || isNaN(val))
         {
            return 0;
         }
         return Math.sqrt(val);
      }
      
      private static function L(t:Number) : Number
      {
         if(A <= 0.000001 || isNaN(A))
         {
            return NaN;
         }
         var rad:Number = C + t * (B + A * t);
         if(rad < 0 || isNaN(rad))
         {
            return NaN;
         }
         var temp1:Number = Math.sqrt(rad);
         var sqrtA:Number = Math.sqrt(A);
         var sqrtC:Number = C > 0 ? Math.sqrt(C) : 0;
         var logArg1:Number = B + 2 * sqrtA * sqrtC;
         var logArg2:Number = B + 2 * A * t + 2 * sqrtA * temp1;
         if(logArg1 <= 0 || logArg2 <= 0)
         {
            return NaN;
         }
         var temp2:Number = 2 * A * t * temp1 + B * (temp1 - sqrtC);
         var temp3:Number = Math.log(logArg1);
         var temp4:Number = Math.log(logArg2);
         var temp5:Number = 2 * sqrtA * temp2;
         var temp6:Number = (B * B - 4 * A * C) * (temp3 - temp4);
         var denom:Number = 8 * Math.pow(A,1.5);
         if(denom == 0 || isNaN(denom))
         {
            return NaN;
         }
         return (temp5 + temp6) / denom;
      }
      
      private static function InvertL(t:Number, l:Number) : Number
      {
         var t2:Number = NaN;
         var t1:Number = t;
         var iter:int = 0;
         var lt:Number = NaN;
         var st:Number = NaN;
         while(iter < 24)
         {
            lt = L(t1);
            st = s(t1);
            if(isNaN(lt) || !isFinite(lt) || isNaN(st) || st <= 0.000001)
            {
               return t;
            }
            t2 = t1 - (lt - l) / st;
            if(isNaN(t2) || !isFinite(t2))
            {
               return t;
            }
            if(Math.abs(t1 - t2) < 0.000001)
            {
               return t2;
            }
            t1 = t2;
            iter++;
         }
         return isNaN(t1) || !isFinite(t1) ? t : t1;
      }
      
      public static function init($p0:Point, $p1:Point, $p2:Point, $speed:Number) : uint
      {
         p0 = $p0;
         p1 = $p1;
         p2 = $p2;
         ax = p0.x - 2 * p1.x + p2.x;
         ay = p0.y - 2 * p1.y + p2.y;
         bx = 2 * p1.x - 2 * p0.x;
         by = 2 * p1.y - 2 * p0.y;
         A = 4 * (ax * ax + ay * ay);
         B = 4 * (ax * bx + ay * by);
         C = bx * bx + by * by;
         if($speed <= 0 || isNaN($speed))
         {
            $speed = 15;
         }
         total_length = L(1);
         if(isNaN(total_length) || !isFinite(total_length) || total_length <= 0)
         {
            var dx0:Number = p2.x - p0.x;
            var dy0:Number = p2.y - p0.y;
            total_length = Math.sqrt(dx0 * dx0 + dy0 * dy0);
         }
         if(isNaN(total_length) || !isFinite(total_length) || total_length <= 0)
         {
            step = 0;
            return 0;
         }
         var rawStep:Number = Math.floor(total_length / $speed);
         if(total_length % $speed > $speed / 2)
         {
            rawStep += 1;
         }
         if(rawStep > 200)
         {
            rawStep = 200;
         }
         step = uint(rawStep);
         return step;
      }
      
      public static function getAnchorPoint(nIndex:Number) : Array
      {
         var t:Number = NaN;
         var l:Number = NaN;
         var xx:Number = NaN;
         var yy:Number = NaN;
         var Q0:Point = null;
         var Q1:Point = null;
         var dx:Number = NaN;
         var dy:Number = NaN;
         var radians:Number = NaN;
         var degrees:Number = NaN;
         if(step > 0 && nIndex >= 0 && nIndex <= step)
         {
            t = nIndex / step;
            l = t * total_length;
            if(A > 0.000001 && !isNaN(total_length) && isFinite(total_length) && total_length > 0)
            {
               t = InvertL(t,l);
               if(isNaN(t) || !isFinite(t))
               {
                  t = nIndex / step;
               }
            }
            xx = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
            yy = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;
            Q0 = new Point((1 - t) * p0.x + t * p1.x,(1 - t) * p0.y + t * p1.y);
            Q1 = new Point((1 - t) * p1.x + t * p2.x,(1 - t) * p1.y + t * p2.y);
            dx = Q1.x - Q0.x;
            dy = Q1.y - Q0.y;
            radians = Math.atan2(dy,dx);
            degrees = radians;
            return new Array(xx,yy,degrees);
         }
         return [];
      }
   }
}

