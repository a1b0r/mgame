const {weapons}=typeof module==='undefined'?arsenal:require('./arsenal')
function drone(z,t){
 const [x,y]=sites[z]
 return [x+22*Math.sin(t*.23+z),y-66,8+Math.sin(t*.32)]
}
function friendlyDrone(scan,t){
 const a=(t-scan.until)*.42
 return [scan.p[0]+24*Math.cos(a),scan.p[1]+24*Math.sin(a),26+Math.sin(a)]
}
function pulseIn(t){return (9-(t+4)%9)%9}
function droneSees(city,obscured,air,p,pose){
 const dx=p[0]-air[0],dy=p[1]-air[1]
 return pose!==2&&Math.hypot(dx,dy)<=110&&!obscured(air,p)&&
  city.ray(air[0],air[1],dx,dy,true).t>=1&&!city.screen(air,p,air[2],city.eye(p,pose===1))
}
const zones=['Depot','Square','Port'], letters='ABC', names=['North','Center','East'], sites=[[215,255],[495,345],[773,230]], styles=['Balanced','Maneuver','Defense']
const newCity=typeof module==='undefined'?makeCity:require('./city')
let city=newCity(sites)
const ray=(...args)=>city.ray(...args)
const roles=[''], kids=r=>roles.filter(x=>x&&x.slice(0,-1)===r)
for(let i of '012'){roles.push(i);for(let j of '01')roles.push(i+j,i+j+'0',i+j+'1')}
function label(r){return !r?'Company commander':r.length===1?'Platoon '+names[r]+'':(r.length===2?'Squad ':'Soldier ')+[...r].map(i=>+i+1).join('.')}
const troops=roles.filter(r=>r.length===3), copy=structuredClone, clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
function game(seed=28,coop=false,duel=null){
 const city=duel?.city||newCity(sites),ray=city.ray
 let time=0,player='',epoch=0,end='',log=[],inputs=[],pending=[],history=[],seq=0,profile=seed%3,charges=2,boost=-1,until=0
 let relief=null,body=null,crouched=false,manual=false,weapon=0,reload=0
 let lastRadio=null
 let prone=false,air=0,sprint=false,spot=null
 const energy=Object.fromEntries(troops.map(id=>[id,1]))
 const lift=()=>air>0?1.55*4*air*(.72-air)/(.72*.72):0
 const seats=new Map()
 function control(id){
  if(id===body&&manual)return {prone,crouched,lift:lift()}
  const f=seats.get(id)
  if(f?.body&&f.manual&&id!==body)return {...f,lift:f.air>0?1.55*4*f.air*(.72-f.air)/(.72*.72):0}
 }
 const offset=id=>{const f=control(id);return f?.prone?-.58:f?.lift||0}
 function stand(){prone=crouched=sprint=false;air=0}
 let mags=weapons.map(w=>w.size)
 // Only the FPS controls are private. All seats share the same world and command plan.
 function saveSeat(){return {body,manual,weapon,mags,reload,prone,crouched,air,sprint}}
 function loadSeat(f){({body,manual,weapon,mags,reload,prone,crouched,air,sprint}=f)}
 function withSeat(id,fn){
  const outer=saveSeat()
  if(!seats.has(id))seats.set(id,{...outer,mags:weapons.map(w=>w.size)})
  loadSeat(seats.get(id))
  try{return fn()}finally{seats.set(id,saveSeat());loadSeat(outer)}
 }
 function eachSeat(fn){
  if(coop){for(const id of seats.keys())withSeat(id,fn)}
  else fn()
 }
 function remote(id,c){
  if(!coop||!troops.includes(id))throw Error('Invalid seat')
  if(c?.type==='leave'){seats.delete(id);return}
  if(c&&(['step','claim'].includes(c.type)||c.type==='camera'&&c.id!==null&&c.id!==id))return 'Not authorized'
  return withSeat(id,()=>c?send(0,c):view(0))
 }
 const down=[0,0,0],tags={},sourceZone={}
 function aimedEnemy(c){
   const [x,y]=pos[body]
   const origin=city.eye([x,y],isLow(body))+offset(body)
   const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw)
   return battle.view(id=>id===body,null,body,245).targets.filter(e=>{
    const d=(e.pos[0]-x)*dx+(e.pos[1]-y)*dy
    const h=city.floorAt(e.pos)+(e.pose===2?1.32:e.pose===1?2.45:4.2)
    return d>0&&d<245&&Math.abs((e.pos[1]-y)*dx-(e.pos[0]-x)*dy)<1.5+d*.025&&
     Math.abs(origin+c.pitch*d-(h+city.floorAt(e.pos))/2)<2.4+d*.016&&
     ray(x,y,dx,dy).t>d&&!tactics.obscured([x,y],e.pos)&&!city.screen([x,y],e.pos,origin,h-.1)
   }).sort((a,b)=>city.dist([x,y],a.pos)-city.dist([x,y],b.pos))[0]
 }
 function field(c){
  if(c.type==='camera'){
   if(c.id!==null&&(!troops.includes(c.id)||!c.id.startsWith(player)))return 'Not authorized'
   body=c.id;stand();manual=false;return 'OK'
  }
  if(!body)return 'No soldier selected'
  if(!battle.health[body])return 'Down'
  const [x,y]=pos[body]
  if(c.type==='spot'){
   if(!Number.isFinite(c.yaw)||!Number.isFinite(c.pitch))return 'Error'
   const target=aimedEnemy(c)
   if(!target)return 'No contact'
   spot={p:target.pos.slice(),until:time+8,by:body}
   record(body,'Enemy spotted · '+zones[target.z])
   return 'Enemy spotted · 8 s'
  }
  if(c.type==='jump'){
   if(air>0)return 'Unavailable'
   if(isLow(body)){stand();manual=true;nav.forget(body);return 'Standing'}
   if(energy[body]<.2)return 'Unavailable'
   manual=true;nav.forget(body);air=.72;energy[body]-=.2;sprint=false
   return 'Jump'
  }
  if(c.type==='prone'){
   if(air>0)return 'Unavailable'
   prone=!prone;crouched=prone;sprint=false;manual=true;nav.forget(body)
   return prone?'Prone':'Standing'
  }
  if(c.type==='crouch'){
   if(air>0)return 'Unavailable'
   if(prone){stand();return 'Standing'}
   sprint=false
   crouched=!isLow(body);manual=true;nav.forget(body)
   return crouched?'Crouched':'Standing'
  }
  if(c.type==='move'){
   let {dx,dy}=c
   if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)>4)return 'Invalid move'
   if(c.dt!=null){
    if(!Number.isFinite(c.dt)||c.dt<=0||c.dt>.1||Math.hypot(dx,dy)>1.001)return 'Invalid move'
    air=Math.max(0,air-c.dt)
    sprint=!!c.sprint&&!crouched&&!air&&reload<=time&&energy[body]>0&&!!(dx||dy)
    energy[body]=Math.min(1,Math.max(0,energy[body]+c.dt*(sprint?-.19:air?0:.115)))
    if(!dx&&!dy)return 'OK'
    const pace=(sprint?36:c.aim?11:20)*c.dt
    dx*=pace;dy*=pace
   }
   manual=true
   nav.forget(body)
   const k=city.fraction([x,y],[x+dx,y+dy],Math.hypot(dx,dy)*(prone?.24:crouched?.55:1))
   dx*=k;dy*=k
   if(city.clear([x,y],[x+dx,y]))pos[body][0]+=dx
   if(city.clear(pos[body],[pos[body][0],y+dy]))pos[body][1]+=dy
   return 'OK'
  }
  if(c.type==='auto'){manual=false;stand();return 'OK'}
  if(c.type==='weapon'){
   if(!Number.isInteger(c.index)||!weapons[c.index])return 'Invalid weapon'
   if(weapon!==c.index){
    weapon=c.index
    reload=mags[weapon]?0:time+weapons[weapon].load
   }
   return 'OK'
  }
  const gun=weapons[weapon]
  if(c.type==='reload'){if(mags[weapon]<gun.size&&time>=reload)reload=time+gun.load;return 'OK'}
  if(!mags[weapon]||time<reload&&!gun.shell)return 'Reloading'
  if(!Number.isFinite(c.yaw)||!Number.isFinite(c.pitch))return 'Error'
  reload=--mags[weapon]?0:time+gun.load
  const z=plan.orders[body].z,[u,v,h]=drone(z,time+(Number.isFinite(c.fraction)?Math.min(1,Math.max(0,c.fraction)):0)),d=Math.hypot(u-x,v-y)
  const dx=Math.cos(c.yaw),dy=Math.sin(c.yaw),forward=dx*(u-x)+dy*(v-y)
  const result=battle.fire(body,dx,dy,c.pitch,time,gun)
  if(result){for(let i=0;i<3;i++)enemy[i]=Math.max(0,battle.strength(i)-(time<down[i]?2:0));return result}
  const eye=city.eye(pos[body],isLow(body))+offset(body),wall=ray(x,y,dx,dy)
  const debris=city.intercept(x,y,dx,dy,eye,c.pitch,Math.min(wall.t,gun.range))
  if(!duel&&enemy[z]&&(!debris||debris.t>forward)&&time>=down[z]&&d<=gun.range&&forward>0&&ray(x,y,dx,dy).t>forward&&Math.hypot(dx*(v-y)-dy*(u-x),h-eye-c.pitch*forward)<3.6){
   for(const r in tags)if(sourceZone[r]===z)delete tags[r]
   down[z]=time+13;record(body,'Drone down · '+zones[z]+' · attack −2');return 'Hit'
  }
  if(debris)return 'Blocked by rubble'
  const height=eye+c.pitch*wall.t
  if(wall.object&&wall.t<=gun.range&&height>=0&&height<=(wall.wall===7?3.2:wall.wall===6?5:14+wall.wall*3))
   return impact(wall.object,body,true)?(wall.wall===7?'Exploded':'Destroyed'):'Damaged'
  return 'Miss'
 }
 const pos={},hp=[100,100,100],power=[0,0,0],enemy=[0,0,0],seen=new Set()
 let plan={v:0,orders:{},profile}
 const record=(r,msg,to=r)=>log.push({t:time,r,msg,to})
 const nav=(typeof module==='undefined'?maneuver:require('./maneuver'))(city,sites)
 function impact(o,source,playerShot=false){
  if(!city.damage(o,time))return false
  duel?.other.destroy(o)
  const displaced=nav.destroy(o)
  if(o.kind===7)battle.explode(o,time,source,playerShot)
  record('',(o.kind===7?'Vehicle exploded':o.kind===6?'Barrier destroyed':'Building destroyed')+(o.z>=0?' · '+zones[o.z]:''))
  for(const id of displaced)if(typeof id==='string')record(id,label(id)+' changing cover')
  return true
 }
 const tactics=(typeof module==='undefined'?tacticalLayer:require('./tactics'))(city,sites,troops,pos,nav,record,duel?.smoke)
 const isLow=id=>id===body&&manual?crouched:!!nav.info(id)?.low
 const battle=(typeof module==='undefined'?combat:require('./combat'))(seed,sites,troops,pos,ray,record,label,nav,impact,city,id=>control(id)?.crouched??null,tactics,r=>plan.orders[r],offset,()=>spot,id=>tags[id]>time,duel)
 function sweep(){
  for(const r of troops){
   const f=control(r),pose=f?(f.prone?2:+f.crouched):battle.posture(r)
   const z=plan.orders[r].z
   if(tags[r]&&(!battle.health[r]||tags[r]<=time||pose===2||tactics.obscured(drone(sourceZone[r],time),pos[r])))delete tags[r]
   if(time<23||pulseIn(time)||!battle.health[r]||!enemy[z]||down[z]>time)continue
   if(droneSees(city,tactics.obscured,drone(z,time),pos[r],pose)){
    tags[r]=time+3;sourceZone[r]=z
   }
  }
 }
 function activate(r,orders,msg,p=plan.profile){
  plan={orders,v:plan.v+1,profile:p};history.push(plan);record(r,msg+' · v'+plan.v)
 }
 function deploy(r,z,o,p){
  // Each commander delegates its sector, squads allocate separate positions.
  const slot=r.length===1?0:r.length===2?(+r[1]^(p===2?1:0))*2:o[r.slice(0,2)].slot+(+r[2]^(p===1?1:0))
  o[r]={z,slot}
  for(const c of kids(r))deploy(c,z,o,p)
 }
 const initial={}
 for(let r of kids(''))deploy(r,+r,initial,profile)
 activate('',initial,'Orders assigned')
 for(let r of troops)pos[r]=duel?duel.spawn(r):[sites[r[0]][0]+(initial[r].slot-1.5)*22,570+Number(r[2])*20]
 const visible=(r,id)=>id.startsWith(r)||r.startsWith(id)
 function finish(q,reason){
  pending=pending.filter(a=>a!==q);record(q.r,reason+' · '+label(q.id),q.owner);return reason
 }
 // Radio commands are always scoped to the current soldier's two-person squad.
 function radio(c){
  if(!body||!battle.health[body])return 'No active soldier'
  if(c.base!==plan.v)return 'Plan version conflict'
  if(!Number.isInteger(c.index)||c.index<0||c.index>7||!Number.isFinite(c.yaw)||!Number.isFinite(c.pitch))return 'Invalid radio command'
  const id=body.slice(0,2),z=plan.orders[id].z,index=c.index
  const p=pos[body],dx=Math.cos(c.yaw),dy=Math.sin(c.yaw)
  const eye=city.eye(p,isLow(body))+offset(body)
  const range=Math.max(0,Math.min(110,ray(...p,dx,dy).t-2,c.pitch<-.025?eye/-c.pitch:110))
  const hit=city.intercept(...p,dx,dy,eye,c.pitch,range)
  const at=(d,side=0)=>city.free([Math.max(3,Math.min(997,p[0]+dx*d-dy*side)),Math.max(3,Math.min(697,p[1]+dy*d+dx*side))])
  const target=aimedEnemy(c)
  const aim=target&&city.dist(p,target.pos)<=110?target.pos.slice():at(hit?.t??range)
  const q={id,z,r:player,owner:player.length===3?id:player,n:++seq,t:time,base:c.base,radio:index}
  if(index===0){q.post=aim;q.mode=1}
  if(index===1){q.focus=aim;q.drill=2;q.mode=1;q.post=p.slice()}
  if(index===2||index===6){
   const side=index===2?1:-1
   const d=city.dist(p,aim),width=Math.min(36,Math.max(14,d*.5))
   q.via=[at(d*.32,side*width)]
   q.post=at(d,side*width);q.mode=1;q.focus=aim
  }
  if(index===3)q.fire=plan.orders[id].fire===2?0:2
  if(index===4){q.post=p.slice();q.mode=1}
  if(index===7){q.mode=1;q.post=p.slice();q.drill=1;q.focus=aim}
  if(q.owner!==player&&pending.some(a=>a.id===id))return 'Request pending'
  if(!manual){crouched=isLow(body);manual=true;nav.forget(body)}
  if(q.owner===player)return apply(q)
  pending.push(q);record(player,'Radio request · '+label(id),id)
  return 'Pending approval'
 }
 function apply(q){
  if(q.base!==plan.v)return finish(q,'Plan version conflict')
  const o=copy(plan.orders)
  if(q.recall){
   deploy(q.recall,plan.orders[q.recall[0]].z,o,plan.profile)
   record(q.recall,label(q.recall)+' returning to platoon')
  }
  if(q.rotation)relief=q.id
  else if(q.radio==null&&relief?.startsWith(q.id))relief=null
  if(q.radio!=null){
   for(const id of [q.id,...kids(q.id)]){
    if(q.radio===3)o[id].fire=q.fire
    else o[id]={z:o[id].z,slot:o[id].slot,post:q.post?.slice(),radio:q.radio}
   }
   if(q.radio!==3)tactics.assign(o,q,time)
   const name=['Move and hold','Suppress','Flank right',q.fire?'Hold fire':'Fire at will','Regroup','Auto','Flank left','Ambush'][q.radio]
   activate(q.r,o,label(q.id)+' · '+name)
   lastRadio={version:plan.v,id:q.id,index:q.radio,open:q.radio===3&&!q.fire}
  }else{
   if(q.slot!=null)o[q.id].slot=q.slot
   else deploy(q.id,q.z,o,plan.profile)
   if(q.slot==null)tactics.assign(o,q,time)
   const extra=q.slot!=null?' / pos. '+(q.slot+1):[q.drill?['','ambush','suppress','bounding'][q.drill]:'',q.via?.length?'waypoints '+q.via.length:'',q.mode?['','hold','left','right'][q.mode]:'',q.fire===2?'hold fire':q.fire===1?'close range':'',q.delay?'+'+q.delay+' s':''].filter(Boolean).map(v=>' · '+v).join('')
   activate(q.r,o,label(q.id)+' → '+zones[q.z]+extra)
  }
  pending=pending.filter(a=>a!==q)
  for(const a of [...pending])finish(a,'Plan version conflict')
  return 'Accepted'
 }
 function command(r,c,rotation=false){
  if(c.type==='support')return tactics.support(c,r,time,body,plan.orders)
  if(c.type==='decide'){
   const q=pending.find(q=>q.n===c.n)
   if(!q||q.owner!==r)return 'Not authorized'
   return c.ok?apply(q):finish(q,'Rejected')
  }
  if(c.type==='style'){
   if(r!==''||!Number.isInteger(c.p)||!styles[c.p])return 'Not authorized'
   activate('',plan.orders,'Doctrine '+styles[c.p]+'',c.p)
   for(const a of [...pending])finish(a,'Plan version conflict')
   return 'Accepted'
  }
  const {id,z,slot,base}=c
  if(!Number.isInteger(z)||z<0||z>2)return 'Unknown district'
  if(c.type==='reserve'){
   if(r!==''||!charges||time<until||hp[z]<=0)return 'Reserve unavailable'
   charges--;boost=z;until=time+24;record('','Reserve → '+zones[z]);return 'Accepted'
  }
  if(c.type!=='order'||!id||!roles.includes(id)||!id.startsWith(r))return 'Not authorized'
  if(base!==plan.v)return 'Plan version conflict'
  if(!tactics.validOrder(c))return 'Check route and position'
  if(r&&c.via?.some(p=>city.dist(p,sites[z])>120&&city.dist(p,sites[plan.orders[r].z])>120)&&z===plan.orders[r].z)return 'Route outside district'
  let owner=r
  if(slot!=null){
   if(id.length!==3||!Number.isInteger(slot)||slot<0||slot>5||z!==plan.orders[id].z)return 'Invalid position'
   const other=troops.find(x=>x!==id&&x[0]===id[0]&&plan.orders[x].z===z&&plan.orders[x].slot===slot)
   if(other)return 'Position occupied'
   if(r.length===3&&slot<4&&Math.floor(slot/2)!==plan.orders[r.slice(0,2)].slot/2)owner=r.slice(0,1)
   else if(r.length===3&&slot===5)owner=r.slice(0,2)
  }else if(r&&z!==plan.orders[r].z)owner=''
  else if(r===id&&r.length>1&&z!==plan.orders[id.slice(0,-1)].z)owner=r.slice(0,-1)
  const q={n:++seq,r,id,z,slot,via:copy(c.via),anchor:copy(c.anchor),focus:copy(c.focus),mode:c.mode,drill:c.drill,delay:c.delay,fire:c.fire,owner,base,t:time,rotation,recall:rotation&&relief!==id?relief:null}
  if(owner===r)return apply(q)
  if(pending.some(a=>a.id===id))return 'Request pending'
  pending.push(q);record(r,label(id)+' requests '+zones[z],owner);return 'Pending approval'
 }
 function bot(r,c,rotation=false){if(player!==r)return command(r,c,rotation)}
 bot('000',{type:'order',id:'000',slot:4,z:0,base:plan.v})
 const wave=()=>Math.min(2,Math.max(0,Math.floor((time-20)/40)))
 const target=w=>(seed+2*w)%3
 function sample(fraction){
  if(!end&&Number.isFinite(fraction))nav.sample(Math.min(1,Math.max(0,fraction)))
 }
 function tick(){
  nav.finishStep()
  time++;tactics.tick(time)
  if(spot&&spot.until<=time)spot=null
  const active=new Set(coop?[...seats.values()].map(f=>f.body).filter(Boolean):body?[body]:[])
  for(const id of troops)if(!active.has(id))energy[id]=Math.min(1,energy[id]+.115)
  eachSeat(()=>{if(time===reload){
   const gun=weapons[weapon]
   mags[weapon]=gun.shell?mags[weapon]+1:gun.size
   reload=mags[weapon]<gun.size?time+gun.load:0
  }})
  const w=wave(),z=target(w),donor=(z+1)%3
  if(!duel&&[10,50,90].includes(time)){
   const a=target((time-10)/40),d=(a+1)%3
   record('','Intercept · 10 s until attack on '+zones[a]+'')
   const candidates=kids(String(d)).filter(id=>id!==player&&plan.orders[id].z!==a)
   const id=candidates.sort((x,y)=>plan.profile===2?x.localeCompare(y):y.localeCompare(x))[0]
   if(id)bot(id,{type:'order',id,z:a,base:plan.v},true)
  }
  for(const q of [...pending]){
   if(time-q.t>=10)finish(q,'Expired')
   else if(time-q.t>=2)bot(q.owner,{type:'decide',n:q.n,ok:hp[q.z]>0})
  }
  battle.recover(time);if(!duel)sweep()
  battle.advance(time,z,donor,active,hp)
  eachSeat(()=>{if(body&&!battle.health[body]){manual=false;stand();energy[body]=1}})
  power.fill(0)
  for(let r of troops){
   if(!battle.health[r])continue
   const {z,slot}=plan.orders[r],a=slot*Math.PI/3+(Number(r[0])-z)*.31
   const facing=duel?.side?-1:1
   const x=sites[z][0]+(duel?(slot-1.5)*17*facing:Math.cos(a)*44)
   const y=sites[z][1]+(duel?facing*(21+12*(slot%2)):Math.sin(a)*44)
   const p=pos[r],center=sites[z]
   if(!control(r)){
    const order=plan.orders[r],phase=tactics.stage(r,order,time)
    const threat=battle.contacts.get(r)||battle.nearest(p,z),gear=active.has(r)?null:battle.profile(r)
    const close=threat&&city.dist(p,center)<94
    const pace=[34,43,30][plan.profile]
    if(gear?.task?.role==='cover'&&gear.task.action==='bound'){
     nav.hold(r,p)
    }else if(phase){
     nav.move(r,p,phase.goal||p.slice(),z,time,phase.wait?0:pace,null,false,1,battle.hurt[r])
    }else if(order.mode===1){
     const point=order.post||order.anchor||center
     const offset=order.post||order.anchor?(+r[2]*2-1)*4:Math.cos(a)*25
     const line=city.free([point[0]+offset*facing,point[1]+facing*(order.post||order.anchor?(+r[1]*2-1)*4:Math.sin(a)*25)])
     nav.move(r,p,line,z,time,close?9:pace,threat,false,1,battle.hurt[r],true,1,gear)
    }else if(order.mode>=2){
     const sign=order.mode===2?-1:1
     nav.move(r,p,[center[0]+facing*sign*35,center[1]+facing*(slot-1.5)*9],z,time,close?9:pace,threat,true,sign,battle.hurt[r],true,order.mode,gear)
    }else nav.move(r,p,[x,y],z,time,close?9:pace,threat,
      r[2]==='1'&&(r[1]==='1'||plan.profile===1),r[1]==='0'?-1:1,battle.hurt[r],true,0,gear)
   }
   if(city.dist(p,center)<=65)power[z]++
  }
  if(duel)return
  if(time<until)power[boost]+=2
  for(let i=0;i<3;i++){
   enemy[i]=battle.strength(i)
   if(time<down[i])enemy[i]=Math.max(0,enemy[i]-2)
   if(!hp[i]||!enemy[i])continue
   const diff=power[i]-enemy[i]
   hp[i]=Math.max(0,Math.min(100,hp[i]+(diff<0?diff*.93:diff*[.9,.45,1.3][plan.profile])))
   if(!hp[i])record('','District lost '+zones[i]+'')
  }
  if(hp.filter(Boolean).length<2)end='Defenses breached'
  else if(time>=140)end=hp.every(Boolean)?'All districts held':'Line held'
  if(end)record('',end)
 }
 function send(token,c){
  if(end)return end
  if(token!==epoch)return 'Control transferred'
  if(c.key!=null&&seen.has(c.key))return 'Replay'
  if(c.key!=null)seen.add(c.key)
  // The recorded fraction puts replayed shots and manual takeovers at the displayed position.
  if(c.type!=='step')sample(c.fraction)
  if(!coop)inputs.push([token,copy(c)])
  if(['camera','prone','jump','spot','crouch','move','auto','fire','reload','weapon'].includes(c.type))return field(c)
  if(c.type==='radio')return radio(c)
  if(c.type==='step'){tick();sample(c.fraction);return}
  if(c.type==='claim'&&roles.includes(c.id)){
   body=null;stand();manual=false;player=c.id;epoch++;record(player,'You → '+label(player));return 'Accepted'
  }
  const result=command(player,c)
  if(!['Accepted','Pending approval'].includes(result))record(player,result)
  return result
 }
 function view(token){
  if(token!==epoch)return null
  const allowed=id=>visible(player,id),filter=obj=>Object.fromEntries(Object.entries(obj).filter(([id])=>allowed(id)))
  const zone=player?plan.orders[player].z:null
  const intel=arr=>arr.map((x,i)=>!player||zone===i?x:null)
  const comms=body?battle.squadReport(body,time):null
  if(comms&&lastRadio?.id===body.slice(0,2)&&lastRadio.version===plan.v)comms.order=lastRadio
  const snapshot=copy({tags:filter(tags),comms,...tactics.view(allowed),damage:city.snapshot(),...battle.view(allowed,zone,body,weapons[weapon].range),body,manual,prone,air,lift:lift(),sprint,energy:energy[body]??1,spot:spot&&allowed(spot.by)?spot:null,crouched:body?isLow(body):false,weapon,mags,ammo:mags[weapon],reload,down:intel(down),time,player,epoch,end,hp,power:intel(power),enemy:intel(enemy),charges,boost,until,profile:plan.profile,v:plan.v,orders:filter(plan.orders),pos:filter(pos),pending:pending.filter(q=>allowed(q.id)||q.owner===player),log:log.filter(e=>e.r===''||allowed(e.r)||e.to===player).slice(-60),wave:time<20?0:wave()+1,warning:[10,50,90].includes(time-time%10)?target((time-time%10-10)/40):-1})
  if(coop)for(const [id,f] of seats)if(f.body){
   const gear=snapshot.loadouts[id]
   Object.assign(gear,{weapon:f.weapon,ammo:f.mags[f.weapon],reloading:f.reload>time,human:true})
   if(f.manual)gear.pose=f.prone?2:+f.crouched
   gear.lift=offset(id)+(f.prone?.58:0)
  }
  return snapshot
 }
 if(duel){
  duel.destroy=o=>nav.destroy(o)
  duel.reserve=z=>time<until&&boost===z?2:0
  duel.shots=()=>battle.shots()
  duel.arm=()=>battle.link(duel.foes=duel.other.units)
  // Live references keep movement, deaths and respawns authoritative on the owning side.
  duel.units=troops.map((r,i)=>({
   id:100+i,slot:r,
   get life(){return battle.health[r]/20},
   get pos(){return pos[r]},
   get z(){return plan.orders[r].z},
   get eye(){return battle.height(r,pos[r])},
   get mode(){return nav.info(r)?.state||'hold'},
   get gear(){
    const f=seats.get(r),n=nav.info(r),gear=battle.info(r)
    if(f?.body){
     gear.weapon=f.weapon;gear.reloading=f.reload>time;gear.lift=f.air>0?offset(r):0
     if(f.manual)gear.pose=f.prone?2:+f.crouched
    }
    return {weapon:gear.weapon,pose:gear.pose,lift:gear.lift,low:!!gear.pose,reloading:gear.reloading,protected:!!n?.protected}
   },
   hit:(n,t)=>battle.wound(r,n,t),suppress:t=>battle.suppress(r,t)
  }))
 }
 return {remote,send,view,sample,city,obscured:tactics.obscured,archive:()=>player===''?copy({seed,inputs,history,log}):null}
}
if(typeof module!=='undefined')module.exports={weapons,game,roles,drone,droneSees,pulseIn,friendlyDrone,city,sites}


