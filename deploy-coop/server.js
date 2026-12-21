'use strict'
const http=require('node:http'),os=require('node:os'),fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {game,roles,weapons}=require('./core')
const slots=roles.filter(r=>r.length===3)
const allowed=new Set('camera prone jump spot crouch move auto fire reload weapon radio order decide support style reserve'.split(' '))
function createRoom(){
 const key=process.env.COOP_KEY||randomUUID(),players=new Map()
 let bursts=[],serial=0
 let round=0,model,running,progress,last=performance.now(),finished
 function reset(){
  bursts=[];model=game(28+round++,true);progress=0;running=finished=false
  for(const p of players.values()){p.nextShot=0;p.weapon=0;p.yaw=null}
 }
 reset()
 const host=()=>players.keys().next().value
 function leave(id){
  const p=players.get(id)
  if(!p)return
  model.remote(p.slot,{type:'leave'})
  players.delete(id)
  if(!players.size)reset()
 }
 function advance(now){
  for(const [id,p] of players)if(now-p.last>10000)leave(id)
  if(running){
   progress+=Math.min(1000,now-last)
   if(progress>=1000){
    progress-=1000;model.send(0,{type:'step',fraction:0})
    if(model.view(0).end){running=false;finished=true;progress=0}
   }
  }
  last=now
 }
 function sync(data){
  if(data.key!==key)return {error:'Invalid invite'}
  const now=performance.now()
  advance(now)
  let id=data.id
  if(data.join){
   const slot=slots.find(r=>![...players.values()].some(p=>p.slot===r))
   if(!slot)return {error:'Room full'}
   id=randomUUID()
   players.set(id,{slot,last:now,nextShot:0,weapon:0,budget:100})
  }
  const p=players.get(id)
  if(!p)return {error:'Session expired'}
  if(data.leave){leave(id);return {left:true}}
  p.budget=Math.min(180,p.budget+now-p.last)
  p.last=now
  if(data.round===round&&Number.isFinite(data.yaw))p.yaw=data.yaw
  const replies=[]
  if(data.round===round&&Array.isArray(data.commands))for(const c of data.commands.slice(0,40)){
   if(!c||typeof c.type!=='string')continue
   if(c.type==='reset'&&host()===id){reset();break}
   if(c.type==='play'&&host()===id&&!finished){running=!running;continue}
   if(!allowed.has(c.type)||finished)continue
   if(!running&&['move','fire','jump','prone','crouch'].includes(c.type))continue
   if(c.type==='move'){
    if(c.dt==null&&(c.dx||c.dy))continue
    if(c.dt!=null){
     if(!Number.isFinite(c.dt)||c.dt<=0||c.dt>.1||p.budget<=0)continue
     c.dt=Math.min(c.dt,p.budget/1000);p.budget-=c.dt*1000
    }
   }
   if(c.type==='fire'){
    if(now+30<p.nextShot)continue
    p.nextShot=Math.max(p.nextShot,now)+weapons[p.weapon].delay
   }
   delete c.key
   const result=model.remote(p.slot,{...c,fraction:progress/1000})
   if(c.type==='fire'&&['Hit','Miss','Damaged','Destroyed','Exploded','Blocked by rubble','Wounded','Target down'].includes(result)){
    const state=model.remote(p.slot),from=state.pos[p.slot]
    const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw),h1=model.city.eye(from,state.crouched)+state.lift-(state.prone?.58:0)
    const range=Math.min(weapons[p.weapon].range,model.city.ray(...from,dx,dy).t,c.pitch<0?-h1/c.pitch:Infinity)
    const d=model.city.intercept(...from,dx,dy,h1,c.pitch,range)?.t??range
    bursts.push({seq:++serial,at:now,shooter:p.slot,weapon:p.weapon,rounds:1,from,to:[from[0]+dx*d,from[1]+dy*d],h1,h2:h1+c.pitch*d})
   }
   if(c.type==='weapon'&&result==='OK')p.weapon=c.index
   if(c.type!=='move'&&result!=='OK')replies.push([c.type,result])
  }
  model.sample(progress/1000)
  const state=model.remote(p.slot)
  for(const q of players.values())if(state.loadouts[q.slot].human)state.loadouts[q.slot].yaw=q.yaw
  bursts=bursts.filter(b=>now-b.at<180)
  state.bursts=bursts.filter(b=>b.shooter!==p.slot).map(b=>({...b,age:(now-b.at)/1000}))
  return {state,round,running,slot:p.slot,id,host:id===host(),roster:[...players.values()].map(q=>q.slot),fraction:progress/1000,replies}
 }
 const html=fs.readFileSync(__dirname+'/mGame.html')
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
  if(req.method!=='POST'||req.url!=='/sync'||req.headers['content-type']!=='application/json'){
   res.writeHead(404);return res.end()
  }
  res.setHeader('Content-Type','application/json')
  try{
   let raw=''
   for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('Size')}
   res.end(JSON.stringify(sync(JSON.parse(raw))))
  }catch{res.writeHead(400);res.end('{}')}
 })
 const clock=setInterval(()=>advance(performance.now()),30)
 server.once('close',()=>clearInterval(clock))
 return {server,key}
}
module.exports=createRoom
if(require.main===module){
 const {server,key}=createRoom()
 const lan=process.argv.includes('--lan')
 server.on('error',e=>{console.error(e.message);process.exit(1)})
 server.listen(Number(process.env.MGAME_PORT||8799),lan?'0.0.0.0':'127.0.0.1',()=>{
  const link=ip=>'http://'+ip+':'+server.address().port+'/#coop='+key
  console.log('Open first on this PC: '+link('127.0.0.1'))
  if(lan)for(const iface of Object.values(os.networkInterfaces()).flat())
   if(!iface.internal&&iface.family==='IPv4')console.log('Invite on your trusted LAN: '+link(iface.address))
  console.log('Keep this window open. Ctrl+C stops the room.')
 })
}
