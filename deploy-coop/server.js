'use strict'
const http=require('node:http'),os=require('node:os'),fs=require('node:fs')
const {gzipSync}=require('node:zlib')
const {randomUUID}=require('node:crypto')
const {game,roles,weapons}=require('./core')
const slots=roles.filter(r=>r.length===3)
const allowed=new Set('camera pilot fly uavOrder prone jump spot crouch move auto fire reload weapon radio order decide support style reserve operation contingency supply watch river fieldOps'.split(' '))
const clean=(value,n)=>typeof value==='string'?value.replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim().slice(0,n):''
function createRoom(pvp=false,internet=false,options={}){
 const title=clean(options.title,32)||(pvp?'Conquest':'City defense')
 let member=0
 let invite=''
 const remote=(p,c,temp=false)=>pvp?model.remote(p.side,p.slot,c,temp):model.remote(p.slot,c,temp)
 const roster=side=>[...players.values()].filter(p=>p.side===side).map(p=>p.slot)
 const vacant=side=>{const used=new Set(roster(side));return slots.find(r=>!used.has(r))}
 let started=false
 const key=process.env.COOP_KEY||randomUUID(),probe=randomUUID(),players=new Map()
 let bursts=[],serial=0
 let round=0,model,running,progress,last=performance.now(),finished
 function reset(){
  started=false;bursts=[];model=pvp?require('./conquest')(28+round++):game(28+round++,true);progress=0;running=finished=false
  for(const p of players.values()){p.nextShot=0;p.weapon=0;p.yaw=null;p.ready=false}
 }
 reset()
 const host=()=>players.keys().next().value
 function leave(id){
  const p=players.get(id)
  if(!p)return
  remote(p,{type:'leave'})
  players.delete(id)
  if(!players.size)reset()
 }
 function advance(now){
  for(const [id,p] of players)if(now-p.last>(internet?24000:10000))leave(id)
  if(running){
   progress+=Math.min(1000,now-last)
   if(progress>=1000){
    progress-=1000;if(pvp)model.step();else model.send(0,{type:'step',fraction:0})
    if(pvp?model.ended:model.view(0).end){running=false;finished=true;progress=0}
   }
  }
  last=now
 }
 function sync(data){
  if(data.key!==key)return {error:'Invalid invite'}
  const now=performance.now()
  advance(now)
  let id=data.id
  if(data.join&&typeof data.joinId==='string'){
   id=[...players].find(([,peer])=>peer.joinId===data.joinId)?.[0]
  }
  if(data.join&&!id){
   const side=pvp&&roster(0).length>roster(1).length?1:0
   const slot=vacant(side)
   if(!slot)return {error:'Room full'}
   id=randomUUID()
   const number=++member
   players.set(id,{number,name:clean(data.name,16)||'Ranger '+number,ready:false,joinId:data.joinId,side,slot,last:now,nextShot:0,weapon:0,budget:100})
  }
  const p=players.get(id)
  if(!p)return {error:'Session expired'}
  if(!data.leave&&Number.isSafeInteger(data.seq)){
   if(p.seq===data.seq)return p.lastReply
   if(p.seq>data.seq)return {error:'Stale input'}
  }
  if(data.leave){leave(id);return {left:true}}
  p.budget=Math.min(180,p.budget+now-p.last)
  p.last=now
  if(data.round===round&&Number.isFinite(data.yaw))p.yaw=data.yaw
  const replies=[]
  if(data.round===round&&Array.isArray(data.commands))for(const c of data.commands.slice(0,40)){
   if(!c||typeof c.type!=='string')continue
   if(c.type==='ready'&&!started){p.ready=!!c.ready;continue}
   if(c.type==='name'){p.name=clean(c.name,16)||p.name;continue}
   if(c.type==='side'&&pvp&&!started){
    const who=c.member==null?p:host()===id?[...players.values()].find(x=>x.number===c.member):null
    if(!who||c.side!==1-who.side)continue
    const slot=vacant(c.side)
    if(!slot){replies.push(['side','Team full']);continue}
    remote(who,{type:'leave'})
    Object.assign(who,{slot,side:c.side,yaw:null,weapon:0,ready:false})
    break
   }
   if(c.type==='reset'&&host()===id){reset();break}
   if(c.type==='play'&&host()===id&&!finished){started=true;running=!running;continue}
   if(c.type==='river'&&(host()!==id||started)){replies.push(['river','Map locked']);continue}
   if(!allowed.has(c.type)||finished)continue
   if(!running&&['fly','move','fire','jump','prone','crouch'].includes(c.type))continue
   if(c.type==='move'||c.type==='fly'){
    if(c.dt==null&&(c.type==='fly'||c.dx||c.dy))continue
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
   const result=remote(p,{...c,fraction:progress/1000})
   if(c.type==='fire'&&['Hit','Miss','Damaged','Destroyed','Exploded','Blocked by rubble','Wounded','Target down'].includes(result)){
    const state=remote(p),from=state.pos[p.slot]
    const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw),h1=model.city.eye(from,state.crouched)+state.lift-(state.prone?.58:0)
    const range=Math.min(weapons[p.weapon].range,model.city.ray(...from,dx,dy).t,c.pitch<0?-h1/c.pitch:Infinity)
    const d=model.city.intercept(...from,dx,dy,h1,c.pitch,range)?.t??range
    bursts.push({seq:++serial,at:now,side:p.side,shooter:p.slot,weapon:p.weapon,rounds:1,from,to:[from[0]+dx*d,from[1]+dy*d],h1,h2:h1+c.pitch*d})
   }
   if(c.type==='weapon'&&result==='OK')p.weapon=c.index
   if(c.type==='pilot'||c.type!=='move'&&c.type!=='fly'&&result!=='OK')replies.push([c.type,result])
  }
  model.sample(progress/1000)
  const compact=data.compact===1&&Number.isSafeInteger(data.seq)
  const state=remote(p,null,compact)
  const targets=new Map(state.targets.map(e=>[e.id,e]))
  for(const q of players.values())if(q.side===p.side){
   if(state.loadouts[q.slot].human)state.loadouts[q.slot].yaw=q.yaw
  }else{
   const target=targets.get(100+slots.indexOf(q.slot))
   if(target)target.yaw=q.yaw
  }
  bursts=bursts.filter(b=>now-b.at<180)
  state.bursts=[]
  for(const b of bursts){
   const red=b.side!==p.side,shooter=red?100+slots.indexOf(b.shooter):b.shooter
   if(red?!targets.has(shooter):shooter===p.slot)continue
   state.bursts.push({...b,red,shooter,age:(now-b.at)/1000})
  }
  const members=[...players].map(([pid,q])=>({number:q.number,name:q.name,side:q.side,slot:q.slot,host:pid===host(),ready:q.ready}))
  const lobby={title,members,me:p.number,status:options.status?.()||''}
  const reply={state,lobby,internet,invite:options.invite?.(key)||invite,round,running,slot:p.slot,id,host:id===host(),roster:roster(p.side),started,counts:[roster(0).length,roster(1).length],fraction:progress/1000,replies}
  // Compare only with this seat's acknowledged state. Encode now so retries are immutable.
  if(compact){
   const delta=p.frame&&p.seq===data.ack&&p.round===round&&p.slot===p.previousSlot&&p.side===p.previousSide
   const frame=Object.create(null),fields=[]
   for(const [k,value] of Object.entries(state)){
    const encoded=JSON.stringify(value)
    if(encoded===undefined)continue
    frame[k]=encoded
    if(!delta||p.frame[k]!==encoded)fields.push(JSON.stringify(k)+':'+encoded)
   }
   delete reply.state
   if(delta){
    reply.base=p.seq
    reply.removed=Object.keys(p.frame).filter(k=>!(k in frame))
   }
   const lobbyText=JSON.stringify(lobby)
   if(delta&&lobbyText===p.lobbyText)delete reply.lobby
   const encoded=JSON.stringify(reply).slice(0,-1)+',"state":{'+fields.join(',')+'}}'
   Object.assign(p,{frame,lobbyText,previousSlot:p.slot,previousSide:p.side,round,seq:data.seq,lastReply:{encoded}})
   return p.lastReply
  }
  if(Number.isSafeInteger(data.seq)){p.frame=null;p.seq=data.seq;p.lastReply=reply}
  return reply
 }
 const clock=setInterval(()=>advance(performance.now()),30)
 if(options.session)return {key,sync,dispose:()=>clearInterval(clock),size:()=>players.size}
 const html=fs.readFileSync(__dirname+'/mGame.html')
 const compressed=gzipSync(html)
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  const gzip=/\bgzip\b/.test(req.headers['accept-encoding']||'')
  function respond(data,packed){
   if(gzip&&data.length>800){res.setHeader('Content-Encoding','gzip');res.end(packed||gzipSync(data,{level:1}))}
   else res.end(data)
  }
  if(internet&&req.method==='GET'&&req.url==='/ready'){
   res.setHeader('Content-Type','text/plain')
   return res.end(probe)
  }
  if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return respond(html,compressed)}
  if(options.host&&req.method==='POST'&&req.url==='/create'&&req.headers['content-type']==='application/json'){
   return options.host(req,res)
  }
  if(req.method!=='POST'||req.url!=='/sync'||req.headers['content-type']!=='application/json'){
   res.writeHead(404);return res.end()
  }
  res.setHeader('Content-Type','application/json')
  try{
   let raw=''
   for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('Size')}
   const input=JSON.parse(raw)
   const result=options.route?options.route(input,req):sync(input)
   respond(result.encoded??JSON.stringify(result))
  }catch{res.writeHead(400);res.end('{}')}
 })
 server.once('close',()=>clearInterval(clock))
 return {server,key,async connect(onStop){
  for(let attempt=1;attempt<=3;attempt++){
   const bridge=await require('./tunnel')(server.address().port,onStop)
   try{
    console.log('Checking HTTPS reachability, attempt '+attempt+' of 3...')
    await this.publish(bridge.url)
    return {invite,stop:bridge.stop}
   }catch(e){
    bridge.stop()
    if(attempt===3)throw e
    console.log('Address not ready. Creating another tunnel...')
   }
  }
 },async publish(url){
  if(!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(url))throw Error('Invalid tunnel address')
  // Avoid caching a negative DNS answer while the temporary hostname propagates.
  await new Promise(resolve=>setTimeout(resolve,20000))
  const until=Date.now()+24000
  let reason='No response'
  for(;;){
   try{
    const reply=await fetch(url+'/ready',{signal:AbortSignal.timeout(4500),redirect:'error'})
    if(reply.ok&&await reply.text()===probe)break
    reason='HTTP '+reply.status
   }catch(e){reason=e.cause?.code||e.message}
   if(Date.now()>until)throw Error('Public link did not reach this room ('+reason+'). Restart to get a new link.')
   await new Promise(resolve=>setTimeout(resolve,3000))
  }
  invite=url+'/#coop='+key
  return invite
 }}
}
module.exports=createRoom
if(require.main===module){
 const pvp=process.argv.includes('--pvp')
 const internet=process.argv.includes('--internet')
 const room=createRoom(pvp,internet),{server,key}=room
 console.log(pvp?'PvP / Conquest / 32 vs 32':'Co-op / Defense')
 const lan=!internet&&process.argv.includes('--lan')
 server.on('error',e=>{console.error(e.message);process.exit(1)})
 server.listen(internet?0:Number(process.env.MGAME_PORT||(pvp?8800:8799)),lan?'0.0.0.0':'127.0.0.1',async()=>{
  const link=ip=>'http://'+ip+':'+server.address().port+'/#coop='+key
  console.log('Open first on this PC: '+link('127.0.0.1'))
  if(internet){
   console.log('Creating a temporary internet room. Wait for the HTTPS invite...')
   try{
    const bridge=await room.connect(()=>{
     console.error('Tunnel closed. Relaunch the room for a new invite.');process.exit(1)
    })
    console.log('Send this complete link to friends: '+bridge.invite)
    process.once('SIGINT',()=>{bridge.stop();process.exit(0)})
   }catch(e){console.error(e.message);process.exit(1)}
  }
  if(lan)for(const iface of Object.values(os.networkInterfaces()).flat())
   if(!iface.internal&&iface.family==='IPv4')console.log('Invite on your trusted LAN: '+link(iface.address))
  console.log('Keep this window open. Ctrl+C stops the room.')
 })
}
