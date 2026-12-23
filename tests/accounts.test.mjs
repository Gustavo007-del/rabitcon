import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {WebSocket} from 'ws'
import {accounts} from '../server/accounts.mjs'
import {attachMeadow} from '../server/meadow.mjs'

test('register, authenticate, restore profile and reject duplicate or unauthenticated rabbits',async t=>{
  const auth=accounts({filename:':memory:',url:process.env.MEADOW_TEST_DATABASE_URL,secure:false})
  const server=createServer(auth.handle)
  const meadow=attachMeadow(server,auth)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  t.after(async()=>{meadow.close();server.close();await auth.close()})
  const post=(body,cookie='')=>fetch(base,{method:'POST',headers:{origin:base,'Content-Type':'application/json',cookie},body:JSON.stringify(body)})
  const user={username:'qa_'+randomBytes(7).toString('hex'),name:'Fern',password:'🌸\n A',gender:'female',action:'register'}
  assert.equal((await post({...user,password:''})).status,400)
  const result=await post(user)
  assert.equal(result.status,200)
  const {player}=await result.json()
  assert.equal(player.name,'Fern')
  assert.equal(player.gender,'female')
  assert.deepEqual([player.level,player.xp,player.unlockedItems,player.progression],[1,0,[],{}])
  assert.equal((await post({...user,username:user.username.toUpperCase()})).status,409)
  assert.equal((await post({...user,action:'login',password:'y'})).status,401)
  const cookie=result.headers.get('set-cookie').split(';')[0]
  assert.match(result.headers.get('set-cookie'),/HttpOnly/)
  const session=async()=> (await (await fetch(base,{headers:{cookie}})).json()).player
  assert.deepEqual(await session(),player)
  async function open(value){
    const socket=new WebSocket(base.replace('http','ws')+'/meadow',{origin:base,headers:{cookie:value}})
    await once(socket,'open')
    socket.send(JSON.stringify({type:'hello',id:'fake',name:'Fake'}))
    return socket
  }
  assert.equal((await once(await open(''),'close'))[0],4401)
  const first=await open(cookie)
  const welcome=JSON.parse((await once(first,'message'))[0])
  assert.equal(welcome.self.id,player.id)
  assert.equal(welcome.self.name,player.name)
  assert.equal(welcome.self.username,user.username)
  assert.equal(welcome.self.gender,'female')
  assert.equal(welcome.self.color,'#f6bdd5')
  assert.equal((await once(await open(cookie),'close'))[0],4409)
  first.close()
  await once(first,'close')
  assert.equal((await post({action:'logout'},cookie)).status,200)
  assert.equal(await session(),null)
  assert.equal((await once(await open(cookie),'close'))[0],4401)
  const login=await post({...user,action:'login'})
  const restored=(await login.json()).player
  assert.deepEqual({...restored,lastLogin:player.lastLogin},player)
  await post({action:'logout'},login.headers.get('set-cookie').split(';')[0])
})

test('jetpack purchase is persistent and charged only once',async t=>{
  const auth=accounts({filename:':memory:',secure:false})
  const server=createServer(auth.handle)
  const meadow=attachMeadow(server,{authenticate:auth.authenticate})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{meadow.close();server.close();await auth.close()})
  const base='http://127.0.0.1:'+server.address().port
  const post=(body,cookie='')=>fetch(base,{method:'POST',headers:{origin:base,'Content-Type':'application/json',cookie},body:JSON.stringify(body)})
  const registered=await post({action:'register',username:'pilot_'+randomBytes(5).toString('hex'),name:'Pilot',gender:'other',password:'x'})
  assert.equal(registered.status,200)
  const cookie=registered.headers.get('set-cookie').split(';')[0]
  const buy=()=>post({action:'purchase',productId:'jetpack'},cookie)
  const first=await buy()
  assert.equal(first.status,200)
  assert.equal((await first.json()).player.balance,200)
  const again=await buy()
  assert.equal(again.status,200)
  const persisted=(await again.json()).player
  assert.deepEqual(persisted.unlockedItems,['jetpack'])
  assert.equal(persisted.balance,200)
  assert.equal((await post({action:'purchase',productId:'unknown'},cookie)).status,400)
  assert.equal((await buy().then(r=>r.json())).player.id,persisted.id)
  const socket=new WebSocket(base.replace('http','ws')+'/meadow',{origin:base,headers:{cookie}})
  await once(socket,'open')
  socket.send(JSON.stringify({type:'hello'}))
  const welcome=JSON.parse((await once(socket,'message'))[0])
  assert.equal(welcome.self.jetpack,true)
  socket.close()
  await once(socket,'close')
})

test('Aqua Archer pays a verified catch once, even when finish is retried concurrently',async t=>{
  const {traceShot}=await import('../src/archer-round.js')
  const auth=accounts({filename:':memory:',secure:false})
  const server=createServer(auth.handle)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  t.after(async()=>{server.close();await auth.close()})
  const post=(body,cookie='')=>fetch(base,{method:'POST',headers:{origin:base,'Content-Type':'application/json',cookie},body:JSON.stringify(body)})
  assert.equal((await post({action:'archer-start'})).status,401)
  const registered=await post({action:'register',username:'angler',name:'Angler',gender:'other',password:'test'})
  assert.equal(registered.status,200)
  const cookie=registered.headers.get('set-cookie').split(';')[0]
  const {roundId}=await (await post({action:'archer-start'},cookie)).json()
  let shot
  for(let x=-.9;x<.9 && !shot;x+=.05)for(let y=-.75;y<.9;y+=.05){
    const candidate={at:0,x,y,aspect:1.6,power:1}
    if(traceShot(candidate,[]).hitIndex===2){shot=candidate;break}
  }
  assert.ok(shot)
  const finish={action:'archer-finish',roundId,end:1000,shots:[shot]}
  assert.equal((await post(finish,cookie)).status,400)
  await new Promise(resolve=>setTimeout(resolve,5100))
  const responses=await Promise.all([post(finish,cookie),post(finish,cookie)])
  for(const response of responses){
    assert.equal(response.status,200)
    const result=await response.json()
    assert.deepEqual([result.count,result.points,result.cash,result.player.balance],[1,60,6,506])
  }
  const saved=await (await fetch(base,{headers:{cookie}})).json()
  assert.equal(saved.player.balance,506)
})
