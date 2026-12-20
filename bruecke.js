'use strict';
(()=>{
 const u=GL.UI,{A,AKT}=u;
 let room,me;
 // Keine Übertragung in die Rangliste oder das Konto des Einzelspielers.
 u.meldeRun=()=>{};u.zahle=()=>{};

 const ops=[];let depth=0;
 for(const name of ['nimm','neuwuerfeln','ueberspringen','kaufe','ladenHeilen','ladenWurf','ladenSchleifen','wrackTauchen','wrackNimm','wrackAuf','rasten','ereignisWahl','tausche','verkaufe','augAusbauen','augVerschmelzen','kapselNimm']){
   const fn=GL[name];GL[name]=function(r,...args){
    const keep=!depth&&r===A.run;
    depth++;try{const result=fn.call(this,r,...args);if(keep&&result!==false&&result!=='voll')ops.push([name,...args]);return result}finally{depth--}
   }
 }
 GL.koSave=r=>parent.koSave(r,ops.splice(0));
 AKT.tempo=i=>parent.send('tempo',{value:+i});
 let stopped=A.pause;
 Object.defineProperty(A,'pause',{configurable:true,get(){return stopped},set(value){
  if(!!value!==!!stopped&&A.ansicht==='kampf'&&A.b?.team)parent.send('pause',{value:!!value});
  stopped=value;
 }});
 AKT.betrete=id=>{if(A.run.phase==='karte'&&GL.erreichbar(A.run).includes(id))parent.koVote(id,A.run)};
 const soloEvent=AKT.ereignis;
 AKT.ereignis=i=>{
  if(['krabbe','spiegelwrack','laichkammer'].includes(A.run.d.id)&&A.run.d.erg===null)parent.koVote(String(i),A.run);
  else soloEvent(i)
 };
 GL.pairStart=r=>{
  if(!room?.runs||r.pos!==room.runs[me].pos)return GL.kampfNeu(r);
  const runs=structuredClone(room.runs);
  const battle=teamBattle(GL,runs,room.front);
  const simulate=battle.step.bind(battle);
  // Ein Browser kann Gleitkommaeffekte anders runden. Der Server bestimmt
  // den letzten Tick und den Ausgang, auch bei einer kürzeren Animation.
  let early=false;
  battle.step=()=>{
   if(!early)simulate();
   else for(const v of battle.team){v.tick++;v.t=v.tick*GL.DT}
   if(battle.tick>=room.duration){
    battle.team.forEach((v,i)=>{
     const r=room.results[i];v.ende=r.phase==='tot'?-1:1;
     v.total=r.zuletzt.total;
    });
   }else if(battle.ende){
    early=true;for(const v of battle.team)v.ende=0;
   }
  };
  return battle;
 };
 GL.pairEnd=(r,b)=>{
  const result=room.results[me];
  if(b.tick!==room.duration||Math.abs(b.team[me].total-result.zuletzt.total)>.001)console.warn('Koop übernimmt das Serverergebnis',b.tick,room.duration);
  for(const key of Object.keys(r))delete r[key];
  Object.assign(r,structuredClone(result));
 };
 GL.duoDraw=(scene,a,al,light)=>{
  const b=a.partner,h=b.hero,c=scene.c;
  c.save();
  if(b.fa.length||b.gl.length)scene.traps(b);
  for(const f of b.br)scene.brutwesen(b,f,al);
  scene.held(b,h.x,h.y);

  const link=a.link,age=a.t-link.flash,rev=a.t-link.rescue;
  if(age<.75||rev<1.6){
   c.save();c.globalCompositeOperation='lighter';
   if(age<.75){
    const t=age/.75;
    c.globalAlpha=1-t;
    for(const [i,v] of a.team.entries()){
     c.strokeStyle=i?'#61e4cf':'#ffb737';c.lineWidth=3;
     c.beginPath();c.moveTo(v.hero.x,v.hero.y);
     c.quadraticCurveTo((v.hero.x+link.x)/2,(v.hero.y+link.y)/2+(i?-1:1)*45*(1-t),link.x,link.y);c.stroke();
    }
    c.beginPath();c.arc(link.x,link.y,10+65*t,0,Math.PI*2);c.stroke();
    c.fillStyle='#ffdb76';c.font='bold 15px GLText, sans-serif';c.textAlign='center';c.fillText('Resonanz ×'+link.count,link.x,link.y-25-t*35);
   }
   if(rev<1.6){
    const h=a.team[link.saved].hero;
    c.globalAlpha=1-rev/1.6;c.strokeStyle='#6bffce';c.lineWidth=5;
    c.beginPath();c.arc(h.x,h.y,28+rev*38,0,Math.PI*2);c.stroke();
    c.fillStyle='#b9ffdf';c.font='bold 19px GLText, sans-serif';c.textAlign='center';c.fillText('Gerettet!',h.x,h.y-60-rev*30);
   }
   c.restore()
  }
  // Feindliche Geschosse werden bereits von der Hauptszene gezeichnet.
  scene.geschosse(Object.assign(Object.create(b),{eb:[]}),al,light);
  c.restore();
  for(let i=0;i<2;i++){
   const h=a.team[i].hero;
   c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';c.textAlign='center';c.font='bold 13px GLText, sans-serif';
   c.strokeStyle='#04141a';c.lineWidth=4;c.fillStyle=i?'#77f8de':'#ffce61';
   const label=i===me?'DU':'P'+(i+1);
   c.strokeText(label,h.x,h.y+48);c.fillText(label,h.x,h.y+48);c.restore();
  }
 };
 window.koJoin=(data,index)=>{
  ops.length=0;me=index;GL.seat=me;room=data.room;
  A.run=structuredClone(data.run);A.held=A.run.held;A.pause=false;A.b=null;A.ein=null;
  u.OPT.tempo=parent.koSpeed();u.modalZu();u.entsperre();
  if(A.run.phase==='tot'||A.run.phase==='sieg')u.zeige(A.run.phase);
  else A.zurPhase();
  if(A.b?.team&&data.tick>0){
   // Beim Wiederbeitritt nur den bereits vergangenen Teil nachholen.
   GL.vorspulen(A.b,Math.min(data.tick,room.duration));
  }
 };
 const css=document.createElement('style');
 css.textContent='[data-a="beenden"],[data-a="nochmal"],[data-a="hardcore"],[data-a="endlos"],[data-a="hauptmenue"],[data-a="aufgeben"],[data-a="titel"],[data-a="neustart"]{display:none!important}[data-stimme]{outline:3px solid #ffc23d;outline-offset:-3px}[data-stimme="partner"]{outline-color:#65ead4}';
 document.head.append(css);
 const wait=setInterval(()=>{if(A.szene&&A.ansicht){clearInterval(wait);parent.koInit()}},50);
})();
