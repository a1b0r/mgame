const stances=['Auto','Hold','Flank left','Flank right']
const drills=['Standard','Ambush','Suppress','Bounding']
const drillHelp=['','Wait for contact within 45 m or inside Priority. The unit opens fire together for 10 s.','Spend extra rounds to slow enemies and disrupt their aim.','Squadmates take turns firing and moving on contact. Plot a route or choose a flank.']
const fireRules=['Fire at will','Close','Hold fire']
function tacticalLayer(city,sites,troops,pos,nav,record,smoke=[],cache=()=>null){
 let serial=0
 const cursor={},stock={smoke:3,scan:2},scans=[]
 function valid(p){return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=2&&p[0]<=1498&&p[1]>=2&&p[1]<=698}
 function validOrder(c){
  if(![0,1,2,3].includes(c.drill??0)||![0,1,2,3].includes(c.mode??0)||![0,1,2].includes(c.fire??0)||![0,5,10,20].includes(c.delay??0))return false
  if(c.rally!=null&&(!valid(c.rally)||!city.open(...c.rally)||city.dist(c.rally,sites[c.z])>110))return false
  if(c.via!=null&&(!Array.isArray(c.via)||c.via.length>4||!c.via.every(p=>valid(p)&&city.open(...p))))return false
  return (c.anchor==null||c.mode===1&&valid(c.anchor)&&city.open(...c.anchor)&&(city.dist(c.anchor,sites[c.z])<=60||city.district(c.anchor)===c.z))&&(c.focus==null||valid(c.focus))
 }
 function assign(orders,cmd,t){
  for(const id of Object.keys(orders)){
   if(!id.startsWith(cmd.id))continue
   const o=orders[id]
   if(cmd.rally)o.rally=cmd.rally.slice()
   if(cmd.drill){o.drill=cmd.drill;o.group=cmd.n}
   o.mode=cmd.mode??0;o.fire=cmd.fire??0;o.via=structuredClone(cmd.via||[])
   o.focus=cmd.focus?.slice();o.anchor=cmd.anchor?.slice();o.start=t+(cmd.delay||0)
   if(id.length===3){cursor[id]=0;nav.forget(id)}
  }
 }
 function support(c,r,t,body,orders){
  const kind=c.kind,p=c.point
  if(!['scan','smoke'].includes(kind)||!valid(p))return 'Invalid location'
  if(!stock[kind])return 'Out of supplies'
  if(kind==='scan'&&r.length>1)return 'Recon requires platoon command or higher'
  if(r&&city.dist(sites[orders[r].z],p)>110&&!(body&&kind==='smoke'&&city.dist(pos[body],p)<=50))return 'Outside your sector'
  const isSmoke=kind==='smoke'
  stock[kind]--
  if(isSmoke)smoke.push({p:p.slice(),radius:32,until:t+14})
  else launch('scan',p,t)
  record(r,isSmoke?'Smoke screen · 14 s':'Area recon · 18 s')
  return 'Accepted'
 }
 function launch(kind,p,t){
  scans.push({id:++serial,kind,p:p.slice(),radius:kind==='scan'?94:kind==='medic'?36:74,until:t+18})
 }
 function tick(t){
  for(const d of scans){
   if(d.pilot)continue
   const target=d.follow?pos[d.follow]:d.to
   d.prev=d.p.slice()
   if(!target)continue
   const k=Math.min(1,55/Math.max(1,city.dist(d.p,target)))
   d.p=d.p.map((v,i)=>v+(target[i]-v)*k)
   if(k===1)delete d.to
  }
  for(const arr of [smoke,scans])for(let i=arr.length-1;i>=0;i--)if(arr[i].until<=t)arr.splice(i,1)
 }
 function obscured(a,b){
  if(!smoke.length)return false
  const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy
  if(l<64)return false
  return smoke.some(({p,radius})=>{
   const f=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l))
   return (p[0]-a[0]-dx*f)**2+(p[1]-a[1]-dy*f)**2<radius*radius
  })
 }
 function scanned(p){return scans.some(s=>s.kind==='scan'&&city.dist(p,s.p)<=s.radius)&&!blocked(p)}
 function stage(r,o,t){
  if(o.start>t)return {wait:o.start-t}
  if(!o.via?.length)return null
  let i=cursor[r]||0
  while(i<o.via.length){
   const p=o.via[i],ready=cache(p,t)
   const goal=ready==null?p:city.free([p[0]+(+r[2]*2-1)*4,p[1]+(+r[1]*2-1)*4])
   cursor[r]=i
   if(ready===false&&city.dist(pos[r],p)<=18){i++;continue}
   if(city.dist(pos[r],goal)>=3)return {goal,number:i+1}
   if(ready)return {wait:1}
   i++
  }
  cursor[r]=i
  return null
 }
 function view(allowed){
  return {smoke,scans,stock,cursor:Object.fromEntries(Object.entries(cursor).filter(([id])=>allowed(id)))}
 }
 let blocked=()=>false
 function jammed(p){return scans.some(d=>d.kind==='jam'&&city.dist(p,d.p)<=d.radius)}
 return {launch,scans,jammed,setBlock:f=>blocked=f,cursor,stock,validOrder,assign,support,tick,obscured,scanned,stage,view,smoke}
}
if(typeof module!=='undefined')module.exports=tacticalLayer
