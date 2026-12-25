const assert=require('node:assert/strict')
const conquest=require('./conquest')
const createRoom=require('./server')
function simulate(){
 for(const side of [0,1]){
  const m=conquest(28),id='001',foe='010'
  for(const i of [0,1]){
   const seat=i===side?id:foe
   m.remote(i,seat,{type:'camera',id:seat})
   m.remote(i,seat,{type:'weapon',index:2})
  }
  assert.equal(m.remote(side,id,{type:'fire',yaw:side?Math.PI/2:-Math.PI/2,pitch:0}),'Target down')
  assert.equal(m.remote(1-side,foe).health[foe],0)
  assert.equal(m.remote(side,id).health[id],100)
  assert.equal(m.remote(1-side,foe,{type:'fire',yaw:0,pitch:0}),'Down')
  for(let i=0;i<7;i++)m.step()
  assert.ok(m.remote(1-side,foe).health[foe]>0)
 }
 const m=conquest(29)
 for(let i=0;i<140;i++){
  m.step()
  const a=m.remote(0,'000'),b=m.remote(1,'000')
  assert.deepEqual(a.score,b.score.slice().reverse())
  assert.deepEqual(a.power,b.enemy)
  assert.deepEqual(a.damage,b.damage)
  assert.deepEqual(a.hp,b.hp.map(n=>100-n))
  assert.ok(a.stats.loss>=b.stats.bots)
 }
 const a=m.remote(0,'000'),b=m.remote(1,'000')
 assert.ok(a.stats.bots&&b.stats.bots&&a.score[0]&&b.score[0])
 assert.equal(a.end,{Victory:'Defeat',Defeat:'Victory',Draw:'Draw'}[b.end])
 console.log('OK: reciprocal fire, respawn, AI, shared damage and 140 seconds of scoring')
}
async function test(){
 simulate()
 const {server,key}=createRoom(true)
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 try{
  const url='http://127.0.0.1:'+server.address().port
  const send=async(p,...commands)=>{
   const response=await fetch(url+'/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,id:p?.id,round:p?.round,join:!p,commands})})
   assert.equal(response.status,200)
   return response.json()
  }
  const a=await send(),b=await send()
  assert.equal(a.state.side,0);assert.equal(b.state.side,1)
  assert.deepEqual((await send(b,{type:'side',side:0})).counts,[2,0])
  assert.deepEqual((await send(b,{type:'side',side:1})).counts,[1,1])
  const cmd={type:'order',id:'01',z:1,base:a.state.v,mode:2}
  const x=await send(a,cmd,{type:'support',kind:'scan',point:[215,255]})
  assert.equal(x.state.orders['010'].mode,2)
  const y=await send(b,{...cmd,z:2,mode:3})
  assert.equal(y.state.orders['010'].mode,3)
  assert.equal(y.state.scans.length,0)
  assert.equal((await send(a)).state.orders['010'].z,1)
  for(const p of [a,b]){
   const q=await send(p,{type:'camera',id:p.slot},{type:'radio',index:3,base:x.state.v,yaw:0,pitch:0})
   assert.equal(q.state.orders['001'].fire,2)
  }
  await send(a,{type:'play'})
  assert.equal((await send(b,{type:'side',side:0})).state.side,1)
  for(let i=2;i<64;i++)assert.equal((await send()).state.side,i%2)
  assert.equal((await send()).error,'Room full')
  assert.deepEqual((await send(a)).counts,[32,32])
  console.log('OK: 64 clients, side selection, map orders, squad radio, private intel and roster lock')
 }finally{server.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
