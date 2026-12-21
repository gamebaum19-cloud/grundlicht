'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {make,src,game}=require('./motor.cjs');
const test=process.argv.includes('--local-test')&&!process.env.RENDER;
const signing=process.env.SAVE_SECRET||(test?'local-simulation-only-secret-never-deploy':null);
if(!signing||signing.length<32||(!test&&!process.env.DATABASE_URL))throw Error('SAVE_SECRET und DATABASE_URL fehlen');
const db=test?new(require('@electric-sql/pglite').PGlite)():new(require('pg').Pool)({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:7000});
if(!test)db.on('error',()=>console.error('PostgreSQL-Verbindung unterbrochen'));
const query=(text,values=[])=>db.query(text,values);
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
// Die Schriften des Spiels für Hafen und Teamfahrt, ohne die ganze Spieldatei zu laden
const fonts=(src.match(/@font-face\{[^}]*\}/g)||[]).join('\n');
const pages=new Map([['/',read('hafen.html')],['/schrift.css',fonts],['/solo',src],['/spiel',game],['/team.js',read('team.js')],['/bruecke.js',read('bruecke.js')]]);
const play=read('fahrt.html'),live=new Map(),limits=new Map(),loads=new Map();
const key=()=>crypto.randomBytes(24).toString('hex'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const mac=x=>crypto.createHmac('sha256',signing).update(x).digest('hex');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const code=()=>crypto.randomBytes(6).toString('hex').toUpperCase();
function session(id,data){
 const l={id,data,seats:[null,null],peers:[],last:Date.now(),saved:Date.now(),queue:Promise.resolve()};
 live.set(id,l);return l;
}
async function load(id){
 if(live.has(id))return live.get(id);
 if(!loads.has(id))loads.set(id,query('SELECT payload FROM grundlicht_lobby WHERE id=$1',[id]).then(r=>{
  if(!r.rows.length)return null;
  const data=r.rows[0].payload;data.state.paused=[false,false];data.state.votes=[null,null];
  return session(id,data)
 }).finally(()=>loads.delete(id)));
 return loads.get(id);
}
function enqueue(l,fn){
 const job=l.queue.then(fn);l.queue=job.catch(()=>{});return job;
}
async function store(l){
 await query('UPDATE grundlicht_lobby SET payload=$2,updated=now() WHERE id=$1',[l.id,JSON.stringify(l.data)]);
 l.saved=Date.now();l.failure=false;
}
function emit(l,i,name,data){
 const out=l.seats[i];if(out&&!out.writableNeedDrain)out.write('event: '+name+'\ndata: '+JSON.stringify(data)+'\n\n');
}
function sync(l,i){
 const {session,round,room,save,tick,heroes,finished}=l.data.state;
 emit(l,i,'sync',{session,round,room,run:save[i],tick,heroes,finished});
}
function info(l){
 const {session,round,heroes,tick,speed,paused,save,votes,again,finished,endl=[false,false]}=l.data.state;
 for(let i=0;i<2;i++){
  const invite=i===0&&!l.data.keys[1]?l.origin+'/#'+l.id:null;
  emit(l,i,'info',{session,round,heroes,tick,speed,paused,privateGame:true,invite,code:invite?l.id:null,savedAt:l.saved,saveError:l.failure,online:l.seats.map(Boolean),votes:votes.map(v=>v?.id),phases:save.map(r=>r?.phase),again,finished,endl})
 }
}
function action(l,i,m){
 const previous=l.data.state;
 const draft=make(structuredClone(previous));const changed=draft.execute(i,m,l.seats.map(Boolean));
 l.data.state=draft.state();
 return store(l).then(()=>{if(changed){sync(l,0);sync(l,1)}info(l)},err=>{l.data.state=previous;l.failure=true;throw err});
}
async function body(req,limit){
 let raw='';req.setEncoding('utf8');
 for await(const part of req){raw+=part;if(raw.length>limit)throw Error('Größe')}
 return JSON.parse(raw);
}
function allow(id,n){
 const slot=Math.floor(Date.now()/60000),k=id+'-'+slot;
 const v=(limits.get(k)||0)+1;limits.set(k,v);return v<=n;
}
function signIn(res,l,i,token){
 const url='/r/'+l.id+'/'+(i+1)+'/';
 res.setHeader('Set-Cookie','team='+token+'; HttpOnly; SameSite=Strict; Max-Age=2592000; Path='+url+(test?'':'; Secure'));
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.end(JSON.stringify({url:url+'?p='+(i+1),recovery:l.id+'.'+(i+1)+'.'+token}));
}
async function handler(req,res){
 const fail=n=>{res.writeHead(n);res.end()};
 const host=req.headers.host||'',origin=(test?'http://':'https://')+host;
 if(!test&&process.env.RENDER_EXTERNAL_HOSTNAME&&host!==process.env.RENDER_EXTERNAL_HOSTNAME&&req.url!=='/healthz')return fail(403);
 const url=new URL(req.url,origin),p=url.pathname,get=req.method==='GET';
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'");
 if(get&&p==='/healthz')return res.end('ok');
 if(!get&&(req.method!=='POST'||req.headers.origin!==origin))return fail(403);
 const page=value=>{res.setHeader('Content-Type',(p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8');res.end(value)};
 if(get&&pages.has(p))return page(pages.get(p));
 const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();
 if(!get&&['/neu','/beitritt','/zurueck','/import'].includes(p)){
  if(!allow('entry'+ip,45)||!allow('all',600))return fail(429);
  const arg=await body(req,p==='/import'?1800000:250);
  if(p==='/neu'||p==='/import'){
   if(!allow('create'+ip,10)||live.size>=150)return fail(429);
   const id=code(),token=key(),data={keys:[hash(token),null],state:make().state()};
   if(p==='/import'){
    if(typeof arg.content!=='string'||!same(arg.signature,mac(arg.content)))return fail(400);
    data.state=JSON.parse(arg.content);data.state.paused=[false,false];data.state.again=[false,false];data.state.endl=[false,false];data.state.votes=[null,null];
   }
   await query('INSERT INTO grundlicht_lobby(id,payload) VALUES ($1,$2)',[id,JSON.stringify(data)]);
   return signIn(res,session(id,data),0,token);
  }
  if(typeof arg.code!=='string'||!/^[A-F0-9]{12}(\.[12]\.[a-f0-9]{48})?$/.test(arg.code))return fail(400);
  const [id,seat,t]=arg.code.split('.'),l=await load(id);if(!l)return fail(404);
  if(p==='/zurueck'){
   if(!t||!same(l.data.keys[seat-1],hash(t)))return fail(403);
   return signIn(res,l,seat-1,t);
  }
  return enqueue(l,async()=>{
   if(seat||l.data.keys[1])return fail(409);
   const token=key();l.data.keys[1]=hash(token);
   try{await store(l)}catch(e){l.data.keys[1]=null;throw e}
   info(l);signIn(res,l,1,token);
  });
 }
 const match=p.match(/^\/r\/([A-F0-9]{12})\/([12])\/(strom|aktion|export)?$/);
 if(!match)return fail(404);
 const [,id,seat,route]=match,i=Number(seat)-1,token=req.headers.cookie?.match(/(?:^|; )team=([a-f0-9]{48})(?:;|$)/)?.[1];
 if(!token)return fail(403);
 const l=await load(id);
 if(!l||!same(l.data.keys[i],hash(token)))return fail(403);
 l.last=Date.now();l.origin=origin;
 if(get&&!route)return page(play);
 if(get&&route==='export'){
  const content=JSON.stringify(l.data.state);res.setHeader('Content-Type','application/json');
  res.setHeader('Content-Disposition','attachment; filename="Grundlicht-'+id+'.json"');
  return res.end(JSON.stringify({content,signature:mac(content)}))
 }
 const tab=url.searchParams.get('t');
 if(!/^[-a-f0-9]{36}$/.test(tab)||url.searchParams.get('p')!==seat)return fail(400);
 if(get&&route==='strom'){
  res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
  if(l.seats[i]&&l.peers[i]!==tab)return res.end('event: besetzt\ndata: 1\n\n');
  l.seats[i]?.end();l.seats[i]=res;l.peers[i]=tab;
  res.on('close',()=>{if(l.seats[i]===res){l.seats[i]=null;l.data.state.paused[i]=false;l.data.state.votes[i]=null;l.last=Date.now();info(l)}});
  sync(l,i);info(l);return;
 }
 if(!get&&route==='aktion'&&l.seats[i]&&tab===l.peers[i]){
  if(!allow('moves'+id,550))return fail(429);
  const m=await body(req,4096);
  await enqueue(l,()=>action(l,i,m));return fail(204)
 }
 fail(403)
}
const server=http.createServer((req,res)=>handler(req,res).catch(e=>{if(!res.headersSent)res.writeHead(400);res.end();console.warn('Anfrage abgelehnt',e.code||e.name)}));
async function start(){
 await query('CREATE TABLE IF NOT EXISTS grundlicht_lobby(id text PRIMARY KEY, payload jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now())');
 server.listen(+process.env.PORT||10000,test?'127.0.0.1':'0.0.0.0',()=>console.log('Grundlicht bereit'));
 setInterval(()=>{
  for(const [id,l] of live){
   if(!l.seats.some(Boolean)){if(Date.now()-l.last>600000)live.delete(id);continue}
   const s=l.data.state;
   if(!l.seats.every(Boolean)||s.paused.some(Boolean)||!s.room?.duration||s.tick>=s.room.duration)continue;
   s.tick=Math.min(s.room.duration,s.tick+3*s.speed);
   if(Date.now()-l.saved>5000&&!l.saving){
    l.saving=true;enqueue(l,()=>store(l)).catch(()=>l.failure=true).finally(()=>l.saving=false);
   }
   info(l)
  }
 },100);
 setInterval(()=>{for(const l of live.values())if(l.seats.some(Boolean))info(l)},5000);
 setInterval(()=>limits.clear(),60000);
 process.on('SIGTERM',async()=>{server.close();await Promise.allSettled([...live.values()].filter(l=>l.seats.some(Boolean)).map(l=>enqueue(l,()=>store(l))));process.exit(0)});
}
start().catch(e=>{console.error('Datenbankverbindung prüfen',e.code);process.exit(1)});
