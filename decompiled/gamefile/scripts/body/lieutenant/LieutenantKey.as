package body.lieutenant
{
   import body.skill.OneSkill;
   
   public class LieutenantKey
   {
      
      internal var BB:LieutenantBody;
      
      public function LieutenantKey(_BB:*)
      {
         super();
         this.BB = _BB;
      }
      
      public function toJump() : *
      {
         if(this.BB.mot.toLimitedAirJump(4))
         {
            Game.EG.addEffect("car","jet_effect",Game.gameSprite.effectL,this.BB.img.x,this.BB.img.y);
         }
      }
      
      public function openPlasma() : Boolean
      {
         if(this.BB == null || this.BB.die > 0 || this.BB.getPlasmaB())
         {
            return false;
         }
         var s0:OneSkill = this.BB.skill.getSkill("plasma");
         if(s0 != null && s0.getUseB())
         {
            s0.useSkill();
            this.BB.openPlasma(s0.time_t);
            return true;
         }
         return false;
      }
      
      public function speedUp() : Boolean
      {
         if(this.BB == null || this.BB.die > 0 || this.BB.getSpeedUpB())
         {
            return false;
         }
         var s0:OneSkill = this.BB.skill.getSkill("rocket");
         if(s0 != null && s0.getUseB())
         {
            s0.useSkill();
            this.BB.speedUp();
            return true;
         }
         return false;
      }
   }
}

