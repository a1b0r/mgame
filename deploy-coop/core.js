const {weapons}=typeof module==='undefined'?arsenal:require('./arsenal')
function drone(z,t){
 const [x,y]=sites[z]
 return [x+22*Math.sin(t*.23+z),y-66,8+Math.sin(t*.32)]
}
function bridgeName(i){return i<3?'BR '+(i+1):'Pontoon C'+(i-2)}
function friendlyDrone(scan,t){
 if(scan.alt)return [scan.p[0],scan.p[1],scan.alt]
 const a=(t-scan.until)*.42
 const f=t-Math.floor(t),p=scan.prev?scan.p.map((v,i)=>scan.prev[i]+(v-scan.prev[i])*f):scan.p
 const radius=scan.kind==='medic'?9:24
 return [p[0]+radius*Math.cos(a),p[1]+radius*Math.sin(a),26+Math.sin(a)]
}
function pulseIn(t){return (9-(t+4)%9)%9}
function droneSees(city,obscured,air,p,pose){
 const dx=p[0]-air[0],dy=p[1]-air[1]
 return pose!==2&&Math.hypot(dx,dy)<=110&&!obscured(air,p)&&
  city.ray(air[0],air[1],dx,dy,true).t>=1&&!city.screen(air,p,air[2],city.eye(p,pose===1))
}
const zones=['Depot','Square','Port','Works','Terminal'], letters='ABCDE', names=['North','Center','East','Delta','Echo','Foxtrot','Golf','Hotel'], sites=[[215,255],[495,345],[773,230],[1080,255],[1350,315]], styles=['Balanced','Maneuver','Defense']
const newCity=typeof module==='undefined'?makeCity:require('./city')
let city=newCity(sites)
const ray=(...args)=>city.ray(...args)
function makeRoster(count){
 const roles=[''],children=new Map()
 for(let p=0;p<count/4;p++){
  const i=String(p)
  roles.push(i)
  for(const j of '01')roles.push(i+j,i+j+'0',i+j+'1')
 }
 for(const id of roles)children.set(id,roles.filter(x=>x&&x.slice(0,-1)===id))
 return {roles,kids:id=>children.get(id)||[],troops:roles.filter(r=>r.length===3)}
}
const fullRoster=makeRoster(32),legacyRoster=makeRoster(12)
const {roles,kids,troops}=fullRoster
function label(r){return !r?'Company commander':r.length===1?'Platoon '+names[r]+'':(r.length===2?'Squad ':'Soldier ')+[...r].map(i=>+i+1).join('.')}
const copy=structuredClone, clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
const depots=[[355,382],[645,382]]
function marchEstimate(o,s,city){
 const id=Object.keys(s.pos).find(k=>k.startsWith(o.id)&&s.health[k])
 if(!id)return null
 let a=s.pos[id],metres=0,wet=0,seconds=o.delay||0
 const visited=new Set()
 for(const b of [...(o.via||[]),o.anchor||sites[o.z]]){
  const path=city.route(a,b)
  if(!path.length&&city.dist(a,b)>3)return null
  let cost=0
  for(const p of path){cost+=city.travel(a,p);wet+=city.riverShare(a,p)*city.dist(a,p);metres+=city.dist(a,p);a=p}
  seconds+=Math.ceil(cost/[34,43,30][s.profile])
  const i=depots.findIndex(p=>city.dist(p,b)<1)
  if(i>=0&&!visited.has(i)&&s.stores[i].until<=s.time+seconds){seconds+=2;visited.add(i)}
 }
 return {metres:Math.round(metres),seconds,wet:Math.round(wet),bonus:4*visited.size}
}
function alignOrders(orders,s,city){
 const timings=orders.map(o=>marchEstimate(o,s,city)?.seconds)
 const target=Math.max(0,...timings.filter(Number.isFinite))
 return orders.map((o,i)=>({...o,delay:(o.delay||0)+(timings[i]==null?0:target-timings[i])}))
}
function depotState(){
 return depots.map(()=>({until:0,team:-1,progress:0,blocked:false}))
}
function updateDepots(states,teams,time){
 states.forEach((d,i)=>{
  if(d.until>time)return
  const present=teams.map(t=>t.atDepot(i))
  d.blocked=present.every(Boolean)&&present.length===2
  const team=d.blocked?-1:present.findIndex(v=>v===2)
  if(d.team!==team||team<0)d.progress=0
  d.team=team
  if(team<0||++d.progress<3)return
  teams[team].collect(i)
  d.until=time+40;d.progress=0;d.team=-1
 })
}
// Both commanders receive district totals and their own team's status only.
function chooseSupport(rows,bank){
 const choices=[]
 for(const row of rows){
  const {z,ours,theirs,wounded,marked,occupied}=row
  if(!ours&&!theirs)continue
  const gap=theirs-ours
  const add=(action,score,reason)=>choices.push({action,z,score,reason})
  if(bank.arty&&gap>0&&theirs>=2&&!occupied&&!row.warning)
   add('arty',70+gap*5,'District slipping')
  if(bank.medic&&wounded)add('medic',50+12*wounded,'Wounded allies')
  if(bank.jam&&marked)add('jam',60+10*marked,'Drone marks')
  if(bank.scan&&theirs&&(!ours||theirs>=ours||row.unknown))
   add('scan',30+Math.max(0,gap)*3,'Check district')
 }
 return choices.sort((a,b)=>b.score-a.score||a.z-b.z)[0]
}
function game(seed=28,coop=false,duel=null,size=32){
 const full=size===32
 const {roles,kids,troops}=full?fullRoster:legacyRoster
 const city=duel?.city||newCity(sites),ray=city.ray
 let time=0,player='',epoch=0,end='',log=[],inputs=[],pending=[],history=[],seq=0,profile=seed%3,charges=2,boost=-1,until=0
 let relief=null,body=null,crouched=false,manual=false,weapon=0,reload=0
 let lastRadio=null
 let watch=-1
 let supply=4,income=1,secure=sites.map(()=>false)
 const aid=sites.map(()=>0),withdrawing=new Set()
 const prices={smoke:3,scan:5,reserve:8,aid:5,bridge:3}
 const stores=duel?.stores||depotState()
 const storeTeam={
  atDepot(i){
   let present=0
   for(const id of troops){
    if(!battle.health[id]||city.dist(pos[id],depots[i])>18)continue
    present=1
    const order=plan.orders[id],p=order.via?.[tactics.cursor[id]||0]
    if(control(id)||(!withdrawing.has(id)&&!(order.start>time)&&p&&city.dist(p,depots[i])<1))return 2
   }
   return present
  },
  collect(i){
   const gain=Math.min(16-supply,4)
   supply+=gain
   record('','Cache '+(i+1)+' collected · +'+gain+' SP')
  }
 }
 if(duel)duel.storeTeam=storeTeam
 const plans=[]
 let planNumber=0
 const lockedSquads=new Set(),movedAt=new Map()
 const squads=roles.filter(id=>id.length===2)
 function protect(id){
  for(const squad of squads)if(id.startsWith(squad)||squad.startsWith(id))lockedSquads.add(squad)
 }
 const reserved=id=>plans.some(p=>p.orders.some(q=>q.id.startsWith(id)||id.startsWith(q.id)))
 function release(p,reason){
  plans.splice(plans.indexOf(p),1)
  record('', 'Plan #'+p.n+' · '+reason)
 }
 function supersede(ids){
  for(const p of [...plans])if(p.orders.some(q=>ids.some(id=>id.startsWith(q.id)||q.id.startsWith(id))))release(p,'Cancelled · unit reassigned')
 }
 function runPlan(p){
  release(p,'Launch · '+letters[p.zone]+' '+p.when)
  const result=operation('',{base:plan.v,orders:p.orders,sync:p.sync})
  if(result!=='Accepted')record('','Plan #'+p.n+' · '+result)
  return result
 }
 function logistics(held,ours=power,theirs=enemy){
  for(const p of [...plans]){
   const z=p.zone
   if(!duel&&!hp[z]){release(p,'District lost');continue}
   if(p.when!=='intercept'){
    const match=p.when==='secure'?held[z]:ours[z]<theirs[z]
    p.streak=match?p.streak+1:0
   }
  }
  secure=held
  income=1+held.filter(Boolean).length+held.slice(1).filter((v,i)=>v&&held[i]).length
  if(time%15===0&&supply<16){
   const gain=Math.min(16-supply,income)
   supply+=gain
   record('','Supply delivery +'+gain+' · '+supply+'/16')
  }
  for(const r of troops){
   if(!battle.health[r]||battle.health[r]>=100||time-battle.hurt[r]<2)continue
   if(sites.some((p,z)=>held[z]&&aid[z]>time&&city.dist(pos[r],p)<=38))
    battle.health[r]=Math.min(100,battle.health[r]+10)
  }
  assessBridges(ours,theirs)
  coordinate(ours,theirs)
  if(!duel)coordinate(theirs,ours,true)
 }
 function respond(ours,theirs){
  if(watch<0)return
  if(!duel&&!hp[watch]){watch=-1;return}
  if(charges&&time>=until&&theirs[watch]>ours[watch]){
   const z=watch;watch=-1
   command('',{type:'reserve',z})
  }
 }
 function spend(r,c){
  if(r!==''||typeof c.item!=='string'||!Object.hasOwn(prices,c.item))return 'Not authorized'
  const cost=prices[c.item],z=c.z
  if(supply<cost)return 'Not enough supply'
  if(c.item==='bridge'){
   if(!city.flood||![0,1].includes(z)||city.bridges&(1<<z))return 'Crossing unavailable'
   city.setRiver(true,city.bridges|(1<<z))
  }else if(c.item==='aid'){
   if(!Number.isInteger(z)||!secure[z])return 'Secure the district first'
   if(aid[z]>time)return 'Aid station already deployed'
   aid[z]=time+30
  }else if(c.item==='reserve'){
   if(charges>=2)return 'Reserve full'
   charges++
  }else{
   if(tactics.stock[c.item]>=(c.item==='scan'?2:3))return 'Stock full'
   tactics.stock[c.item]++
  }
  supply-=cost
  record('','Supply −'+cost+' · '+(c.item==='aid'?'Aid station · '+zones[z]:c.item==='bridge'?'Pontoon C'+(z+1):c.item+' +1'))
  return 'Accepted'
 }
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
 let seat='local'
 function withSeat(id,fn){
  const outer=saveSeat(),previousSeat=seat
  seat=id
  if(!seats.has(id))seats.set(id,{...outer,mags:weapons.map(w=>w.size)})
  loadSeat(seats.get(id))
  try{return fn()}finally{seats.set(id,saveSeat());loadSeat(outer);seat=previousSeat}
 }
 function eachSeat(fn){
  if(coop){for(const id of seats.keys())withSeat(id,fn)}
  else fn()
 }
 function remote(id,c,transient=false){
  if(!coop||!troops.includes(id))throw Error('Invalid seat')
  if(c?.type==='leave'){releaseFlight(id);seats.delete(id);return}
  if(c&&(['step','claim'].includes(c.type)||c.type==='camera'&&c.id!==null&&c.id!==id))return 'Not authorized'
  return withSeat(id,()=>c?send(0,c):view(0,transient))
 }
 const down=sites.map(()=>0),tags={},sourceZone={}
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
 function releaseFlight(owner=seat){
  for(const d of tactics.scans)if(d.pilot===owner){
   delete d.pilot;delete d.prev;opsVersion++
  }
 }
 function flightOrder(c,d){
  if(c.action==='spot'){
   const allowed=id=>visible(player,id)
   const target=battle.view(allowed,player?plan.orders[player].z:null,null).targets.find(e=>e.id===c.contact)
   if(!target||city.dist(d.p,target.pos)>=245||tactics.obscured(d.p,target.pos))return 'Contact lost'
   spot={p:target.pos.slice(),until:time+8,by:player,drone:d.id}
   opsVersion++
   record(player,'UAV contact · '+zones[target.z])
   return 'Enemy spotted · 8 s'
  }
  const {unit:id,base,index,point}=c
  let z=c.z
  if(point!==undefined){
   if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||point[0]<0||point[0]>1500||point[1]<0||point[1]>700)return 'Invalid location'
   // District is only the strategic assignment. Preserve the actual click.
   z=city.district(point)
  }
  if(!Number.isInteger(z)||!sites[z])return 'Invalid district'
  if(c.action==='arty')return fieldOps(player,{action:'arty',point:point??sites[z]})
  if(c.action!=='order'||typeof id!=='string'||id.length!==2||!roles.includes(id)||!id.startsWith(player))return 'Not authorized'
  if(!Number.isInteger(index)||index<0||index>7)return 'Invalid order'
  if(base!==plan.v)return 'Plan version conflict'
  const current=plan.orders[id]
  if(index===3)return apply({r:player,id,base,radio:3,fire:current.fire===2?0:2})
  const mode=[1,1,3,0,1,0,2,1][index],drill=index===1?2:index===7?1:0
  const home=index===4||index===5
  const anchor=!home&&point?city.nearby(point):undefined
  return command(player,{type:'order',id,z:home?current.z:z,mode,drill,base,fire:current.fire||0},false,anchor)
 }
 function controlFlight(c){
  if(player.length>1)return 'Not authorized'
  const d=tactics.scans.find(v=>v.id===c.id)
  if(!d)return 'Flight ended'
  if(c.type==='pilot'){
   if(d.pilot&&d.pilot!==seat)return 'Drone in use'
   releaseFlight()
   body=null;stand();manual=false
   d.pilot=seat;d.alt??=40;delete d.prev
   opsVersion++
   return 'OK'
  }
  if(d.pilot!==seat)return 'Not pilot'
  if(c.type==='uavOrder')return flightOrder(c,d)
  const {dx,dy,dz,dt}=c
  if(![dx,dy,dz,dt].every(Number.isFinite)||dt<=0||dt>.1||Math.hypot(dx,dy)>1.001||Math.abs(dz)>1)return 'Invalid flight'
  const limit=(v,min,max)=>Math.max(min,Math.min(max,v))
  d.p=[limit(d.p[0]+dx*dt*55,2,1498),limit(d.p[1]+dy*dt*55,2,698)]
  d.alt=limit(d.alt+dz*dt*22,36,95)
  return 'OK'
 }
 function field(c){
  if(c.type==='camera'){
   if(c.id!==null&&(!troops.includes(c.id)||!c.id.startsWith(player)))return 'Not authorized'
   releaseFlight();body=c.id;stand();manual=false;return 'OK'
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
  if(result){for(let i=0;i<sites.length;i++)enemy[i]=Math.max(0,battle.strength(i)-(time<down[i]?2:0));return result}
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
 const pos={},hp=sites.map(()=>100),power=sites.map(()=>0),enemy=sites.map(()=>0),seen=new Set()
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
 const tactics=(typeof module==='undefined'?tacticalLayer:require('./tactics'))(city,sites,troops,pos,nav,record,duel?.smoke,(p,t)=>{
  const i=depots.findIndex(a=>city.dist(a,p)<1)
  return i<0?null:stores[i].until<=t
 })
 const isLow=id=>id===body&&manual?crouched:!!nav.info(id)?.low
 const battle=(typeof module==='undefined'?combat:require('./combat'))(seed,sites,troops,pos,ray,record,label,nav,impact,city,id=>control(id)?.crouched??null,tactics,r=>plan.orders[r],offset,()=>spot,id=>tags[id]>time,duel)
 const engineers=troops.filter(id=>id.endsWith('01')),jobs=[],events=duel?.events||[]
 let autoRepair=false,artyReady=0,opsVersion=0
 const director={enabled:true,reserve:4,next:0,last:null,crew:true}
 const raiders={points:4,next:0,ready:0,flights:[]}
 const brokenSince=Array(5).fill(null)
 const hostileEffect=(kind,p)=>raiders.flights.some(d=>d.kind===kind&&city.dist(p,d.p)<=d.radius)
 const redScan=p=>hostileEffect('scan',p)&&!tactics.jammed(p)
 if(!duel)tactics.setBlock(p=>hostileEffect('jam',p))
 function announce(action,z,reason){
  director.last={action,z,reason,time}
  record('','AI · '+action+' · '+zones[z]+' · '+reason)
  opsVersion++
 }
 function coordinate(ours,theirs,red=false){
  if(time<(duel?15:40)||time>=137||(!red&&!director.enabled))return
  const desk=red?raiders:director
  if(time<desk.next)return
  const flights=red?raiders.flights:tactics.scans
  const available=kind=>!flights.some(d=>d.kind===kind)
  const funds=red?raiders.points:supply-director.reserve
  const friendly=red?battle.raiders().filter(e=>e.life).map(e=>({p:e.pos,hp:e.life*20})):
   troops.filter(id=>battle.health[id]).map(id=>({p:pos[id],hp:battle.health[id],id}))
  const rows=[]
  for(const [z,center] of sites.entries()){
   if(!duel&&!hp[z])continue
   const local=friendly.filter(a=>city.dist(a.p,center)<=94)
   const injured=local.filter(a=>a.hp<=65).sort((a,b)=>a.hp-b.hp)
   const marks=local.filter(a=>red?tactics.scanned(a.p):duel?duel.other.scanned(a.p):tags[a.id]>time)
   rows.push({z,ours:ours[z],theirs:theirs[z],wounded:injured.length,marked:marks.length,
    woundedUnit:injured[0],signal:marks[0],occupied:local.some(a=>city.dist(a.p,center)<=32),
    warning:events.some(a=>a.due>=time&&city.dist(a.p,center)<32),
    unknown:!local.length||local.every(a=>a.hp<50)})
  }
  const pick=chooseSupport(rows,{
   arty:funds>=4&&time>=(red?raiders.ready:artyReady),
   medic:funds>=3&&available('medic'),jam:funds>=3&&available('jam'),
   scan:available('scan')&&(red?funds>=5:tactics.stock.scan>1||funds>=5)
  })
  if(!pick)return
  const {action,z,reason}=pick,row=rows.find(a=>a.z===z)
  const unit=action==='medic'?row.woundedUnit:action==='jam'?row.signal:null
  const point=unit?unit.p.slice():sites[z].slice()
  if(red){
   raiders.points-=action==='scan'?5:action==='arty'?4:3
   if(action==='arty'){
    events.push({p:point,side:1,due:time+4,ai:true})
    raiders.ready=time+25
    record('','Incoming artillery · '+zones[z]+' · 4s')
   }else{
    flights.push({p:point,kind:action,until:time+18,radius:action==='scan'?94:action==='jam'?74:36})
    record('','Hostile '+action+' drone · '+zones[z])
   }
  }else{
   if(action==='scan'){
    if(tactics.stock.scan<=1&&spend('',{item:'scan'})!=='Accepted')return
    if(tactics.support({kind:'scan',point},'',time,body,plan.orders)!=='Accepted')return
   }else if(fieldOps('',{action,point})!=='Accepted')return
   if(action!=='arty'){
    const d=flights.at(-1)
    d.ai=true
    if(unit)d.follow=unit.id
   }else events.at(-1).ai=true
   announce(action,z,reason)
  }
  desk.next=time+8
 }
 function raiderTick(){
  if(duel)return
  if(time%15===0)raiders.points=Math.min(16,raiders.points+4)
  raiders.flights=raiders.flights.filter(d=>d.until>time)
  for(const e of battle.raiders()){
   if(e.life&&time%3===0&&hostileEffect('medic',e.pos))e.life=Math.min(5,e.life+1)
   if(!e.job)continue
   const j=e.job
   if(!e.life||city.intact(j.i)||!hp[e.z]){delete e.job;continue}
   j.progress=city.dist(e.pos,j.goal)<9?j.progress+1:0
   if(j.progress>=5){
    city.setRiver(true,city.bridges,city.broken&~(1<<j.i))
    record('','Enemy engineer restored '+bridgeName(j.i))
    delete e.job
   }
  }
 }
 function assessBridges(ours,theirs){
  if(!city.flood)return
  for(let i=0;i<5;i++){
   if(!(city.broken&(1<<i))){brokenSince[i]=null;continue}
   brokenSince[i]??=time
   if(time-brokenSince[i]<5||events.some(a=>a.due>=time&&city.dist(a.p,[city.crossings[i],city.riverAt(city.crossings[i])])<=32))continue
   const x=city.crossings[i],y=city.riverAt(x)
   const z=i<3?i:ours[i-3]-theirs[i-3]<=ours[i-2]-theirs[i-2]?i-3:i-2
   const crossing=troops.some(id=>battle.health[id]&&Math.abs(pos[id][0]-x)<140&&pos[id][1]>y&&sites[plan.orders[id].z][1]<y)
   if(!duel&&battle.raiders().some(e=>e.life&&e.job?.i===i))continue
   if(director.enabled&&director.crew&&!autoRepair&&!jobs.length&&(crossing||theirs[z]>=ours[z]&&theirs[z]>0)){
    if(dispatch(i,true)==='Accepted')announce('repair',z,bridgeName(i))
   }
   if(duel||time<20||time%40>=10&&time%40<20||jobs.some(j=>j.i===i))continue
   const units=battle.raiders()
   if(units.some(e=>e.job)||!hp[z]||theirs[z]<2)continue
   const goal=city.free([x,y-31])
   const actor=units.filter(e=>e.life>=3&&e.z===z).sort((a,b)=>city.dist(a.pos,goal)-city.dist(b.pos,goal))[0]
   if(actor){actor.job={i,goal,progress:0};record('','Enemy repair team · '+bridgeName(i))}
  }
 }
 function dispatch(i,automatic=false){
  if(!Number.isInteger(i)||!city.built(i)||city.intact(i))return 'No damage'
  if(jobs.some(j=>j.i===i))return 'Repair underway'
  const x=city.crossings[i],y=city.riverAt(x)
  let best=null
  for(const id of engineers){
   if(automatic&&(reserved(id)||plan.orders[id].start>time||withdrawing.has(id)))continue
   if(battle.health[id]<=35||control(id)||jobs.some(j=>j.id===id)||body===id||seats.get(id)?.body)continue
   for(const dir of [-1,1]){
    const goal=city.free([x,y+dir*31]),path=city.route(pos[id],goal)
    if(!path.length)continue
    let cost=0,last=pos[id]
    for(const p of path){cost+=city.travel(last,p);last=p}
    if(!best||best.cost>cost)best={id,i,goal,cost,progress:0}
   }
  }
  if(!best)return 'No engineer available'
  jobs.push(best);opsVersion++
  record('',label(best.id)+' · Engineer → '+bridgeName(i))
  return 'Accepted'
 }
 function fieldOps(r,c){
  if(r)return 'Not authorized'
  if(c.action==='director'){
   if(typeof c.on!=='boolean'||![0,4,8].includes(c.reserve))return 'Invalid support policy'
   director.enabled=c.on;director.reserve=c.reserve;opsVersion++
   record('',c.on?'AI support · keep '+c.reserve+' SP':'Manual support')
   return 'Accepted'
  }
  if(c.action==='crew'&&city.flood){director.crew=!director.crew;autoRepair=false;opsVersion++;return 'Accepted'}
  if(c.action==='repair')return dispatch(c.i)
  if(c.action==='auto'&&city.flood&&typeof c.on==='boolean'){director.crew=false;autoRepair=c.on;opsVersion++;return 'Accepted'}
  if(c.action==='cancel'){
   const k=jobs.findIndex(j=>j.i===c.i)
   if(k<0)return 'No active job'
   jobs.splice(k,1);director.crew=false;autoRepair=false;opsVersion++;return 'Accepted'
  }
  const p=c.point
  if(['arty','medic','jam','move'].includes(c.action)&&(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>1500||p[1]<0||p[1]>700))return 'Invalid location'
  if(c.action==='arty'){
   if(artyReady>time)return 'Artillery cooling down'
   if(supply<4)return 'Not enough supply'
   supply-=4;artyReady=time+25
   events.push({p:p.slice(),due:time+4,side:duel?.side||0})
   record('','Artillery · 4s');opsVersion++;return 'Accepted'
  }
  if(['medic','jam'].includes(c.action)){
   if(supply<3)return 'Not enough supply'
   if(tactics.scans.some(d=>d.kind===c.action))return 'Drone already active'
   supply-=3;tactics.launch(c.action,p,time);opsVersion++
   record('',c.action==='medic'?'Medical drone launched':'Jammer launched')
   return 'Accepted'
  }
  const d=tactics.scans.find(a=>a.id===c.id)
  if(!d)return 'No active drone'
  if(d.pilot)return 'Drone in use'
  if(c.action==='move'){d.to=p.slice();delete d.follow}
  else if(c.action==='follow'&&troops.includes(c.unit)&&battle.health[c.unit]){
   d.follow=c.unit;delete d.to
  }else if(c.action==='recall')tactics.scans.splice(tactics.scans.indexOf(d),1)
  else return 'Invalid drone command'
  d.ai=false
  opsVersion++;return 'Accepted'
 }
 function resolveSupport(t){
  for(const a of events){
   if(a.due!==t||duel&&a.side!==duel.side)continue
   battle.areaEvent(a.p,t,!a.ai)
   for(const [i,x] of city.crossings.entries()){
    if(!city.intact(i)||city.dist(a.p,[x,city.riverAt(x)])>32)continue
    city.setRiver(true,city.bridges,city.broken|(1<<i))
    record('',bridgeName(i)+' destroyed')
   }
  }
  for(let i=events.length-1;i>=0;i--)if(events[i].due+2<=t)events.splice(i,1)
 }
 function workCrews(){
  for(const j of [...jobs]){
   const {i,id,goal}=j
   if(city.intact(i)||!battle.health[id]||control(id)||body===id||seats.get(id)?.body||withdrawing.has(id)){
    jobs.splice(jobs.indexOf(j),1);opsVersion++;continue
   }
   j.progress=city.dist(pos[id],goal)<9?j.progress+1:0
   if(j.progress>=5){
    city.setRiver(true,city.bridges,city.broken&~(1<<i))
    jobs.splice(jobs.indexOf(j),1);record('',bridgeName(i)+' restored');opsVersion++
   }
  }
  if(autoRepair)for(let i=0;i<5;i++)if(city.broken&(1<<i))dispatch(i)
 }
 function sweep(){
  for(const r of troops){
   const f=control(r),pose=f?(f.prone?2:+f.crouched):battle.posture(r)
   const z=plan.orders[r].z
   if(tactics.jammed(pos[r])){delete tags[r];continue}
   if(tags[r]&&(!battle.health[r]||tags[r]<=time||pose===2||tactics.obscured(drone(sourceZone[r],time),pos[r])))delete tags[r]
   if(redScan(pos[r])){tags[r]=time+2;sourceZone[r]=z}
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
 for(const r of kids(''))deploy(r,+r%sites.length,initial,profile)
 for(const id of squads)deploy(id,city.home(id,full),initial,profile)
 activate('',initial,'Orders assigned')
 for(let r of troops)pos[r]=duel?duel.spawn(r):full?city.startAt(r):[sites[initial[r].z][0]+(initial[r].slot-1.5)*22,570+Number(r[2])*20]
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
  const at=(d,side=0)=>city.free([Math.max(3,Math.min(1497,p[0]+dx*d-dy*side)),Math.max(3,Math.min(697,p[1]+dy*d+dx*side))])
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
  if(!q.rotation&&plan.v>1)protect(q.id)
  if(q.radio!==3&&q.slot==null)supersede(q.recall?[q.id,q.recall]:[q.id])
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
 // Validate every order before mutating navigation or publishing the new plan.
 function operation(r,c){
  if(r.length>1)return 'Not authorized'
  if(c.base!==plan.v)return 'Plan version conflict'
  if(!Array.isArray(c.orders)||!c.orders.length||c.orders.length>squads.length)return 'Invalid operation'
  const ids=[],batch=[]
  for(const q of c.orders){
   if(!q||!roles.includes(q.id)||!q.id||q.id.length>2||!q.id.startsWith(r)||q.slot!=null)return 'Not authorized'
   if(!Number.isInteger(q.z)||!sites[q.z]||!tactics.validOrder(q))return 'Check route and position'
   if(r&&(q.z!==plan.orders[r].z||q.via?.some(p=>city.dist(p,sites[q.z])>120)))return 'Outside your sector'
   if(ids.some(id=>id.startsWith(q.id)||q.id.startsWith(id)))return 'Overlapping units'
   ids.push(q.id)
   const {id,z,mode,fire,drill,delay,anchor,via,focus,rally}=q
   batch.push({id,z,mode,fire,drill,delay,anchor,via,focus,rally})
  }
  if(c.when!=null){
   if(r)return 'Not authorized'
   const {when,zone}=c
   if(!Number.isInteger(zone)||!sites[zone]||!duel&&!hp[zone]||
      !['secure','pressure','intercept'].includes(when)||when==='intercept'&&(duel||time>=100))return 'Invalid trigger'
   if(ids.some(reserved))return 'Unit already committed'
   plans.push({n:++planNumber,when,zone,sync:c.sync===true,orders:copy(batch),streak:0})
   record('','Plan #'+planNumber+' armed · '+letters[zone]+' '+when)
   return 'Armed'
  }
  if(c.sync===true&&batch.length>1){
   const timed=alignOrders(batch,{pos,health:battle.health,profile:plan.profile,stores,time},city)
   batch.forEach((q,i)=>q.delay=timed[i].delay)
  }
  supersede(ids)
  const o=copy(plan.orders)
  for(const q of batch){
   protect(q.id)
   q.n=++seq
   if(relief?.startsWith(q.id))relief=null
   deploy(q.id,q.z,o,plan.profile)
   tactics.assign(o,q,time)
  }
  activate(r,o,'Operation · '+batch.map(q=>label(q.id)+' → '+letters[q.z]+(q.delay?' +'+q.delay+'s':'')).join(' / '))
  for(const request of [...pending])finish(request,'Plan version conflict')
  return 'Accepted'
 }
 function command(r,c,rotation=false,flightAnchor){
  if(c.type==='contingency'){
   if(r)return 'Not authorized'
   const p=plans.find(p=>p.n===c.n)
   if(!p)return 'Plan no longer active'
   if(c.action==='launch')return runPlan(p)
   if(c.action!=='cancel')return 'Invalid action'
   release(p,'Cancelled')
   return 'Accepted'
  }
  if(c.type==='operation')return operation(r,c)
  if(c.type==='watch'){
   if(r!=='')return 'Not authorized'
   if(!Number.isInteger(c.z)||c.z< -1||c.z>=sites.length||!duel&&c.z>=0&&!hp[c.z])return 'Unavailable'
   watch=c.z
   record('',watch<0?'Reserve on manual':'Auto reserve · '+zones[watch])
   return 'Accepted'
  }
  if(c.type==='river'){
   if(r||time||city.bridges||typeof c.on!=='boolean')return 'Map locked'
   city.setRiver(c.on)
   record('',c.on?'High water · crossings active':'Low water · free movement')
   return 'Accepted'
  }
  if(c.type==='fieldOps')return fieldOps(r,c)
  if(c.type==='supply')return spend(r,c)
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
  if(!Number.isInteger(z)||z<0||z>=sites.length)return 'Unknown district'
  if(c.type==='reserve'){
   if(r!==''||!charges||time<until||hp[z]<=0)return 'Reserve unavailable'
   if(watch===z)watch=-1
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
  const q={n:++seq,r,id,z,slot,rally:copy(c.rally),via:copy(c.via),anchor:flightAnchor??copy(c.anchor),focus:copy(c.focus),mode:c.mode,drill:c.drill,delay:c.delay,fire:c.fire,owner,base,t:time,rotation,recall:rotation&&relief!==id?relief:null}
  if(owner===r)return apply(q)
  if(pending.some(a=>a.id===id))return 'Request pending'
  pending.push(q);record(r,label(id)+' requests '+zones[z],owner);return 'Pending approval'
 }
 function bot(r,c,rotation=false){if(player!==r)return command(r,c,rotation)}
 bot('000',{type:'order',id:'000',slot:4,z:0,base:plan.v})
 const wave=()=>Math.min(2,Math.max(0,Math.floor((time-20)/40)))
 const campaigns=[seed%3]
 const target=w=>campaigns[w]??(seed%3+2*w)%sites.length
 function chooseWave(w){
  // Announce the same objective the wave will use ten seconds later.
  let best=-Infinity
  for(const [z] of sites.entries()){
   if(!hp[z])continue
   const score=(100-hp[z])/20-power[z]+(z===target(w-1)?-6:0)+(z===(seed%3+2*w)%sites.length?2:0)
   if(score>best){best=score;campaigns[w]=z}
  }
 }
 function distribute(ours,theirs,standing){
  if(time%8||time>=128||!director.enabled||pending.length||(!duel&&time<24))return
  const assigned=sites.map(()=>0)
  for(const id of troops)if(battle.health[id])assigned[plan.orders[id].z]++
  let best=null
  for(const id of squads){
   const members=kids(id),from=plan.orders[id].z
   if(lockedSquads.has(id)||player===id||reserved(id)||time-(movedAt.get(id)??-50)<32||
    members.some(r=>control(r)||seats.get(r)?.body||body===r||jobs.some(j=>j.id===r)||withdrawing.has(r)||plan.orders[r].z!==from))continue
   const alive=members.filter(r=>battle.health[r])
   if(!alive.length)continue
   const left=assigned[from]-alive.length
   const lost=!duel&&!hp[from]
   if(!lost&&left<1&&(!duel||standing[from]<=0||theirs[from]>0))continue
   if(!lost&&left<theirs[from]&&ours[from]>=theirs[from])continue
   if(!lost&&members.some(r=>battle.health[r]&&city.dist(pos[r],sites[from])>110))continue
   for(const [z,p] of sites.entries()){
    if(z===from||!duel&&!hp[z])continue
    const pressure=theirs[z]-ours[z]
    const vacant=assigned[z]===0
    const value=(vacant?5:0)+(duel&&standing[z]<=0?3:0)+
      (pressure>=0&&theirs[z]>0?4:0)+(!duel?(100-hp[z])/25:0)-
      Math.max(0,assigned[z]-ours[z])*2-Math.max(0,assigned[z]-theirs[z])+
      (lost?12:left===0?-3:1)-city.dist(pos[alive[0]],p)/180
    if(value>1&&(!best||value>best.value))best={id,z,value,from}
   }
  }
  if(!best)return
  const {id,z,from}=best,o=copy(plan.orders)
  deploy(id,z,o,plan.profile)
  for(const r of kids(id))nav.forget(r)
  movedAt.set(id,time)
  activate('',o,'AI · '+label(id)+' · '+letters[from]+' → '+letters[z])
 }

 function sample(fraction){
  if(!end&&Number.isFinite(fraction))nav.sample(Math.min(1,Math.max(0,fraction)))
 }
 function tick(){
  nav.finishStep()
  time++;tactics.tick(time)
  if(!duel)resolveSupport(time)
  raiderTick()
  for(const d of tactics.scans){
   if(d.follow&&!battle.health[d.follow])delete d.follow
   if(d.kind==='medic')for(const id of troops)if(battle.health[id]&&city.dist(pos[id],d.p)<=d.radius)
    battle.health[id]=Math.min(100,battle.health[id]+6)
  }
  for(const p of [...plans]){
   if(p.streak>=3)runPlan(p)
   else if(p.when==='intercept'){
    if(time>=100)release(p,'No waves remaining')
    else if(time%40>=10&&time%40<20&&target(Math.floor(time/40))===p.zone)runPlan(p)
   }
  }
  if(spot&&spot.until<=time)spot=null
  const active=new Set(coop?[...seats.values()].map(f=>f.body).filter(Boolean):body?[body]:[])
  for(const id of troops)if(!active.has(id))energy[id]=Math.min(1,energy[id]+.115)
  eachSeat(()=>{if(time===reload){
   const gun=weapons[weapon]
   mags[weapon]=gun.shell?mags[weapon]+1:gun.size
   reload=mags[weapon]<gun.size?time+gun.load:0
  }})
  if(!duel&&(time===50||time===90))chooseWave((time-10)/40)
  const w=wave(),z=target(w),donor=(z+1)%sites.length
  if(!duel&&[10,50,90].includes(time)){
   const a=target((time-10)/40),d=(a+1)%3
   record('','Intercept · 10 s until attack on '+zones[a]+'')
   const candidates=(time===10?kids(String(d)):[]).filter(id=>!lockedSquads.has(id)&&plan.orders[id].z===d&&id!==player&&!reserved(id)&&!(plan.orders[id].start>=time)&&plan.orders[id].z!==a)
   const id=candidates.sort((x,y)=>plan.profile===2?x.localeCompare(y):y.localeCompare(x))[0]
   if(id)bot(id,{type:'order',id,z:a,base:plan.v},true)
  }
  for(const q of [...pending]){
   if(time-q.t>=10)finish(q,'Expired')
   else if(time-q.t>=2)bot(q.owner,{type:'decide',n:q.n,ok:hp[q.z]>0})
  }
  battle.recover(time);if(!duel)sweep()
  const busy=new Set(active)
  for(const r of troops){
   const q=plan.orders[r],life=battle.health[r]
   if(!q.rally||!life||life>=75||control(r)||q.start>time)withdrawing.delete(r)
   else if(life<=35&&!withdrawing.has(r)){
    withdrawing.add(r);nav.forget(r);record(r,label(r)+' falling back')
   }
   if(withdrawing.has(r))busy.add(r)
  }
  workCrews()
  for(const j of jobs)busy.add(j.id)
  battle.advance(time,z,donor,busy,hp)
  eachSeat(()=>{if(body&&!battle.health[body]){manual=false;stand();energy[body]=1}})
  power.fill(0)
  for(let r of troops){
   if(!battle.health[r])continue
   const {z,slot}=plan.orders[r],a=slot*Math.PI/3+(Number(r[0])-z)*.31
   const facing=duel?.side?-1:1
   const band=full&&+r[0]>=5?1:0
   const lane=full&&r.startsWith('71')&&slot<4?slot^2:slot
   const x=sites[z][0]+(duel?(lane-1.5)*17*facing:Math.cos(a)*(band?28:44))
   const y=sites[z][1]+(duel?facing*(21+12*(slot%2)-band*17):Math.sin(a)*(band?28:44))
   const p=pos[r],center=sites[z]
   const job=jobs.find(j=>j.id===r)
   const order=plan.orders[r],phase=job?null:tactics.stage(r,order,time)
   if(!control(r)){
    const threat=battle.contacts.get(r)||battle.nearest(p,z),gear=active.has(r)?null:battle.profile(r)
    const close=threat&&city.dist(p,center)<94
    const pace=[34,43,30][plan.profile]
    if(job){
     nav.move(r,p,job.goal,z,time,pace,null,false,1,battle.hurt[r])
    }else if(withdrawing.has(r)){
     const point=city.free([order.rally[0]+(+r[2]*2-1)*3,order.rally[1]+(+r[1]*2-1)*3])
     nav.move(r,p,point,z,time,15,null,false,1,battle.hurt[r])
    }else if(gear?.task?.role==='cover'&&gear.task.action==='bound'){
     nav.hold(r,p)
    }else if(phase){
     nav.move(r,p,phase.goal||p.slice(),z,time,phase.wait?0:pace,null,false,1,battle.hurt[r])
    }else if(order.mode===1){
     const point=order.post||order.anchor||center
     const offset=order.post||order.anchor?(+r[2]*2-1)*4:Math.cos(a)*25
     const line=(order.anchor?city.nearby:city.free)([point[0]+offset*facing,point[1]+facing*(order.post||order.anchor?(+r[1]*2-1)*4:Math.sin(a)*25)])
     nav.move(r,p,line,z,time,close?9:pace,threat,false,1,battle.hurt[r],true,1,gear)
    }else if(order.mode>=2){
     const sign=order.mode===2?-1:1
     const flank=order.anchor||center
     nav.move(r,p,city.nearby([flank[0]+facing*sign*35,flank[1]+facing*(slot-1.5)*9]),z,time,close?9:pace,threat,true,sign,battle.hurt[r],true,order.mode,gear)
    }else nav.move(r,p,[x,y],z,time,close?9:pace,threat,
      r[2]==='1'&&(r[1]==='1'||plan.profile===1),r[1]==='0'?-1:1,battle.hurt[r],true,0,gear)
   }
   if(city.dist(p,center)<=65)power[z]++
  }
  if(duel)return
  if(watch>=0)respond(power,sites.map((_,i)=>Math.max(0,battle.strength(i)-(time<down[i]?2:0))))
  if(time<until)power[boost]+=2
  for(let i=0;i<sites.length;i++){
   enemy[i]=battle.strength(i)
   if(time<down[i])enemy[i]=Math.max(0,enemy[i]-2)
   if(!hp[i]||!enemy[i])continue
   const diff=power[i]-enemy[i]
   hp[i]=Math.max(0,Math.min(100,hp[i]+(diff<0?diff*.64:diff*[.9,.45,1.3][plan.profile])))
   if(!hp[i])record('','District lost '+zones[i]+'')
  }
  distribute(power,enemy,hp)
  updateDepots(stores,[storeTeam],time)
  logistics(hp.map((life,i)=>life>0&&power[i]>enemy[i]&&power[i]>(time<until&&boost===i?2:0)))
  if(hp.filter(Boolean).length<3)end='Defenses breached'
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
  if(c.type==='pilot'||c.type==='fly'||c.type==='uavOrder')return controlFlight(c)
  if(['camera','prone','jump','spot','crouch','move','auto','fire','reload','weapon'].includes(c.type))return field(c)
  if(c.type==='radio')return radio(c)
  if(c.type==='step'){tick();sample(c.fraction);return}
  if(c.type==='claim'&&roles.includes(c.id)){
   releaseFlight();body=null;stand();manual=false;player=c.id;epoch++;record(player,'You → '+label(player));return 'Accepted'
  }
  const result=command(player,c)
  if(!['Accepted','Armed','Pending approval'].includes(result))record(player,result)
  return result
 }
 function view(token,transient=false){
  if(token!==epoch)return null
  const allowed=id=>visible(player,id),filter=obj=>!player?obj:Object.fromEntries(Object.entries(obj).filter(([id])=>allowed(id)))
  const zone=player?plan.orders[player].z:null
  const intel=arr=>arr.map((x,i)=>!player||zone===i?x:null)
  const comms=body?battle.squadReport(body,time):null
  if(comms&&lastRadio?.id===body.slice(0,2)&&lastRadio.version===plan.v)comms.order=lastRadio
  // Transient views are consumed immediately by the renderer or encoded before the next tick.
  const snapshot=(transient?value=>value:copy)({tags:filter(tags),comms,...tactics.view(allowed),damage:city.snapshot(),...battle.view(allowed,zone,body,weapons[weapon].range),body,manual,prone,air,lift:lift(),sprint,energy:energy[body]??1,spot:spot&&allowed(spot.by)?spot:null,crouched:body?isLow(body):false,weapon,mags,ammo:mags[weapon],reload,down:intel(down),time,player,epoch,end,hp,power:intel(power),enemy:intel(enemy),charges,boost,until,profile:plan.profile,v:plan.v,orders:filter(plan.orders),pos:filter(pos),pending:pending.filter(q=>allowed(q.id)||q.owner===player),log:log.filter(e=>e.r===''||allowed(e.r)||e.to===player).slice(-60),wave:time<20?0:wave()+1,warning:[10,50,90].includes(time-time%10)?target((time-time%10-10)/40):-1})
  snapshot.pilot=tactics.scans.find(d=>d.pilot===seat)?.id??null
  snapshot.broken=city.broken;snapshot.events=copy(events);snapshot.opsVersion=opsVersion
  snapshot.engineers=engineers.filter(allowed);snapshot.jobs=copy(jobs.filter(j=>allowed(j.id)))
  snapshot.hostileFlights=copy(raiders.flights.filter(d=>troops.some(id=>allowed(id)&&battle.health[id]&&city.dist(pos[id],d.p)<=125)))
  if(!player)snapshot.director=copy(director)
  if(!player){snapshot.artyReady=artyReady;snapshot.autoRepair=autoRepair}
  snapshot.flood=city.flood;snapshot.bridges=city.bridges
  snapshot.stores=stores.map(d=>({until:d.until,progress:d.team===(duel?.side??0)?d.progress:0,blocked:d.blocked}))
  snapshot.withdraw=[...withdrawing].filter(id=>allowed(id)&&battle.health[id])
  snapshot.aid=intel(aid);snapshot.secure=intel(secure)
  if(!player)snapshot.watch=watch
  if(!player)snapshot.plans=copy(plans)
  if(!player)snapshot.supply={points:supply,income,prices}
  if(coop)for(const [id,f] of seats)if(f.body){
   const gear=snapshot.loadouts[id]
   Object.assign(gear,{weapon:f.weapon,ammo:f.mags[f.weapon],reloading:f.reload>time,human:true})
   if(f.manual)gear.pose=f.prone?2:+f.crouched
   gear.lift=offset(id)+(f.prone?.58:0)
  }
  return snapshot
 }
 if(duel){
  duel.resolveSupport=resolveSupport
  duel.scanned=tactics.scanned
  duel.jammed=tactics.jammed
  tactics.setBlock(p=>duel.other.jammed(p))
  duel.distribute=distribute
  duel.respond=respond
  duel.logistics=logistics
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
 return {remote,send,view,sample,city,obscured:tactics.obscured,archive:()=>player===''?copy({seed,inputs,history,log,...(full?{size}: {})}):null}
}
if(typeof module!=='undefined')module.exports={chooseSupport,depots,depotState,updateDepots,weapons,game,roles,drone,droneSees,pulseIn,friendlyDrone,city,sites}


