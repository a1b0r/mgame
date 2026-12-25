// Five metre cells. The same solid cells drive rendering, navigation and shots.
function makeCity(sites,balanced=false){
 const W=300,H=140,grid=new Uint8Array(W*H),owners=new Uint16Array(W*H),changed=new Set(),objects=[],spots=sites.map(()=>[])
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const cell=(i,j)=>i<0||j<0||i>=W||j>=H?1:grid[j*W+i]
 const solid=(x,y)=>cell(Math.floor(x/5),Math.floor(y/5))
 function add(x,y,w,h,kind,z=-1){
  x=Math.round(x/5)*5;y=Math.round(y/5)*5
  const max=kind===7?4:kind===6?6:24,id=objects.length
  objects.push({id,x,y,w,h,kind,z,max,hp:max,stamp:-1})
  for(let j=y/5;j<(y+h)/5;j++)for(let i=x/5;i<(x+w)/5;i++){grid[j*W+i]=kind;owners[j*W+i]=id+1}
 }
 // The two avenues and their courtyards share a layout across all clients.
 const avenues=[130,570]
 const wards=avenues.flatMap((y,row)=>[75,350,640,925].map((x,col)=>({
  x,y,col,row,name:['Foundry','Arcade','North Works','Signal Hill','Mill Yard','Market','Exchange','East Pier'][row*4+col],
  color:[0xc3663c,0x31796e,0x4267a2,0xa27b26][col]
 })))
 for(const [row,y] of avenues.entries())for(const [x,col,name] of [[1210,1,row?'Orchard':'Station'],[1440,3,row?'Breakwater':'East Gate']]){
  wards.push({x,y,col,row,name,color:col===1?0x31796e:0xa27b26})
 }
 function district(p){
  return sites.reduce((best,q,i)=>dist(p,q)<dist(p,sites[best])?i:best,0)
 }
 // Leave streets between blocks and clear courtyards around each objective.
 for(let i=0;i<75;i++)for(let j=0;j<35;j++){
  const x=i*20+10,y=j*20+10
  if(avenues.some(v=>Math.abs(y-v)<20)||wards.some(q=>Math.abs(x-q.x)<65&&Math.abs(y-q.y)<60))continue
  if(sites.some(([a,b])=>Math.abs(x-a)<90&&y>b-105))continue
  if((j>=20&&j<=26)||j===28||j===29||i%7===0||j%6===0)continue
  if(y>145&&y<410&&(i%4>1||j%4>1))continue
  add(x-10,y-10,20,20,1+((i>>1)*17+(j>>1)*31)%5)
 }
 sites.forEach(([x,y],z)=>{
  for(let sign of [-1,1]){
   const place=(offset,dy,w,h,k)=>add(x+sign*offset-(sign<0?w:0),y+dy,w,h,k,z)
   if(balanced){
    for(const dir of [-1,1]){
     const mirror=(offset,dy,w,h,k)=>place(offset,dir>0?dy:-dy-h,w,h,k)
     mirror(44,23,15,20,2+z)
     mirror(16,14,10,5,6)
     mirror(30,46,15,5,6)
    }
    continue
   }
   place(39,-32,15,20,2+z)
   place(10,-48,15,5,6)
   place(15,-13,10,5,6)
   place(28,14,15,5,6)
   place(55,30,15,20,1+z)
  }
 })
 // Cars occupy one by two cells. Keep the centre lanes clear.
 sites.forEach(([x,y],z)=>{
  for(const [a,b] of [[-20,532],[22,479],[25,417],[-62,y+4],[62,y+4]]){
   if(balanced&&Math.abs(b-y)<110&&Math.abs(a)!==62)continue
   add(x+a-2.5,b-5,5,10,7,z)
  }
 })
 // Local rectangle lists are reflected across the river for the opposite side.
 const blocks=[
  [[-45,15,30,20,2],[5,15,35,15,1],[-45,-40,15,25,4],[0,-30,20,15,2],[30,-20,15,5,6]],
  [[-45,15,15,30,2],[30,15,15,30,2],[-15,35,30,10,1],[-45,-35,35,15,3],[10,-35,35,15,3],[-15,15,10,5,6],[5,15,10,5,6]],
  [[-45,15,15,25,1],[-20,15,15,25,2],[5,15,15,25,1],[30,15,15,25,2],[-40,-35,25,15,2],[0,-35,40,15,1]],
  [[-40,15,20,20,4],[20,-35,20,20,5],[-40,-35,40,15,2],[0,20,40,15,2],[5,-20,10,5,6],[-15,15,10,5,6]]
 ]
 for(const q of wards)for(const [a,b,w,h,k] of blocks[q.col]){
  add(q.x+a,q.y+(q.row?-b-h:b),w,h,k)
  objects.at(-1).ward=q
 }
 function ray(x,y,dx,dy,skipBarriers=false){
  let i=Math.floor(x/5),j=Math.floor(y/5),a=dx<0?-1:1,b=dy<0?-1:1
  const u=5/Math.abs(dx),v=5/Math.abs(dy)
  let h=dx?(5*(i+(a>0))-x)/dx:Infinity,k=dy?(5*(j+(b>0))-y)/dy:Infinity
  for(let n=0;n<W+H;n++){
   let t,side
   if(h<k){i+=a;t=h;h+=u;side=0}else{j+=b;t=k;k+=v;side=1}
   const wall=cell(i,j)
   if(wall&&(!skipBarriers||wall<6))return {t,wall,side,object:i>=0&&j>=0&&i<W&&j<H?objects[owners[j*W+i]-1]:null,tex:side?x+t*dx:y+t*dy}
  }
  return {t:2000,wall:1,side:0,tex:0}
 }
 // Pick the first visible surface under the centre of the game's camera.
 function pickSurface([x,y],height,yaw,pitch){
  if(!(pitch<0))return null
  const dx=Math.cos(yaw),dy=Math.sin(yaw),drop=-Math.tan(pitch)
  let t=height/drop
  for(const o of objects){
   if(!o.hp)continue
   const span=interval(o,x,y,dx,dy,t)
   if(!span)continue
   const top=o.kind===7?3.2:o.kind===6?5:14+3*o.kind
   const hit=Math.max(span[0],(height-top)/drop)
   if(hit<span[1])t=hit
  }
  t=intercept(x,y,dx,dy,height,-drop,t)?.t??t
  const u=x+t*dx,v=y+t*dy
  return u>=0&&u<=1500&&v>=0&&v<=700?{point:[u,v],height:height-t*drop}:null
 }
 function open(x,y){
  for(const a of [-1,1])for(const b of [-1,1])if(solid(x+a,y+b))return false
  return true
 }
 function clear(p,q){
  const dx=q[0]-p[0],dy=q[1]-p[1]
  if(!dx&&!dy)return open(...p)
  for(const a of [-1,1])for(const b of [-1,1])if(ray(p[0]+a,p[1]+b,dx,dy).t<=1)return false
  return open(...q)
 }
 // Traversable rubble has a separate vertical collision volume.
 const piles=[]
 function interval(o,x,y,dx,dy,limit){
  if(!dx&&(x<o.x||x>o.x+o.w)||!dy&&(y<o.y||y>o.y+o.h))return null
  let a=dx?(o.x-x)/dx:-Infinity,b=dx?(o.x+o.w-x)/dx:Infinity
  let c=dy?(o.y-y)/dy:-Infinity,d=dy?(o.y+o.h-y)/dy:Infinity
  const enter=Math.max(0,Math.min(a,b),Math.min(c,d)),exit=Math.min(limit,Math.max(a,b),Math.max(c,d))
  return exit>enter?[enter,exit]:null
 }
 function floorAt([x,y]){
  return piles.find(o=>x>=o.x&&x<=o.x+o.w&&y>=o.y&&y<=o.y+o.h)?.top||0
 }
 const eye=(p,low)=>floorAt(p)+(low?1.3:3)
 function intercept(x,y,dx,dy,height,slope,limit){
  let best=limit,object=null
  for(const o of piles){
   const section=interval(o,x,y,dx,dy,best)
   if(!section)continue
   const [a,b]=section
   let t=a
   if(height+slope*a>o.top){
    if(slope>=0)continue
    t=(o.top-height)/slope
   }
   if(t<b&&t<best){best=t;object=o}
  }
  return object?{t:best,object}:null
 }
 function screen(p,q,from,to){
  return intercept(...p,q[0]-p[0],q[1]-p[1],from,to-from,1)
 }
 // The map and navigation share the same piecewise-linear river bed.
 const banks=[[0,457],[100,430],[205,438],[320,477],[410,504],[480,506],[575,480],[645,437],[710,412],[785,417],[880,427],[1000,411],[1080,440],[1220,475],[1350,445],[1500,465]]
 const crossings=[205,480,770,355,645]
 let broken=0,flood=false,bridges=0,terrainVersion=0,strips=[]
 function riverAt(x){
  const i=banks.findIndex(([u],i)=>i&&u>=x)
  if(i<0)return banks.at(-1)[1]
  const [a,b]=banks[i-1],[u,v]=banks[i]
  return b+(x-a)*(v-b)/(u-a)
 }
 function built(i){return flood&&i>=0&&i<5&&(i<3||!!(bridges&(1<<(i-3))))}
 function intact(i){return built(i)&&!(broken&(1<<i))}
 function crossing(x){return crossings.some((u,i)=>intact(i)&&Math.abs(u-x)<15)}
 function water([x,y]){return flood&&Math.abs(y-riverAt(x))<25&&!crossing(x)}
 function setRiver(on,mask=0,damage=on?broken:0){
  if(on===flood&&mask===bridges&&damage===broken)return
  broken=damage
  flood=on;bridges=mask;terrainVersion++;revision++
  const edges=[...banks.map(p=>p[0]),...crossings.flatMap(x=>[x-15,x+15])].sort((a,b)=>a-b)
  strips=[]
  for(let i=1;i<edges.length;i++){
   const x=edges[i-1],w=edges[i]-x
   if(!w||crossing(x+w/2))continue
   const y=riverAt(x)-25
   strips.push({x,w,y,h:50,slope:(riverAt(x+w)-25-y)/w})
  }
 }
 function riverShare([x,y],[u,v]){
  if(!flood||Math.max(y,v)<387||Math.min(y,v)>531)return 0
  if(x===u){
   if(crossing(x))return 0
   const a=riverAt(x)-25
   return y===v?Number(y>a&&y<a+50):Math.max(0,Math.min(Math.max(y,v),a+50)-Math.max(Math.min(y,v),a))/Math.abs(v-y)
  }
  let sum=0
  for(const s of strips){
   if(s.x>=Math.max(x,u)||s.x+s.w<=Math.min(x,u))continue
   const span=interval(s,x,y-s.slope*(x-s.x),u-x,v-y-s.slope*(u-x),1)
   if(span)sum+=span[1]-span[0]
  }
  return sum
 }
 function travel(p,q){
  let factor=1+2*riverShare(p,q)
  for(const o of piles){
   const span=interval(o,...p,q[0]-p[0],q[1]-p[1],1)
   if(span)factor+=1.4*(span[1]-span[0])
  }
  return dist(p,q)*factor
 }
 function fraction(p,q,budget){
  const length=dist(p,q)
  if(length<=budget&&travel(p,q)<=budget)return 1
  if(!flood&&!piles.length||travel(p,q)===length)return budget/length
  let a=0,b=1
  for(let i=0;i<14;i++){
   const k=(a+b)/2
   if(travel(p,[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k])<=budget)a=k
   else b=k
  }
  return a
 }
 const index=([x,y])=>Math.floor(x/5)+W*Math.floor(y/5)
 const point=i=>[(i%W+.5)*5,(Math.floor(i/W)+.5)*5]
 function nearby(p){
  const clamp=(v,max)=>Math.min(max-3,Math.max(3,v))
  const x=clamp(p[0],1500),y=clamp(p[1],700)
  if(open(x,y))return [x,y]
  // Search in map coordinates so a blocked edge cannot wrap to the opposite bank.
  for(let n=1;n<40;n++){
   let best=null,score=Infinity
   for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
    if(Math.max(Math.abs(i),Math.abs(j))!==n)continue
    const a=clamp(x+i*5,1500),b=clamp(y+j*5,700)
    const d=(x-a)**2+(y-b)**2
    if(d<score&&open(a,b)){best=[a,b];score=d}
   }
   if(best)return best
  }
  return free([x,y])
 }
 function free(p){
  if(open(...p))return p.slice()
  const at=index(p)
  for(let n=1;n<40;n++)for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++){
   const q=point(at+j*W+i)
   if(open(...q))return q
  }
  throw Error('No free cell')
 }
 const cost=new Float64Array(grid.length),parent=new Int32Array(grid.length)
 const visited=new Uint32Array(grid.length)
 let searchId=0
 function route(p,goal){
  const q=free(goal)
  if(clear(p,q)&&travel(p,q)<=dist(p,q)+.01)return [q]
  const start=index(p),end=index(q),heap=[]
  // Only reset cells visited by this search, not the entire 42,000 cell field.
  if(++searchId>0xffffffff){visited.fill(0);searchId=1}
  visited[start]=searchId;cost[start]=0
  function push(i,g){
   const item=[i,g,g+Math.hypot(i%W-end%W,Math.floor(i/W)-Math.floor(end/W))]
   let k=heap.length
   while(k&&heap[(k-1)>>1][2]>item[2]){heap[k]=heap[(k-1)>>1];k=(k-1)>>1}
   heap[k]=item
  }
  function pop(){
   const first=heap[0],last=heap.pop()
   if(heap.length){
    let k=0
    while(k*2+1<heap.length){
     let a=k*2+1
     if(a+1<heap.length&&heap[a+1][2]<heap[a][2])a++
     if(heap[a][2]>=last[2])break
     heap[k]=heap[a];k=a
    }
    heap[k]=last
   }
   return first
  }
  push(start,0)
  while(heap.length){
   const [i,g]=pop()
   if(g>cost[i])continue
   if(i===end){
    let raw=[q]
    for(let n=i;n!==start;n=parent[n])raw.push(point(n))
    raw.push(point(start))
    let out=[],a=p
    while(raw.length){
     let n=-1,via=0,last=a
     for(let j=raw.length-1;j>=0;j--){
      via+=travel(last,raw[j]);last=raw[j]
      if(clear(a,last)&&travel(a,last)<=via+.01)n=j
     }
     if(n<0)return []
     a=raw[n];out.push(a);raw.length=n
    }
    if(flood&&clear(p,q)){
     let last=p,total=0
     for(const step of out){total+=travel(last,step);last=step}
     if(travel(p,q)<=total)return [q]
    }
    return out
   }
   const x=i%W,y=Math.floor(i/W)
   for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(cell(x+k,y+j)||cell(x+k,y)||cell(x,y+j))continue
    const n=i+k+j*W,l=g+(j&&k?Math.SQRT2:1)*(1+(floorAt(point(n))?1.4:0)+(flood&&water(point(n))?2:0))
    if(visited[n]===searchId&&l>=cost[n])continue
    visited[n]=searchId
    cost[n]=l;parent[n]=i;push(n,l)
   }
  }
  return []
 }
 for(const o of objects){
  if(o.z<0)continue
  for(const sign of [-1,1])for(const axis of [0,1]){
   const size=[o.w,o.h],mid=[o.x+o.w/2,o.y+o.h/2]
   mid[axis]+=sign*(size[axis]/2+3)
   for(const side of [-1,1]){
    let peek=mid.slice();peek[1-axis]+=side*(size[1-axis]/2+3)
    if(open(...mid)&&open(...peek)&&clear(mid,peek)&&(o.kind===7||dist(peek,sites[o.z])<66))
     spots[o.z].push({hide:mid,peek,object:o})
   }
  }
 }
 let revision=0
 function damage(o,time){
  if(!o||objects[o.id]!==o||!o.hp)return false
  o.hp--;o.stamp=time;changed.add(o);revision++
  if(o.hp)return false
  o.top=o.kind===7?2.1:o.kind===6?2.15:2.4
  piles.push(o)
  for(let j=o.y/5;j<(o.y+o.h)/5;j++)for(let i=o.x/5;i<(o.x+o.w)/5;i++){
   const k=j*W+i
   if(owners[k]===o.id+1){grid[k]=0;owners[k]=0}
  }
  return true
 }
 function snapshot(){return Array.from(changed,o=>({id:o.id,hp:o.hp,stamp:o.stamp}))}
 const homes=[0,0,1,1,2,2,3,3,4,4,0,1,2,3,4,1]
 function home(id,full=true){
  if(!full)return sites.length===5?({'11':3,'20':4}[id.slice(0,2)]??+id[0]):+id[0]
  return homes[+id[0]*2+ +id[1]]
 }
 function startAt(id,side=null){
  const z=home(id),[x,y]=sites[z],row=+id[0]>=5?1:0
  const rank=(id.startsWith('71')?0:+id[1]*2)+ +id[2]
  if(side==null)return nearby([x+(rank-1.5)*16,570+row*36+ +id[2]*10])
  const dir=side?-1:1
  return nearby([x+(rank-1.5)*16*dir,y+dir*(94+row*20)])
 }
 return {home,startAt,wards,avenues,district,built,intact,get broken(){return broken},banks,crossings,riverAt,water,riverShare,setRiver,get flood(){return flood},get bridges(){return bridges},get terrainVersion(){return terrainVersion},piles,interval,intercept,pickSurface,screen,floorAt,eye,travel,fraction,objects,spots,ray,open,clear,free,nearby,dist,route,damage,snapshot,changed,get revision(){return revision}}
}
if(typeof module!=='undefined')module.exports=makeCity

