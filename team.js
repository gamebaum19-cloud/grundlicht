'use strict';
// Jede Figur hat eigene Slots, Auslöser, Geschosse und Werte. Nur die Führung
// simuliert Wellen, Gegner, Bosswechsel und Gefahren der gemeinsamen Arena.
function teamBattle(G,runs,front,options){
 const sides=runs.map(r=>G.kampfNeu(r,options)),a=sides[front],b=sides[1-front];
 a.team=sides;a.front=front;a.partner=b;
 if(b.S.flut&&(!a.S.flut||a.S.flut.h<b.S.flut.h)){
  a.S.flut=b.S.flut;a.flutT=b.flutT;
 }
 a.enc.hp*=1.78+.04*a.run.akt;
 const share=.72+.018*a.run.akt;
 // Zwei aufeinanderfolgende Treffer verschiedener Figuren teilen eine Resonanz.
 const effects=teamBattle.effects;
 const link=a.link={names:runs.map(r=>effects[r.held]),ready:0,count:0,used:runs.some(r=>r.rettungAkt===r.akt),rescue:-10,flash:-10};
 const last=new WeakMap();
 let pending=null;
 sides.forEach((v,i)=>{
  const damage=v.schaden.bind(v);
  v.schaden=(e,d,...args)=>{
   if(!e.dead&&d>0&&!v.steht&&a.t>=link.ready&&!pending){
    const prev=last.get(e);
    if(prev&&prev.i!==i&&a.t-prev.t<=1.2){
     pending={x:e.x,y:e.y};link.ready=a.t+5;last.delete(e);
    }else last.set(e,{i,t:a.t});
   }
   return damage(e,d,...args)
  };
 });
 function resonance(){
  const target=pending;pending=null;link.count++;link.flash=a.t;
  link.x=target.x;link.y=target.y;
  for(const v of sides){
   const dist=e=>Math.hypot(e.x-target.x,e.y-target.y);
   const nearby=a.en.filter(e=>!e.dead&&!e.zu&&!(e.inv>0)).sort((l,r)=>dist(l)-dist(r));
   const power=6+v.run.akt*4+Math.min(64,v.total/Math.max(3,a.t)*.13);
   switch(v.run.held){
    case 'mira':for(const e of nearby.slice(0,6)){if(!e.boss)v.bremse(e,.55,2);v.raw(e,power*.4);}break;
    case 'roko':for(const ally of sides)ally.addShield(2,.18);for(const e of nearby)if(dist(e)<90)v.raw(e,power*.55);break;
    case 'siv':for(const e of nearby.slice(0,2))v.raw(e,power*1.35);break;
    case 'ilva':for(const e of nearby.slice(0,3))v.raw(e,power*.85);break;
    case 'bram':for(const ally of sides)ally.addShield(3,.16);break;
    case 'nele':for(const dx of [-16,16])v.fish(v.S.glob,power*.36,4,target.x+dx,target.y);break;
    case 'juno':for(const e of nearby.slice(0,5))v.raw(e,power*.62);break;
    case 'tamsin':for(const e of nearby.slice(0,4))v.ignite(e,power*.84,v.S.glob);break;
    case 'kaspar':
     for(const e of nearby)if(dist(e)<145&&!e.boss)v.bremse(e,.45,2);
     v.later(.65,()=>{for(const e of a.en)if(dist(e)<155)v.raw(e,power*1.35)});
     break;
    case 'odile':if(nearby.length)v.raw(nearby.sort((l,r)=>r.hp-l.hp)[0],power*2.6);break;
    case 'fenn':if(link.count<=4)for(const ally of sides)ally.schatz=(ally.schatz||0)+2;break;
    case 'vesper':sides.slice().sort((x,y)=>x.hero.hp/x.hero.max-y.hero.hp/y.hero.max)[0].heal(4);break;
   }
  }
 }
 function rescue(){
  const down=sides.filter(v=>v.hero.hp<=0);
  if(link.used||down.length!==1)return;
  link.used=true;link.rescue=a.t;link.saved=sides.indexOf(down[0]);
  for(const v of sides){
   v.run.rettungAkt=v.run.akt;v.ende=0;v.addShield(6);
  }
  const v=down[0],h=v.hero;
  h.hp=Math.ceil(h.max*.3);
  for(let i=a.ev.length-1;i>=0;i--)if(a.ev[i].t==='tod')a.ev.splice(i,1);
  v.e('revive',h.x,h.y);
 }

 for(const key of ['en','zo','eb','enc','boss','grund','maul','steht','phase','uid','welle']){
  Object.defineProperty(b,key,{get(){return a[key]},set(v){a[key]=v},configurable:true});
 }
 for(const key of ['spawn','teilWeg','teilAuf','grundAuf','phaseWechsel'])b[key]=a[key].bind(a);
 b.ev=a.ev;
 const hurt=a.hurt.bind(a);
 a.hurt=(d,src)=>{
  if(a.ende||a.steht)return;
  hurt(d*share,src);b.hurt(d*share,src);
  if(b.ende<0)a.ende=-1;
 };
 const move=a.bewegeHeld.bind(a);
 a.hero.x=a.hero.px=-35;b.hero.x=b.hero.px=35;
 a.bewegeHeld=()=>{
  move();a.hero.x+=(-35-a.hero.x)*.028;
  const h=b.hero;
  h.px=h.x;h.py=h.y;
  h.x=a.hero.x+70;h.y=a.hero.y+6*Math.sin(a.t*2);
  h.dir=1;
 };
 const fire=a.waffen.bind(a);
 a.waffen=()=>{
  if(a.tick%2===0)fire();
  if(!a.ende){
   b.tick=a.tick;b.t=a.t;b.rage=a.rage;b.budget=420;
   const h=b.hero;
   for(const e of a.en)e.hd=Math.hypot(e.x-h.x,e.y-h.y)||1;
   const ring=b.tick%90;
   b.dps=(b.total-b.ring[ring])/3;b.ring[ring]=b.total;b.dpsMax=Math.max(b.dpsMax,b.dps);
   b.calcDyn();
   for(let i=0;i<b.tm.length;i++)if(b.tm[i].t<=b.t)b.tm.splice(i--,1)[0].f();
   if(b.t>=b.nSec){b.nSec++;for(const k of b.hk.sec)k.f(b,k.o)}
   b.tiefengabe();b.waffen();
   if(b.sp)b.spiegelbild();
   if(b.bossHilfe.length){b.verbuendete();b.platzMachen()}
   if(b.fa.length||b.gl.length)b.traps();
   b.geschosse();b.brut();
   if(b.tick%15===0)b.augTakt();
   b.maxBrut=Math.max(b.maxBrut,b.br.length);b.maxTraps=Math.max(b.maxTraps,b.fa.length);
   for(const e of a.en)e.hd=Math.hypot(e.x-a.hero.x,e.y-a.hero.y)||1;
   if(b.ende<0)a.ende=-1;
  }
  if(a.tick%2)fire();
 };
 const step=a.step.bind(a);
 a.step=()=>{b.tick=a.tick+1;b.t=b.tick*G.DT;step();
  if(a.ende<0||b.ende<0)rescue();
  if(pending&&!a.ende)resonance();
  b.ende=a.ende;b.tick=a.tick;b.t=a.t};
 return a;
}
teamBattle.effects={
  ilva:'Lichtbogen · trifft drei Ziele',
  bram:'Schutzanker · beide erhalten Schild',
  nele:'Brutpaar · zwei Leuchtfische',
  juno:'Stromnetz · bis zu fünf Blitztreffer',
  tamsin:'Glutspur · entzündet bis zu vier Gegner',
  kaspar:'Eisfalle · bremst und detoniert',
  odile:'Jagdmarke · trifft das stärkste Ziel',
  mira:'Eisfeld · bremst bis zu sechs Gegner',
  roko:'Glaswall · Schild für beide und Splitter',
  siv:'Doppelfunk · trifft zwei Gegner',
  fenn:'Bergung · Gold für beide bei Sieg',
  vesper:'Blutband · heilt den Verwundeteren'
 };
if(typeof module!=='undefined')module.exports=teamBattle;
