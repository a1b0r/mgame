function createArsenal(){
 const weapons=[
 {name:'Carbine',sound:'rifle',size:12,damage:3,range:155,delay:165,load:2,kick:1,drift:1,zoom:1.65,barrel:1.15},
 {name:'SMG',sound:'smg',size:30,damage:2,range:85,delay:85,load:2,kick:.53,drift:1.37,zoom:1.3,barrel:.91},
 {name:'Marksman',sound:'dmr',size:6,damage:5,range:245,delay:820,load:3,kick:1.85,drift:.63,zoom:3.5,barrel:1.52},
 {name:'Shotgun',sound:'pump',size:5,damage:6,range:48,delay:710,load:1,kick:2.15,drift:1.1,zoom:1.15,barrel:1.29,shell:true}
]
 // Preferred engagement bands overlap. Keep the current gun near a boundary.
 const bands=[
  {min:43,max:93,ideal:68,burst:2,rest:2},
  {min:16,max:50,ideal:33,burst:5,rest:2},
  {min:85,max:170,ideal:110,burst:1,rest:3},
  {min:0,max:21,ideal:13,burst:1,rest:2}
 ]
 function create(){
  return {weapon:0,mags:weapons.map(w=>w.size),changed:-10,ready:0,reload:0}
 }
 function choose(b,d,time){
  const old=b.weapon,band=bands[old]
  if(time>=b.reload&&b.reload){
   b.mags[old]=weapons[old].shell?b.mags[old]+1:weapons[old].size
   b.reload=0
  }
  if(!Number.isFinite(d)||d>245)return
  const best=d<=18?3:d<=46?1:d<=89?0:2
  if(old===best)return
  if(d<=weapons[old].range&&b.mags[old]&&(time-b.changed<2||d>=band.min&&d<=band.max))return
  if(!b.mags[best]&&b.mags[old]&&d<=weapons[old].range)return
  b.weapon=best;b.changed=time
  b.reload=b.mags[best]?0:time+weapons[best].load
 }
 function consume(b,time,extra=0){
  const i=b.weapon,gun=weapons[i],band=bands[i]
  if(b.ready>time||b.reload||!b.mags[i])return 0
  const rounds=Math.min(band.burst+extra,b.mags[i])
  b.mags[i]-=rounds
  b.ready=time+band.rest
  if(!b.mags[i])b.reload=time+gun.load
  return rounds
 }
 function power(gun,d){
  return gun.shell?Math.max(1,gun.damage-Math.floor(d/10)):gun.damage
 }
 function profile(b){
  const i=b.weapon
  return {...bands[i],weapon:i,range:weapons[i].range,reloading:!!b.reload}
 }
 function cost(g,d){
  if(!g)return 0
  const outside=Math.max(g.min-d,0,d-g.max)
  return Math.abs(d-g.ideal)*.38+outside*.88+Math.max(0,d-g.range)*2
 }
 return {weapons,create,choose,consume,power,profile,cost}
}
const arsenal=createArsenal()
if(typeof module!=='undefined')module.exports=arsenal
