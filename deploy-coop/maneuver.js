function maneuver(city,sites){
 const kit=typeof module==='undefined'?arsenal:require('./arsenal')
 const {dist,ray,spots,route,clear,free}=city
 const brains=new Map(),claimed=new Map()
 // Preserve the actual corners traversed by each unit during one simulation step.
 // Sample by travel cost so crossing rubble still takes longer than open ground.
 const tracks=new Map()
 function track(id,p,walk){
  const legs=[]
  let total=0
  for(let i=1;i<walk.length;i++){
   const a=walk[i-1],b=walk[i],cost=city.travel(a,b)
   if(!cost)continue
   legs.push({a,b,start:total,cost,rough:cost>dist(a,b)+1e-6})
   total+=cost
  }
  if(total)tracks.set(id,{p,legs,total})
 }
 function sample(f){
  for(const {p,legs,total} of tracks.values()){
   const at=f*total
   const leg=legs.find(l=>at<l.start+l.cost)||legs.at(-1)
   const {a,b,cost,start,rough}=leg
   const u=f>=1?1:rough?city.fraction(a,b,at-start):(at-start)/cost
   p[0]=u===1?b[0]:a[0]+(b[0]-a[0])*u
   p[1]=u===1?b[1]:a[1]+(b[1]-a[1])*u
  }
 }
 function finishStep(){sample(1);tracks.clear()}
 const directions={relocate:'Relocating',move:'Moving',cover:'Cover',peek:'Firing',left:'Flank left',right:'Flank right',hold:'Position'}
 function blocked(a,b){
  return ray(...a,b[0]-a[0],b[1]-a[1]).t<1
 }
 function forget(id){
  tracks.delete(id)
  const mem=brains.get(id)
  if(mem?.spot)claimed.delete(String(mem.spot.hide))
  brains.delete(id)
 }
 function destroy(o){
  const lost=[]
  for(const [id,m] of brains){
   m.goal=null;m.path=[]
   if(m.spot?.object!==o)continue
   claimed.delete(String(m.spot.hide));m.spot=null;m.via=null
   m.protected=false;m.engaged=false;m.relocate=true;m.state='relocate';m.title=directions.relocate
   lost.push(id)
  }
  return lost
 }
 function shields(p,threat){
  return city.screen(p,threat,city.eye(p,true),city.eye(threat,false))
 }
 function select(id,m,p,z,threat,flank,side,home){
  if(m.spot)claimed.delete(String(m.spot.hide))
  m.spot=null;m.via=null
  const center=sites[z],vx=threat[0]-center[0],vy=threat[1]-center[1],len=Math.hypot(vx,vy)||1
  const lateral=a=>m.mode>=2?side*(a[0]-center[0]):side*((a[1]-center[1])*vx-(a[0]-center[0])*vy)/len
  let best=Infinity
  for(const s of spots[z]){
   if(s.object.kind===7&&(s.object.hp||dist(p,s.hide)>48))continue
   if(m.mode===1&&dist(home,s.hide)>18)continue
   if(claimed.has(String(s.hide)))continue
   const low=!s.object.hp
   if(low){
    if(m.relocate||shields(s.hide,threat)?.object!==s.object||blocked(s.hide,threat))continue
   }else if(!blocked(s.hide,threat)||blocked(s.peek,threat))continue
   const firingPoint=low?s.hide:s.peek
   const rangeCost=kit.cost(m.gear,dist(firingPoint,threat))
   const score=rangeCost+city.travel(p,s.hide)*.6+(low?(s.object.kind===7?-9:-3):0)+dist(home,s.hide)*.4+(flank?-lateral(s.hide)*1.6:0)
   if(score<best){best=score;m.spot=s}
  }
  if(m.spot)claimed.set(String(m.spot.hide),id)
  if(flank){
   const wing=m.mode>=2?free([center[0]+side*58,center[1]]):free([center[0]-side*vy*52/len,center[1]+side*vx*52/len])
   if(lateral(p)<30&&dist(p,wing)>8){
    m.via=wing
    m.wing=side<0?'left':'right'
   }
  }
 }
 function hold(id,p){
  const m=brains.get(id)
  if(!m)return
  m.walk=[p.slice()];m.title='Covering fire'
 }
 function move(id,p,home,z,time,speed,threat,flanker,side,hurt,canMove=true,mode=0,gear=null){
  const plan=gear?.plan
  if(gear?.pinned)speed*=.43
  if(plan?.kind==='Ambush'&&brains.get(id)?.protected){
   hold(id,p);brains.get(id).title='Ambush';return
  }
  if(gear?.task?.role==='cover'){hold(id,p);return}
  let m=brains.get(id)
  if(!m||m.z!==z||dist(m.home,home)>1){
   forget(id);m={home:home.slice(),z,until:0,hurt:-100,path:[],state:'move'}
   brains.set(id,m)
  }
  if(gear&&gear.weapon!==m.gear?.weapon&&!m.relocate&&!m.via)m.until=0
  if(plan?.kind==='Flank'){
   threat=plan.target;side=plan.side;flanker=true
   if(m.flankPlan!==plan&&!m.relocate)m.until=0
   m.flankPlan=plan
  }else if(m.flankPlan){
   if(!m.relocate){m.via=null;m.until=0}
   m.flankPlan=null
  }
  if(plan?.kind==='Spring trap'){m.phase=time-2;flanker=false}
  if(plan?.kind==='Suppress')flanker=false
  m.mode=mode;m.gear=gear
  const near=dist(p,sites[z])<94||spots[z].some(s=>s.object.kind===7&&!s.object.hp&&dist(p,s.hide)<24&&dist(p,threat||p)<155)
  let goal=home,state='move'
  if(threat)m.last=threat.slice()
  if(m.relocate&&!threat)threat=m.last
  if(threat&&near){
   if(time>=m.until||!m.engaged){
    select(id,m,p,z,threat,!m.relocate&&m.mode!==1&&(flanker||blocked(p,threat)&&m.stuck>=3),side,home)
    if(m.relocate){
     m.deadline=time+12
     if(!m.spot){
      const backup=spots[z].filter(s=>(m.mode!==1||dist(home,s.hide)<18)&&s.object.hp&&s.object.kind!==7&&!claimed.has(String(s.hide))&&blocked(s.hide,threat)).sort((a,b)=>dist(p,a.hide)-dist(p,b.hide))[0]
      if(backup){m.spot=backup;claimed.set(String(backup.hide),id)}
      else m.via=m.mode===1?home.slice():free([sites[z][0]+side*36,sites[z][1]+(typeof id==='string'?30:-30)])
     }
    }
    m.until=time+15;m.phase=time;m.engaged=true;m.stuck=0
   }
   if(hurt>m.hurt&&hurt>=time-1){m.hurt=hurt;m.phase=time}
   if(m.relocate){
    const dest=m.spot?.hide||m.via
    if(!dest||dist(p,dest)<1||time>=m.deadline){m.relocate=false;m.phase=time}
   }
   if(m.via&&dist(p,m.via)<2){m.via=null;m.phase=time}
   if(m.relocate){state='relocate';goal=m.spot?.hide||m.via}
   else if(m.via){state=m.wing||'move';goal=m.via}
   else if(m.spot){
    const hidden=gear?.reloading||(plan?.kind!=='Spring trap'&&(time-m.phase)%6<2)
    const rubble=!m.spot.object.hp
    state=hidden?'cover':'peek';goal=hidden||rubble?m.spot.hide:m.spot.peek
    if(rubble&&!shields(goal,threat))m.until=time+1
    if(!hidden&&blocked(goal,threat)){
     m.stuck++;if(m.stuck>=3)m.until=time+1
    }
   }
  }else if(m.engaged){
   if(m.spot)claimed.delete(String(m.spot.hide))
   m.engaged=false;m.spot=null;m.via=null
  }
  if(m.terrainVersion!==city.terrainVersion||!m.goal||dist(m.goal,goal)>.01||m.path.length&&!clear(p,m.path[0])||!m.path.length&&dist(p,m.end)>.01){
   m.terrainVersion=city.terrainVersion;m.goal=goal.slice();m.end=free(goal);m.path=route(p,m.end)
  }
  m.walk=[p.slice()]
  let budget=canMove||m.relocate?speed:0
  while(budget>0&&m.path.length){
   const to=m.path[0],d=city.travel(p,to)
   if(d<=budget){p[0]=to[0];p[1]=to[1];m.path.shift();budget-=d}
   else{const k=city.fraction(p,to,budget);p[0]+=(to[0]-p[0])*k;p[1]+=(to[1]-p[1])*k;budget=0}
   m.walk.push(p.slice())
  }
  track(id,p,m.walk)
  m.state=state==='move'&&!m.path.length?'hold':state
  m.protected=!!threat&&blocked(p,threat)&&!!m.spot&&dist(p,m.spot.hide)<4
  m.low=!!(threat&&m.spot&&!m.spot.object.hp&&state==='cover'&&dist(p,m.spot.hide)<2&&shields(p,threat))
  if(m.low)m.protected=true
  m.title=m.low?(m.spot.object.kind===7?'Behind wreck':'Behind rubble'):m.spot&&!m.spot.object.hp&&state==='peek'?'Peeking':directions[m.state]
 }
 function info(id){
  const m=brains.get(id)
  if(!m)return null
  return {low:!!m.low,rubbleId:m.spot&&!m.spot.object.hp?m.spot.object.id:null,coverId:m.spot?.object.hp?m.spot.object.id:null,state:m.state,title:m.title,protected:m.protected,walk:m.walk,path:m.path}
 }
 return {sample,finishStep,move,hold,forget,info,blocked,destroy}
}
if(typeof module!=='undefined')module.exports=maneuver
