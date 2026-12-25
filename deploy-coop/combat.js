// Deterministic ground combat. Units share positions with the planning layer.
function combat(seed,sites,troops,pos,ray,record,label,nav,impact,city,playerLow,tactics,getOrder,offset=()=>0,getSpot=()=>null,marked=()=>false,duel=null){
 const kit=typeof module==='undefined'?arsenal:require('./arsenal')
 const loadouts=new Map(troops.map(id=>[id,kit.create()]))
 const tasks=new Map(),pressure=new Map(),lastCover=new Map()
 const profile=id=>({...kit.profile(loadouts.get(id)),plan:plans.get(id),pinned:pinned.get(id)>now,task:tasks.get(id)})
 const rival=id=>duel&&typeof id==='number'?duel.foes[id-100]:null
 const info=id=>{
  if(rival(id))return rival(id).gear
  const b=loadouts.get(id)
  const order=typeof id==='string'?getOrder?.(id):null
  const burst=order?.drill===1?Math.max(0,(ambush.get(order.group)||0)-now):null
  return {pose:posture(id),decision:plans.get(id)?.kind||null,burst,pinned:pinned.get(id)>now,task:tasks.get(id),weapon:b.weapon,ammo:b.mags[b.weapon],reloading:!!b.reload}
 }
 const contacts=new Map(),ambush=new Map(),pinned=new Map()
 let now=0
 function silent(order,time){
  return order.fire===2||order.drill&&(order.start>time||order.drill===1&&(ambush.get(order.group)??0)<=time)
 }
 const occupied=(id,body)=>body instanceof Set?body.has(id):id===body
 function trigger(time,body){
  for(const id of troops){
   const o=getOrder?.(id)
   if(o?.drill!==1||occupied(id,body)||!health[id]||o.fire===2||time<o.start||ambush.get(o.group)>time)continue
   const p=pos[id]
   if(!units.some(e=>e.life&&e.z===o.z&&
    (o.focus?distance(e.pos,o.focus)<=36:distance(e.pos,p)<=45)&&
    sees(p,e.pos,o.fire===1?45:155)&&!screened(p,e.pos,id,e.id)))continue
   ambush.set(o.group,time+10)
   record(id,'Ambush triggered · '+label(id)+' · 10 s')
  }
 }
 let units=[],shots=[],next=0,state=seed+193
 const health={},back={},hurt={},stats={player:0,bots:0,loss:0}
 for(const id of troops){health[id]=100;back[id]=hurt[id]=-10}
 const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const low=id=>rival(id)?.gear.low??playerLow?.(id)??nav.info(id)?.low??false
 function posture(id){
  if(rival(id))return rival(id).gear.pose
  const n=nav.info(id)
  if(!n)return 0
  const resting=n.state==='hold'||n.state==='cover'||n.low
  if(resting&&(n.protected||n.low)&&(plans.get(id)?.kind==='Ambush'||loadouts.get(id)?.reload||pinned.get(id)>now))return 2
  return Number(!!(n.low||n.state==='hold'&&n.protected))
 }
 const height=(id,p)=>rival(id)?.eye??(city?(playerLow?.(id)==null&&posture(id)===2?city.floorAt(p)+.78:city.eye(p,low(id)||posture(id)===1)+offset(id)):3)
 function screened(a,b,id,other){
  return city?.screen(a,b,height(id,a),height(other,b)-.15)
 }
 function sees(a,b,max=155){
  const x=b[0]-a[0],y=b[1]-a[1],d2=x*x+y*y
  if(d2>=max*max)return false
  const d=Math.sqrt(d2)
  return !tactics?.obscured(a,b)&&(d<1||ray(...a,(b[0]-a[0])/d,(b[1]-a[1])/d).t>d-.05)
 }
 // Each side shares only contacts seen by a living observer in the sector.
 const plans=new Map(),reports=new Map(),rest=new Map()
 function assess(red,time,body,hp){
  if(!city||!getOrder||!tactics)return
  const blue=troops.map(id=>({id,pos:pos[id],z:getOrder(id).z,hurt:hurt[id]})).filter(a=>health[a.id])
  const active=units.filter(e=>e.life&&hp[e.z]&&!e.job)
  const friends=red?active:blue,foes=red?blue:active
  for(const [z,center] of sites.entries()){
   const key=(red?'R':'B')+z
   const team=friends.filter(a=>a.z===z&&distance(a.pos,center)<94)
   const visible=(a,e)=>sees(a.pos,e.pos)&&!screened(a.pos,e.pos,a.id,e.id)
   const seen=foes.filter(e=>distance(e.pos,center)<155&&team.some(a=>visible(a,e)))
   if(seen.length)reports.set(key,{at:time,points:seen.map(e=>e.pos.slice())})
   const report=reports.get(key)
   const known=report&&time-report.at<=4?report.points:[]
   const pool=[]
   for(const a of team){
    const id=a.id,o=red?{}:getOrder(id),n=nav.info(id),b=loadouts.get(id)
    const old=plans.get(id)
    if(occupied(id,body)||!n||n.state==='relocate'||o.drill||o.mode||o.fire===2||
       o.start>time||(!red&&tactics.stage(id,o,time))||!known.length||
       (red&&time<=a.born)||time<(duel?1:22))continue
    const dist=p=>distance(a.pos,p)
    const target=known.reduce((u,v)=>dist(u)<dist(v)?u:v)
    const d=dist(target),recent=a.hurt>=time-1
    const clear=seen.some(e=>visible(a,e)&&dist(e.pos)<(o.fire===1?45:155))
    const entry={id,p:a.pos,n,b,d,target,clear,recent,old,closeOnly:o.fire===1}
    if(old?.kind==='Ambush'&&(!n.protected||d<44||recent||time>=old.until||clear&&d<62)){
     rest.set(id,time+9)
     if(n.protected)plans.set(id,{kind:'Spring trap',until:time+3,at:time,target})
     continue
    }
    if(old?.kind==='Spring trap'&&time<old.until){old.at=time;continue}
    if(old?.kind==='Flank'&&time>=old.until)rest.set(id,time+4)
    if((rest.get(id)||0)>time||pinned.get(id)>time||d<18)continue
    pool.push(entry)
   }
   function pick(kind,score,duration){
    let best=null,high=0
    for(const a of pool){
     const retained=a.old?.kind===kind&&a.old.until>time
     if(a.old?.kind==='Flank'&&a.old.until>time&&kind!=='Flank'&&!a.recent)continue
     const value=score(a)+(retained?100:0)
     if(value>high){best=a;high=value}
    }
    if(!best)return
    pool.splice(pool.indexOf(best),1)
    const {id,old,target,p}=best
    const plan=old?.kind===kind&&old.until>time?old:{kind,until:time+duration}
    if(kind==='Flank'&&!plan.side){
     const dx=target[0]-center[0],dy=target[1]-center[1],len=Math.hypot(dx,dy)||1
     const cost=side=>{
      const wing=city.free([center[0]-side*dy*52/len,center[1]+side*dx*52/len])
      return city.travel(p,wing)+(city.clear(p,wing)?0:18)+known.filter(q=>sees(q,wing)).length*12
     }
     plan.side=cost(-1)<cost(1)?-1:1
     plan.target=target.slice()
    }
    if(kind!=='Flank')plan.target=target
    plan.at=time;plans.set(id,plan)
    return best
   }
   pick('Ambush',a=>a.n.protected&&!a.recent&&a.d>=44&&a.d<112&&
    (!a.clear||known.length>=team.length||a.closeOnly)?120-a.d:-Infinity,5)
   if(team.length<2)continue
   const guard=pick('Suppress',a=>a.clear&&!a.closeOnly&&a.d>=24&&a.d<86&&
    !a.b.reload&&a.b.weapon<2&&a.b.mags[a.b.weapon]>=3&&
    (known.length>=3||team.some(b=>b.hurt>=time-2))?100-Math.abs(a.d-56)+a.b.mags[a.b.weapon]:-Infinity,3)
   pick('Flank',a=>!a.closeOnly&&!a.recent&&!a.b.reload&&a.d>28&&
    (guard||a.old?.kind==='Flank'||!a.clear||team.length>known.length)&&(!a.n.protected||guard)?
    100-Math.abs(a.d-64)+(a.clear?0:24):-Infinity,7)
  }
  for(const [id,p] of plans)if((typeof id==='number')===red&&p.at!==time)plans.delete(id)
 }
 function nearest(p,z){
  const foes=units.filter(e=>e.life&&e.z===z&&!tactics?.obscured(p,e.pos))
  return foes.sort((a,b)=>distance(a.pos,p)-distance(b.pos,p))[0]?.pos
 }
 function spawn(e,time){
  loadouts.set(e.id,kit.create());pressure.delete(e.id);lastCover.delete(e.id)
  nav.forget(e.id);plans.delete(e.id);rest.delete(e.id);pinned.delete(e.id);e.hurt=-10
  const [x,y]=sites[e.z],lane=e.lane
  e.pos=[x+lane*15,y-80+Math.abs(lane)*3]
  if(troops.length===32)e.pos=city.nearby([e.pos[0],e.pos[1]-e.row*12])
  e.goal=[x+lane*10,y-9-random()*15]
  e.life=5;e.mode='advance';e.focus=null;e.until=0;e.born=time
 }
 function damage(e,n,r,time,player){
  if(duel){
   e.hit(n*20,time)
   if(e.life)return 'Wounded'
   stats[player?'player':'bots']++
   if(player)record(r,'Target down · '+['Depot','Square','Port','Works','Terminal'][e.z])
   return 'Target down'
  }
  e.life=Math.max(0,e.life-n)
  e.focus=r;e.until=time+5;e.hurt=time
  if(e.life)return 'Wounded'
  plans.delete(e.id);nav.forget(e.id);e.returnAt=time+5
  stats[player?'player':'bots']++
  if(player)record(r,'Target down · '+['Depot','Square','Port','Works','Terminal'][e.z])
  return 'Target down'
 }
 function fire(id,dx,dy,pitch,time,gun={range:155,damage:3}){
  const [x,y]=pos[id]
  const origin=height(id,pos[id])
  let best=ray(x,y,dx,dy).t,victim=null
  best=city?.intercept(x,y,dx,dy,origin,pitch,best)?.t??best
  for(const e of units){
   if(!e.life)continue
   const u=e.pos[0]-x,v=e.pos[1]-y,d=dx*u+dy*v
   if(d<.1||d>gun.range||d>=best)continue
   const height=origin+pitch*d-(city?.floorAt(e.pos)||0)
   if(height>=-.2&&height<=(posture(e.id)===2?1.32:posture(e.id)===1?2.45:4.2)&&Math.abs(dx*v-dy*u)<1.02+d*.005){best=d;victim=e}
  }
  if(!victim)return null
  const power=kit.power(gun,best)
  return damage(victim,power,id,time,true)
 }
 function recover(time){
  for(const r of troops){
   if(!health[r]&&time>=back[r]){
    loadouts.set(r,kit.create());health[r]=100;pos[r]=duel?duel.spawn(r):troops.length===32?city.startAt(r):[sites[city?.home?.(r,false)??+r[0]][0],565]
    record(r,label(r)+' back in action')
   }else if(health[r]&&time-hurt[r]>6)health[r]=Math.min(100,health[r]+5)
  }
 }
 // Each simulation event represents a single shot or a short burst.
 function suppresses(id){
  return plans.get(id)?.kind==='Suppress'||typeof id==='string'&&getOrder?.(id)?.drill===2
 }
 function shootAt(shooter,id,from,to,red,z,time,target=id){
  const b=loadouts.get(shooter),gun=kit.weapons[b.weapon],d=distance(from,to)
  if(d>gun.range)return null
  const h1=height(shooter,from),h2=height(target,to)-.15
  if(city?.screen(from,to,h1,h2))return null
  const suppress=suppresses(shooter)
  const rounds=kit.consume(b,time,suppress&&b.weapon<2?2:0)
  if(!rounds)return null
  if(red)b.ready++
  if(suppress){
   rival(target)?.suppress(time)
   pinned.set(target,time+3)
   pressure.set(target,time+2)
  }
  const steadiness=nav.info(shooter)?.state==='peek'?.06:0
  const chance=(red?.69:.78)+steadiness-.39*d/gun.range-.025*gun.kick*(rounds-1)
  const hit=random()<chance-(suppress?.13:0)-((pressure.get(shooter)??-1)>=time?.14:0)
  const power=kit.power(gun,d)
  const amount=hit?Math.max(1,Math.round(power*(red?5:1/3))):0
  shots.push({id,shooter,suppress:!!suppress,weapon:b.weapon,rounds,from:from.slice(),to:to.slice(),h1,h2,red,hit,z,amount})
  return amount
 }
 function strike(from,to,id,red,z,shooter,time){
  const d=distance(from,to)
  if(tactics?.obscured(from,to)||!impact||d>155||d<1)return false
  const dx=(to[0]-from[0])/d,dy=(to[1]-from[1])/d
  const b=ray(...from,dx,dy)
  if(!b.object||b.t>=d||b.t<4)return false
  if(city?.intercept(...from,dx,dy,city.eye(from,false),0,b.t))return false
  if(b.object.kind===7&&b.object.hp===1&&b.t<19)return false
  const bot=loadouts.get(shooter)
  if(b.t>kit.weapons[bot.weapon].range)return false
  const rounds=kit.consume(bot,time)
  if(!rounds)return false
  if(red)bot.ready++
  shots.push({id,shooter,weapon:bot.weapon,rounds,from:from.slice(),to:[from[0]+dx*b.t,from[1]+dy*b.t],red,hit:false,z,wall:b.object.id})
  impact(b.object,shooter)
  return true
 }
 // Both factions take splash damage. A solid wall or intervening rubble stops it.
 function explode(o,time,source,player){
  const center=[o.x+o.w/2,o.y+o.h/2]
  function blast(id,p){
   const d=distance(center,p)
   if(d>=19)return 0
   const shield=city.screen(center,p,2.6,height(id,p))
   if(ray(...center,p[0]-center[0],p[1]-center[1]).t<1||
      shield&&shield.object!==o)return 0
   return Math.round(115*Math.min(1,(19-d)/13))
  }
  for(const id of troops)if(health[id])wound(id,blast(id,pos[id]),time)
  for(const e of units)if(e.life){
   const n=blast(e.id,e.pos)
   if(n)damage(e,Math.ceil(n/20),typeof source==='string'?source:null,time,player)
  }
 }
 function areaEvent(center,time,player=true){
  for(const id of troops)if(health[id]&&city.dist(pos[id],center)<=32)wound(id,60,time)
  for(const e of units)if(e.life&&city.dist(e.pos,center)<=32)damage(e,3,'',time,player)
 }
 function wound(id,n,time){
  if(!n)return
  hurt[id]=time;health[id]=Math.max(0,health[id]-n)
  if(!health[id]){
   plans.delete(id);nav.forget(id);stats.loss++;back[id]=time+7
   record(id,label(id)+' down · 7 s')
  }
 }
 // Match a moving soldier to a ready teammate with a clear shot at a threat.
 // Commit the pair only after an actual burst, before either soldier moves.
 function support(red,time,body,hp){
  const friends=troops.filter(id=>health[id]).map(id=>({id,pos:pos[id],order:getOrder?.(id)||{}}))
  const enemies=units.filter(e=>e.life&&hp[e.z]&&!e.job)
  const foes=red?friends:enemies
  const side=(red?enemies:friends).filter(a=>!occupied(a.id,body)&&
   (red?time>a.born:time>=(duel?1:22)&&!(a.order.start>time)&&hp[a.order.z]))
  const candidates=[]
  for(const a of side){
   const b=loadouts.get(a.id),n=nav.info(a.id)
   const z=red?a.z:a.order.z
   const bound=a.order?.drill===3&&!silent(a.order,time)
   if(!n||!sites[z]||(!bound&&distance(a.pos,sites[z])>94))continue
   const reload=b.reload>time,relocate=n.state==='relocate'
   const flank=n.state==='left'||n.state==='right'
   const moving=n.path?.length||n.state==='move'
   const topUp=!b.reload&&b.mags[b.weapon]<=kit.profile(b).burst
   if(!reload&&!relocate&&!flank&&!moving&&!topUp)continue
   const action=reload||topUp?'reload':relocate?'relocate':flank?'flank':'move'
   for(const guard of side){
    const id=guard.id,order=guard.order||{},gun=loadouts.get(id),state=nav.info(id)
    if(['Ambush','Flank'].includes(plans.get(id)?.kind))continue
    if(id===a.id||(red?guard.z:order.z)!==z||silent(order,time)||low(id)||state?.state==='relocate')continue
    const pair=bound&&order.drill===3&&a.order.group===order.group&&id.slice(0,2)===a.id.slice(0,2)
    if((bound||order.drill===3)&&!pair)continue
    if(!red&&!pair&&tactics?.stage(id,order,time))continue
    if(gun.ready>time||gun.reload>time||!gun.mags[gun.weapon])continue
    const separation=distance(a.pos,guard.pos)
    if(separation>78||(!pair&&distance(guard.pos,sites[z])>94))continue
    for(const target of foes){
     const d=distance(a.pos,target.pos)
     if(d>130||tactics?.obscured(a.pos,target.pos))continue
     if(!sees(guard.pos,target.pos,order.fire===1?45:155)||screened(guard.pos,target.pos,id,target.id))continue
     const range=distance(guard.pos,target.pos),choice={...gun,mags:gun.mags.slice()}
     kit.choose(choice,range,time)
     if(choice.reload||range>kit.weapons[choice.weapon].range)continue
     // Avoid emptying both weapons together during a covered reload.
     if(action==='reload'&&choice.mags[choice.weapon]<=kit.profile(choice).burst+(suppresses(id)&&choice.weapon<2?2:0))continue
     const sameSquad=!red&&a.id.slice(0,2)===id.slice(0,2)
     const priority=order.focus&&distance(order.focus,target.pos)<36
     const exposure=sees(target.pos,a.pos)&&!screened(target.pos,a.pos,target.id,a.id)
     const score=(plans.get(id)?.kind==='Suppress'?55:0)+(reload?120:relocate?105:flank?85:topUp?65:45)+(sameSquad?24:0)
      +(exposure?36:0)+(priority?130:0)-d*.47-separation*.23
      -kit.cost(kit.profile(choice),range)*.2-(time-(lastCover.get(id)??-10)<4?26:0)
     candidates.push({a,guard,target,score:pair?score+200+((lastCover.get(a.id)??-1)>(lastCover.get(id)??-1)?130:0):score,action:pair?'bound':action,z,topUp})
    }
   }
  }
  candidates.sort((a,b)=>b.score-a.score)
  for(const {a,guard,target,action,z,topUp} of candidates){
   if(tasks.has(a.id)||tasks.has(guard.id)||!(red?health[target.id]:target.life))continue
   const gun=loadouts.get(guard.id)
   kit.choose(gun,distance(guard.pos,target.pos),time)
   const amount=shootAt(guard.id,red?target.id:guard.id,guard.pos,target.pos,red,z,time,target.id)
   if(amount===null)continue
   const shot=shots.at(-1)
   shot.covering=a.id;shot.action=action
   tasks.set(guard.id,{role:'cover',partner:a.id,action})
   tasks.set(a.id,{role:'supported',partner:guard.id,action})
   lastCover.set(guard.id,time)
   pressure.set(target.id,Math.max(time+1,pressure.get(target.id)||0))
   if(topUp){
    const b=loadouts.get(a.id)
    b.reload=time+kit.weapons[b.weapon].load
   }
   if(red)wound(target.id,amount,time)
   else if(amount)damage(target,amount,guard.id,time,false)
  }
 }
 function advance(time,main,donor,body,hp){
  now=time;shots=[];contacts.clear();tasks.clear()
  if(!duel){
   if(time<20)return
   if((time-20)%40===0){
    for(const e of units){nav.forget(e.id);loadouts.delete(e.id)}
    units=[];plans.clear();reports.clear();rest.clear();pinned.clear();pressure.clear();lastCover.clear()
    const counts=sites.map(()=>0)
    if(troops.length===32){
     const open=sites.map((_,z)=>z).filter(z=>hp[z])
     const weights=sites.map((_,z)=>z===main?10:z===donor?4:6)
     for(let i=0;i<32&&open.length;i++){
      const z=open.reduce((a,b)=>weights[a]/(1+counts[a])>=weights[b]/(1+counts[b])?a:b)
      counts[z]++
     }
    }
    for(let z=0;z<sites.length;z++){
     const count=troops.length===32?counts[z]:z===main?7:z===donor?2:z>=3?2:4
     if(!hp[z])continue
     for(let i=0;i<count;i++){
      const e={id:++next,z,lane:troops.length===32?i%8-(Math.min(8,count-i+i%8)-1)/2:i-(count-1)/2,row:Math.floor(i/8)}
      spawn(e,time);units.push(e)
     }
    }
    record('','Ground assault · main push — '+['Depot','Square','Port','Works','Terminal'][main])
   }
   for(const e of units){
    if(!hp[e.z]){nav.forget(e.id);e.life=0;continue}
    if(!e.life){if(time>=e.returnAt)spawn(e,time);else continue}
   }
   if(time%10===0&&(time-20)%40!==0){
    const live=units.filter(e=>e.life&&!e.job)
    const totals=sites.map((_,z)=>live.filter(e=>e.z===z).length)
    const defenders=sites.map(p=>troops.filter(r=>health[r]&&distance(pos[r],p)<65).length)
    let change=null
    for(const e of live){
     if(totals[e.z]<=defenders[e.z]+1||time-(e.moved??-40)<30)continue
     for(const [z,p] of sites.entries()){
      if(!hp[z]||z===e.z||totals[z]>defenders[z])continue
      const value=4+(100-hp[z])/25-Math.abs(defenders[z]-totals[z])-distance(e.pos,p)/150
      if(value>0&&(!change||value>change.value))change={e,z,value}
     }
    }
    if(change){
     const {e,z}=change
     e.z=z;e.goal=city.nearby(sites[z]);e.moved=time;e.focus=null
     nav.forget(e.id);plans.delete(e.id)
    }
   }
   assess(true,time,body,hp)
   support(true,time,body,hp)
   for(const e of units){
    if(!e.life)continue
    if(e.job){
     e.mode='repair'
     nav.move(e.id,e.pos,e.job.goal,e.z,time,18,null,false,1,e.hurt)
     continue
    }
    const task=tasks.get(e.id)
    if(task?.role==='cover'){e.mode='fire';nav.hold(e.id,e.pos);continue}
    let victim=null,min=Infinity
    for(const r of troops){
     if(!health[r]||!sees(e.pos,pos[r],155)||screened(e.pos,pos[r],e.id,r))continue
     const finish=plans.get(e.id)?.kind==='Suppress'?0:1-health[r]/100
     const score=distance(e.pos,pos[r])-finish*28-(marked(r)?12:0)-(e.focus===r&&e.until>time?50:0)
     if(score<min){min=score;victim=r}
    }
    const contact=victim||troops.filter(r=>health[r]&&!tactics?.obscured(e.pos,pos[r])&&distance(pos[r],sites[e.z])<70).sort((a,b)=>distance(pos[a],e.pos)-distance(pos[b],e.pos))[0]
    const bot=loadouts.get(e.id)
    if(task?.action!=='reload')kit.choose(bot,contact?distance(e.pos,pos[contact]):Infinity,time)
    const ready=plans.get(e.id)?.kind!=='Ambush'&&!task&&!low(e.id)&&time>e.born&&(bot.ready?time>=bot.ready:(time+e.id)%3===0)
    const amount=ready&&victim?shootAt(e.id,victim,e.pos,pos[victim],true,e.z,time):null
    const shoot=amount!==null,d=distance(e.pos,e.goal)
    e.mode=shoot?'fire':d<1?'hold':'advance'
    wound(victim,amount,time)
    if(!victim&&contact&&ready)strike(e.pos,pos[contact],contact,true,e.z,e.id,time)
    if(!e.life)continue
    nav.move(e.id,e.pos,e.goal,e.z,time,7,contact?pos[contact]:null,Math.abs(e.lane)>=1.5||e.lane===.5,e.lane<0?-1:1,e.hurt,!shoot,0,profile(e.id))
    if(!shoot)e.mode=nav.info(e.id).state
   }
  }
  assess(false,time,body,hp)
  trigger(time,body)
  support(false,time,body,hp)
  for(const [index,r] of troops.entries()){
   if(!health[r]||occupied(r,body))continue
   const task=tasks.get(r)
   if(task?.role==='cover')continue
   const order=getOrder?.(r)||{}
   let target=null,min=Infinity
   for(const e of units){
    if(!e.life||!sees(pos[r],e.pos,order.fire===1?45:155)||screened(pos[r],e.pos,r,e.id))continue
    const finish=plans.get(r)?.kind==='Suppress'?0:5-e.life
    const ping=getSpot()
    const bonus=ping&&!order.focus&&distance(e.pos,ping.p)<12?32:0
    const score=distance(pos[r],e.pos)+e.life*1.5-finish*7-bonus-(!order.focus&&tactics?.scanned(e.pos)?18:0)-(order.focus&&distance(e.pos,order.focus)<36?130:0)
    if(score<min){min=score;target=e}
   }
   const threat=target?.pos||nearest(pos[r],order.z)
   if(threat)contacts.set(r,threat)
   const bot=loadouts.get(r)
   if(task?.action!=='reload')kit.choose(bot,threat?distance(pos[r],threat):Infinity,time)
   if(plans.get(r)?.kind==='Ambush'||task||silent(order,time)||low(r)||time<(duel?1:22)||(bot.ready?time<bot.ready:(index+time)%2))continue
   if(!target){
    if(threat&&!order.fire&&order.drill!==1)strike(pos[r],threat,r,false,order.z,r,time)
    continue
   }
   const amount=shootAt(r,r,pos[r],target.pos,false,target.z,time,target.id)
   if(amount)damage(target,amount,r,time,false)
  }
 }
 function squadReport(body,time){
  const id=body.slice(0,2)+(body[2]==='0'?'1':'0')
  if(!health[id])return {id,alive:false}
  let range=Infinity
  for(const e of units){
   if(e.life&&sees(pos[id],e.pos)&&!screened(pos[id],e.pos,id,e.id))
    range=Math.min(range,distance(pos[id],e.pos))
  }
  return {id,alive:true,range:Number.isFinite(range)?Math.round(range):null,
   hit:hurt[id]===time,pinned:pinned.get(id)>time,reload:!!loadouts.get(id).reload,task:tasks.get(id)?.role}
 }
 function strength(z){
  return units.reduce((a,e)=>a+(e.life&&e.z===z&&distance(e.pos,sites[z])<91?1:0),0)
 }
 function view(allowed,zone,body,range=155){
  const observers=troops.filter(allowed)
  const select=obj=>Object.fromEntries(observers.map(id=>[id,obj[id]]))
  const targets=units.filter(e=>e.life&&(zone===null||e.z===zone||body&&sees(pos[body],e.pos,Math.max(155,range)))&&
   (body&&range>155&&sees(pos[body],e.pos,range)||!tactics||tactics.scanned(e.pos)||observers.some(r=>health[r]&&sees(pos[r],e.pos))))
  const visible=id=>typeof id==='string'?allowed(id):targets.some(e=>e.id===id)
  const report=id=>{
   const gear=info(id)
   if(rival(id))return gear
   if(gear.task&&!visible(gear.task.partner))gear.task={...gear.task,partner:null}
   return gear
  }
  return {loadouts:Object.fromEntries(observers.map(id=>[id,report(id)])),tactics:Object.fromEntries(observers.map(r=>[r,nav.info(r)])),health:select(health),back:select(back),hurt:select(hurt),stats:{...stats},targets:targets.map(({id,z,pos,life,mode})=>({id,z,pos,life,mode,...report(id),scanned:!!tactics?.scanned(pos),low:low(id),rubbleId:nav.info(id)?.rubbleId,coverId:nav.info(id)?.coverId,tactic:nav.info(id)?.state,protected:rival(id)?.gear.protected??nav.info(id)?.protected})),shots:shots.filter(b=>allowed(b.id)).map(b=>b.action&&!visible(b.covering)?{...b,covering:null}:b)}
 }
 function link(foes){units=foes}
 function suppress(id,t){pinned.set(id,t+3);pressure.set(id,t+2)}
 return {raiders:()=>units,areaEvent,shots:()=>shots,link,wound,suppress,info,height,posture,squadReport,explode,advance,health,hurt,nearest,profile,contacts,recover,fire,strength,view}
}
if(typeof module!=='undefined')module.exports=combat
