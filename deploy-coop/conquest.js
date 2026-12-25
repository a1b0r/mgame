const {game,sites,depotState,updateDepots}=require('./core')
const makeCity=require('./city')
function conquest(seed,size=32){
 const city=makeCity(sites,true),smoke=[],events=[],stores=depotState()
 const sides=[0,1].map(side=>({
  city,smoke,events,stores,side,foes:[],
  spawn(id){
   if(size===32)return city.startAt(id,side)
   const [x,y]=sites[city.home(id,false)]
   return city.free([x+(+id[1]*2+ +id[2]-1.5)*16*(side?-1:1),y+(side?-1:1)*94])
  }
 }))
 const teams=sides.map(side=>game(seed+3*side.side,true,side,size))
 sides.forEach((side,i)=>{side.other=sides[1-i];side.arm()})
 const control=sites.map(()=>0),score=[0,0]
 let time=0
 const strength=(team,z)=>sides[team].units.filter(u=>u.life&&city.dist(u.pos,sites[z])<=65).length+sides[team].reserve(z)
 function sample(f){for(const team of teams)team.sample(f)}
 function step(){
  if(time>=140)return
  time++
  sample(1)
  for(const side of sides)side.resolveSupport(time)
  // Rotate initiative each second. Both factions finish their paths before resolving fire.
  for(const i of [time%2,1-time%2])teams[i].send(0,{type:'step'})
  const counts=sides.map((_,team)=>sites.map((_,z)=>strength(team,z)))
  sides.forEach((side,i)=>side.respond(counts[i],counts[1-i]))
  for(let z=0;z<sites.length;z++){
   const diff=counts[0][z]-counts[1][z]
   control[z]=Math.max(-50,Math.min(50,control[z]+Math.sign(diff)*Math.min(12,Math.abs(diff)*5)))
   if(control[z])score[control[z]>0?0:1]++
  }
  sides.forEach((side,i)=>side.distribute(counts[i],counts[1-i],control.map(v=>i?-v:v)))
  updateDepots(stores,sides.map(side=>side.storeTeam),time)
  for(const team of [0,1])sides[team].logistics(control.map((v,z)=>{
   const own=counts[team][z]
   return (team?-v:v)>0&&own>sides[team].reserve(z)&&own>counts[1-team][z]
  }),counts[team],counts[1-team])
  sample(0)
 }
 function remote(side,slot,c,transient=false){
  if(c){sample(c.fraction);return teams[side].remote(slot,c)}
  const s=teams[side].remote(slot,null,transient)
  const other=1-side
  s.pvp=true;s.side=side;s.score=[score[side],score[other]]
  s.hp=control.map(x=>50+(side?-x:x))
  s.power=sites.map((_,z)=>strength(side,z))
  s.enemy=sites.map((_,z)=>strength(other,z))
  s.warning=-1;s.wave=1
  const visible=new Set(s.targets.map(e=>e.id))
  for(const b of sides[other].shots()){
   const shooter=100+sides[other].units.findIndex(u=>u.slot===b.shooter)
   if(visible.has(shooter))s.shots.push({...b,red:true,id:shooter,shooter,covering:null,action:null})
  }
  if(time>=140)s.end=score[side]===score[other]?'Draw':score[side]>score[other]?'Victory':'Defeat'
  return s
 }
 return {city,remote,sample,step,get ended(){return time>=140}}
}
module.exports=conquest
