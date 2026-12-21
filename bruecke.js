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
 // Endless geht im Koop nur gemeinsam: der Knopf ist eine Stimme, der Server startet beide Runs.
 AKT.endlos=()=>{if(A.run.phase==='sieg')parent.send('endlos')};
 let stopped=A.pause;
 Object.defineProperty(A,'pause',{configurable:true,get(){return stopped},set(value){
  if(!!value!==!!stopped&&A.ansicht==='kampf'&&A.b?.team)parent.send('pause',{value:!!value});
  stopped=value;
 }});
 AKT.betrete=id=>{if(A.run.phase==='karte'&&GL.erreichbar(A.run).includes(id))parent.koVote(id,A.run)};
 const soloEvent=AKT.ereignis;
 AKT.ereignis=i=>{
  if(['krabbe','spiegelwrack','laichkammer','spiegelraum'].includes(A.run.d.id)&&A.run.d.erg===null)parent.koVote(String(i),A.run);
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
  // Linolschnitt: geschnittene Sterne und Platten statt Leuchtlinien
  const zack=(x,y,R,n,j,s)=>{c.beginPath();for(let k=0;k<n;k++){const w=k/n*Math.PI*2,q=R*(k%2&&j>.3?.58:1)*(1+(((k*7919+s*31)%13)/13-.5)*j*.5),px=x+Math.cos(w)*q,py=y+Math.sin(w)*q;k?c.lineTo(px,py):c.moveTo(px,py)}c.closePath()};
  const plakette=(txt,x,y,f,size)=>{c.font='400 '+size+'px GLTitel, Impact, sans-serif';c.textAlign='center';c.textBaseline='middle';const w=c.measureText(txt).width+22,h=size+12;c.fillStyle='#04141a';c.beginPath();c.moveTo(x-w/2-3,y-h/2+1);c.lineTo(x+w/2+3,y-h/2-2);c.lineTo(x+w/2+5,y+h/2+3);c.lineTo(x-w/2-1,y+h/2+4);c.closePath();c.fill();c.fillStyle=f;c.beginPath();c.moveTo(x-w/2,y-h/2+3);c.lineTo(x+w/2,y-h/2+1);c.lineTo(x+w/2+1,y+h/2);c.lineTo(x-w/2+2,y+h/2+1);c.closePath();c.fill();c.fillStyle='#04141a';c.fillText(txt,x,y+1)};
  if(age<.75||rev<1.6){
   c.save();c.globalCompositeOperation='source-over';
   if(age<.75){
    const t=age/.75,e=1-Math.pow(1-t,3);
    c.globalAlpha=t<.7?1:1-(t-.7)/.3;
    // Zwei Bänder aus Tinte treffen sich im Ziel
    for(const [i,v] of a.team.entries()){
     const mx=(v.hero.x+link.x)/2,my=(v.hero.y+link.y)/2+(i?-1:1)*45*(1-e);
     c.lineCap='round';c.beginPath();c.moveTo(v.hero.x,v.hero.y);c.quadraticCurveTo(mx,my,link.x,link.y);
     c.strokeStyle='#04141a';c.lineWidth=9;c.stroke();
     c.strokeStyle=i?'#65ead4':'#ffc23d';c.lineWidth=4;c.setLineDash([14,7]);c.lineDashOffset=-t*60;c.stroke();c.setLineDash([]);
    }
    // Druckstern in versetzten Farben
    const R=14+58*e,s=link.count;
    zack(link.x+3,link.y+4,R,18,.55,s);c.fillStyle='#04141a';c.fill();
    zack(link.x,link.y,R*.92,18,.55,s);c.fillStyle='#ffc23d';c.fill();
    zack(link.x-2,link.y-1,R*.5,12,.6,s+5);c.fillStyle='#65ead4';c.fill();
    zack(link.x,link.y,R*.2,8,.2,s+9);c.fillStyle='#dfead2';c.fill();
    plakette('Resonanz ×'+link.count,link.x,link.y-R-16-e*8,'#ffc23d',17);
   }
   if(rev<1.6){
    const h=a.team[link.saved].hero,t=rev/1.6,R=30+t*44;
    c.globalAlpha=t<.75?1:1-(t-.75)/.25;
    zack(h.x,h.y,R,18,.18,3);c.lineWidth=9;c.strokeStyle='#04141a';c.stroke();c.lineWidth=4;c.strokeStyle='#65ead4';c.stroke();
    // Lichtsplitter steigen auf
    for(let k=0;k<6;k++){const w=k/6*Math.PI*2+t*1.5,d=R+6,y0=h.y-t*24;c.fillStyle=k%2?'#65ead4':'#dfead2';c.beginPath();c.moveTo(h.x+Math.cos(w)*d,y0+Math.sin(w)*d);c.lineTo(h.x+Math.cos(w+.12)*(d+13),y0+Math.sin(w+.12)*(d+13));c.lineTo(h.x+Math.cos(w-.1)*(d+9),y0+Math.sin(w-.1)*(d+9));c.closePath();c.fill()}
    plakette('Gerettet',h.x,h.y-R-22,'#65ead4',21);
   }
   c.restore()
  }
  // Feindliche Geschosse werden bereits von der Hauptszene gezeichnet.
  scene.geschosse(Object.assign(Object.create(b),{eb:[]}),al,light);
  c.restore();
  for(let i=0;i<2;i++){
   const h=a.team[i].hero;
   c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';c.textAlign='center';c.font='400 16px GLTitel, Impact, sans-serif';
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
 css.textContent='[data-a="beenden"],[data-a="nochmal"],[data-a="hardcore"],[data-a="hauptmenue"],[data-a="aufgeben"],[data-a="titel"],[data-a="neustart"]{display:none!important}[data-stimme]{outline:3px solid #ffc23d;outline-offset:-3px}[data-stimme="partner"]{outline-color:#65ead4}';
 document.head.append(css);
 const wait=setInterval(()=>{if(A.szene&&A.ansicht){clearInterval(wait);parent.koInit()}},50);
})();
