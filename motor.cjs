'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const src=read('grundlicht.html'),js=src.split('<script>')[1].split('</script>')[0],context={};
new Function('globalThis',js.slice(0,js.indexOf('/* ===== GRUNDLICHT · Figuren:')))(context);
const G=context.GL,team=require('./team.js');
const game=src.replaceAll('localStorage','sessionStorage')
 .replace('this.held(b, hx, hy);','this.held(b, hx, hy); if(b.partner) GL.duoDraw(this,b,al,G);')
 .replace('A.b = GL.kampfNeu(r);','A.b = GL.pairStart ? GL.pairStart(r) : GL.kampfNeu(r);')
 .replace('A.acc += dt * T;', 'A.acc = b.team ? Math.max(0, Math.min(24, parent.koZeit()-b.tick))*GL.DT : A.acc+dt*T;')
 .replace('n++ < 12 && !b.ende','n++ < 24 && !b.ende')
 .replace('GL.kampfEnde(r, b); mythMerken(r);','if(b.team) GL.pairEnd(r,b); else GL.kampfEnde(r,b); mythMerken(r);')
 .replace('const speichern = () => { if (A.run)', 'const speichern = () => { if(A.run && GL.koSave) GL.koSave(A.run); if (A.run)')
 .replace("function hud(dt){ const b = A.b,", "function hud(dt){ const b = A.b.team?.[GL.seat]||A.b,")
 .replace("const b = A.ansicht === 'kampf' ? A.b : null","const b = A.ansicht === 'kampf' ? (A.b?.team?.[GL.seat]||A.b) : null")
 .replace("if (document.hidden && A.ansicht === 'kampf'", "if (!A.b?.team && document.hidden && A.ansicht === 'kampf'")
 .replace("A.zeige = zeige;", "UI.koFertig=kampfFertig; A.zeige = zeige;")
 .replace('</body>','<script src="/team.js"></script><script src="/bruecke.js"></script></body>');
for(const hook of ['GL.duoDraw','GL.pairStart','GL.pairEnd','GL.koSave','UI.koFertig','parent.koZeit','GL.seat','/bruecke.js']){
 if(!game.includes(hook))throw Error('Koop-Anbindung in Source/index.html prüfen · '+hook)
}

