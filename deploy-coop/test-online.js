const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const createRoom=require('./server')
async function run(pvp){
 const room=createRoom(pvp,true),{server,key}=room
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 let bridge
 try{
  const local='http://127.0.0.1:'+server.address().port
  let guest=local
  if(process.argv.includes('--public')){
   bridge=await room.connect(()=>{})
   const invite=new URL(bridge.invite)
   assert.equal(invite.hash,'#coop='+key)
   guest=invite.origin
  }
  const send=async(url,input)=>{
   const res=await fetch(url+'/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,...input}),signal:AbortSignal.timeout(9000)})
   assert.equal(res.status,200)
   assert.equal(res.headers.get('content-encoding'),'gzip')
   return res.json()
  }
  const host=await send(local,{join:true,joinId:randomUUID(),seq:1})
  const request={join:true,joinId:randomUUID(),seq:1}
  const friend=await send(guest,request)
  assert.equal((await send(guest,request)).id,friend.id)
  assert.ok(host.host&&!friend.host&&friend.internet)
  assert.deepEqual(friend.counts,pvp?[1,1]:[2,0])
  assert.equal(friend.invite,bridge?guest+'/#coop='+key:'')
  const go={round:host.round,id:host.id,seq:2,commands:[{type:'play'}]}
  assert.ok((await send(local,go)).running)
  assert.ok((await send(local,go)).running)
  const move={id:friend.id,round:friend.round,seq:2,commands:[{type:'camera',id:friend.slot},{type:'move',dx:1,dy:0,dt:.05}]}
  const first=await send(guest,move)
  assert.equal(first.state.body,friend.slot)
  assert.ok(first.running&&first.state.manual)
  assert.deepEqual((await send(guest,move)).state.pos,first.state.pos)
  const check=await send(local,{id:host.id,seq:3})
  assert.deepEqual(check.counts,friend.counts)
  console.log('OK',pvp?'PvP':'Co-op',bridge?'public HTTPS':'loopback','join, gzip, retry, movement, clock')
 }finally{bridge?.stop();server.close();server.closeAllConnections()}
}
run(false).then(()=>run(true)).catch(e=>{console.error(e);process.exitCode=1})