function make(data){
 let speed,paused,session,round,heroes,save,votes,room,tick,finished,again,endl,changed=false;
 const seats=[true,true],persist=()=>{};
 function reset(){
 speed=1;paused=[false,false];session=Date.now();round=0;heroes=[null,null];save=[null,null];votes=[null,null];room=null;tick=0;finished=null;again=[false,false];endl=[false,false];
}

 reset();
 if(data)({speed,paused,session,round,heroes,save,votes,room,tick,finished,again,endl=[false,false]}=data);
 for(const run of [...save,...room?.runs||[],...room?.results||[]])if(run&&!run.version4)G.standPflegen(run);

 function act(i,m){
 if(m.session!==session||m.round!==round)return;
 if(m.type==='pause'){paused[i]=!!m.value}
 else if(m.type==='tempo'&&[1,2,4].includes(m.value)){speed=m.value}
 else if(m.type==='again'){
  again[i]=!again[i];
  if(again.every(Boolean)){reset();changed=true}
 }else if(m.type==='endlos'){
  // Endless im Koop: nach dem gemeinsamen Sieg stimmen beide zu, dann geht es mit beiden Runs eine Tiefe weiter.
  if(finished==='sieg'&&save.every(r=>r&&r.phase==='sieg')){
   endl[i]=!endl[i];
   if(endl.every(Boolean)){
    save=save.map(r=>{const x=structuredClone(r);G.endlosStart(x);return x});
    finished=null;endl=[false,false];again=[false,false];votes=[null,null];paused=[false,false];room={kind:'karte'};round++;tick=0;
   }
   changed=true;
  }
 }else if(m.type==='ready'&&!room&&Object.hasOwn(G.HELDEN,m.id)){
  heroes[i]=m.id;
  if(heroes.every(Boolean)){
   const seed=crypto.randomInt(10000000,100000000);
   save=heroes.map((h,n)=>{
    const r=G.neuerRun(h,seed);r.id=session+'-'+n;r.saatText=String(seed);r.eigen=1;
    if(n){r.rs.beute=G.hash(seed,'partner');r.rs.laden=G.hash(seed,'laden2')}
    return r;
   });
   room={kind:'start'};changed=true;
  }
 }else if(room&&save[i]){
   const run=structuredClone(save[i]);
   m.run=run;
   if(m.type==='save'){apply(run,i,m);}
  if(m.type==='save'){
   // Schon gezeigte Funde (Legendary-Auftritte) bleiben beim Client gezeigt: nur die noch offenen behalten.
   if(Number.isInteger(m.fl)&&m.fl>=0&&m.fl<100&&Array.isArray(m.run.funde))m.run.funde=m.fl?m.run.funde.slice(-m.fl):[];
   save[i]=m.run;votes[i]=null;
   if(['tot','sieg'].includes(m.run.phase))finished=m.run.phase;
  }
  const event=m.run.phase==='ereignis'&&['krabbe','spiegelwrack','laichkammer','spiegelraum'].includes(m.run.d.id)&&m.run.d.erg===null;
  if(m.type==='vote'&&((event&&['0','1'].includes(m.id))||(m.run.phase==='karte'&&G.erreichbar(m.run).includes(m.id)))){
   save[i]=m.run;votes[i]={id:m.id};
   if(seats.every(Boolean)&&votes.every(v=>v?.id===m.id)&&save[0].akt===save[1].akt){
    const pair=structuredClone(save);
    if(!pair.every(r=>event?G.ereignisWahl(r,+m.id):G.betrete(r,m.id)))throw Error('Karten stimmen nicht überein');
    if(pair[0].phase==='ereignis'&&pair[0].d.id!==pair[1].d.id){
     const valid=G.EREIGNISSE.filter(e=>pair.every(r=>!e.wenn||e.wenn(r)));
     const shared=valid.find(e=>e.id===pair[0].d.id)||valid.find(e=>e.id===pair[1].d.id)||valid[0];
     for(const r of pair){r.d.id=shared.id;r.gesehen[r.gesehen.length-1]=shared.id}
    }
    const next={kind:pair[0].phase,front:(pair[0].weg.length-1)%2};
    if(next.kind==='kampf'){
     next.runs=pair;
     const battle=team(G,structuredClone(pair),next.front,{still:true});
     G.vorspulen(battle,18000);
     if(!battle.ende)throw Error('Kampf ohne Ergebnis');
     next.duration=battle.tick;
     next.results=battle.team.map(v=>{G.kampfEnde(v.run,v);return v.run});
    }
    paused=[false,false];room=next;save=pair;round++;tick=0;votes=[null,null];changed=true;
   }
  }
 }
 persist();

}

 function apply(r,i,m){
  if(r.phase==='kampf'){
   if(!m.done)return;
   if(tick<room.duration-4)throw Error('Kampf läuft');
   Object.assign(r,structuredClone(room.results[i]));return;
  }
  if(r.phase==='belohnung'&&r.d.art==='startaug'&&typeof m.alt==='boolean')r.alternativ=m.alt;
  for(const [name,...args] of m.ops||[]){
   const local={belohnung:['nimm','neuwuerfeln','ueberspringen'],laden:['kaufe','ladenHeilen','ladenWurf','ladenSchleifen'],wrack:['wrackTauchen','wrackNimm','wrackAuf'],rast:['rasten'],ereignis:['ereignisWahl']};
   if(![...local[r.phase]||[],'tausche','verkaufe','augAusbauen','augVerschmelzen','kapselNimm'].includes(name)||['kampf','sieg','tot'].includes(r.phase))throw Error('Aktion');
   if(args.length>2||args.some(v=>!(Number.isInteger(v)&&v>=0&&v<128)&&!(typeof v==='string'&&/^[a-zA-Z0-9]{1,32}$/.test(v)&&!Object.hasOwn(Object.prototype,v))))throw Error('Argument');
   if(name==='ereignisWahl'&&['krabbe','spiegelwrack','laichkammer','spiegelraum'].includes(r.d.id))throw Error('Abstimmung');
   if(name==='tausche'||name==='verkaufe'||name==='ladenSchleifen'){
    if(args.length!==(name==='tausche'?2:1)||args.some(o=>!(/^[sk][0-9]$/.test(o)&&Number(o[1])<(o[0]==='s'?r.slots:r.kiste).length)))throw Error('Platz');
   }
   if(name==='rasten'&&!['ruhe','gebet','schmiede'].includes(args[0]))throw Error('Rast');
   if(name==='rasten'&&args[0]==='schmiede'&&!/^[sk][0-5]$/.test(args[1]))throw Error('Platz');
   if(name==='rasten'&&args[0]==='gebet'&&!Object.hasOwn(r.boons,args[1]))throw Error('Segen');
   G[name](r,...args);
  }
  if(m.leave&&['laden','rast','ereignis'].includes(r.phase)){r.phase='karte';r.d=null}
  if(r.phase!==m.phase)throw Error('Phase');
 }
 return {execute(i,m,online){
   if(m.session!==session||m.round!==round)throw Error('Veraltet');
   if(!['pause','tempo','again','ready','save','vote','endlos'].includes(m.type)||m.run||m.ops&&(!Array.isArray(m.ops)||m.ops.length>24)||m.id!==undefined&&typeof m.id!=='string')throw Error('Nachricht');
   seats[0]=online[0];seats[1]=online[1];act(i,m);return changed;
 },state:()=>({speed,paused,session,round,heroes,save,votes,room,tick,finished,again,endl})}
}
module.exports={make,src,game};
