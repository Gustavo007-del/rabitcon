import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { attachMeadow } from '../server/meadow.mjs'
import { prepareTerrain, spawn, walkable, canMove } from '../server/terrain.mjs'
import { cabins, forest, height, shore, floorHeight, swimFloor } from '../src/world.js'
import {advanceFlight,takeOff} from '../src/flight.js'
import { checkDoor } from './helpers/doors.mjs'

async function room(t, options) {
  const server = createServer()
  const authenticate=req=>async()=>({profile:{id:req.headers.cookie,name:req.headers.cookie,username:req.headers.cookie},expires:Date.now()+60000})
  const meadow = attachMeadow(server, {authenticate,...options})
  const users=new Map()
  let count=0
  const sockets = new Set()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    for (const socket of sockets) socket.terminate()
    meadow.close()
    await new Promise(resolve => server.close(resolve))
  })
  const host = '127.0.0.1:' + server.address().port
  return async function visit({ token, handshake = true, ...options } = {}) {
    const user=users.get(token)||'player'+(++count)
    const socket = new WebSocket('ws://' + host + '/meadow', { origin: 'http://' + host,headers:{cookie:user}, ...options })
    sockets.add(socket)
    const messages = []
    socket.on('message', raw => messages.push(JSON.parse(raw)))
    const closed = once(socket, 'close').catch(() => [])
    await once(socket, 'open')
    const send = event => socket.send(JSON.stringify(event))
    async function next(type, matches = () => true) {
      const deadline = Date.now() + 5000
      while (Date.now() < deadline) {
        const i = messages.findIndex(m => m.type === type && matches(m))
        if (i >= 0) return messages.splice(i, 1)[0]
        await wait(5)
      }
      assert.fail('Timed out waiting for ' + type + ', socket state ' + socket.readyState)
    }
    const client = { socket, send, closed, next, messages }
    if (handshake) {
      send({ type: 'hello', token })
      client.welcome = await next('welcome')
      client.self = client.welcome.self
      users.set(client.welcome.token,user)
    }
    return client
  }
}

function stepFrom(player) {
  const mm = n => Math.round(n * 1000) / 1000
  return { type: 'move', x: mm(player.x + .6), z: mm(player.z - .5), speed: 4, air: .7, yaw: 1.5 }
}

function checkSpawn({ x, z }, players) {
  assert.ok(walkable(x, z))
  assert.ok(Math.hypot(x, z) >= 12, 'the ridge stays clear for explicit resets')
  assert.ok(forest(x, z) <= .23 && shore(x, z) >= 8, 'open meadow away from water')
  assert.ok(walkable(x, z + 5) && Math.abs(height(x, z + 5) - height(x, z)) <= 1.5, 'camera clearance')
  for (const other of players) assert.ok(Math.hypot(x - other.x, z - other.z) >= 12, 'new rabbits spawn apart')
}

test('the meadow enforces farm proximity and ignores client-supplied positions and scores',async t=>{
  const visit=await room(t)
  const a=await visit()
  a.send({type:'rush',action:'join',x:52.5,z:-248})
  assert.match((await a.next('rush-error')).message,/counter/)
  a.send({type:'rush',action:'pick',plot:0,score:100})
  assert.match((await a.next('rush-error')).message,/Missed/)
  const b=await visit()
  assert.deepEqual(b.welcome.rush.players,[])
})

test('new rabbits see one another and share movement, landing, chat and reset', async t => {
  const visit = await room(t)
  const alice = await visit(), bob = await visit()
  checkSpawn(alice.self, [])
  assert.deepEqual(alice.welcome.players, [])
  assert.equal(alice.welcome.resumed, false)
  assert.notEqual(alice.self.color, bob.self.color)
  checkSpawn(bob.self, [alice.self])
  assert.deepEqual(bob.welcome.players, [alice.self])
  assert.deepEqual(await alice.next('join'), { type: 'join', player: bob.self })
  assert.equal('token' in bob.self, false)
  const move = stepFrom(alice.self)
  alice.send({ ...move, id: bob.self.id, name: 'Impostor' })
  const { type, ...pose } = move
  assert.deepEqual((await bob.next('moves')).players, [{ id: alice.self.id, ...pose }])
  assert.equal(alice.messages.some(m => m.type === 'moves'), false)
  const stop = (await bob.next('moves')).players[0]
  assert.equal(stop.air, 0)
  assert.equal(stop.speed, 0)
  alice.send({ type: 'chat', text: '  Hello\nthere 🌱 ', id: bob.self.id, name: 'Impostor' })
  const chat = await bob.next('chat')
  assert.deepEqual(await alice.next('chat'), chat)
  assert.equal(chat.text, 'Hello\nthere 🌱')
  assert.equal(chat.name, alice.self.name)
  assert.equal(chat.id, alice.self.id)
  alice.send({ type: 'reset' })
  assert.deepEqual((await alice.next('position')).player, { ...alice.self, x: 0, z: 0 })
  assert.equal((await bob.next('moves')).players[0].x, 0)
})

test('kiss invitations are private, require a nearby partner and can only be accepted once',async t=>{
  const visit=await room(t)
  const a=await visit(),b=await visit(),watcher=await visit()
  const kiss={type:'action',action:'kiss',target:b.self.id}
  a.send(kiss)
  assert.match((await a.next('error')).message,/together/)
  for(const client of [a,b]){
    client.send({type:'reset'})
    await client.next('position')
  }
  a.send(kiss)
  const invite=await b.next('kiss-invite')
  assert.equal(invite.id,a.self.id)
  assert.ok(invite.ttl>0&&invite.ttl<=10000)
  const reply={type:'kiss-reply',token:invite.token,accept:true}
  watcher.send(reply)
  b.send({...reply,token:'invalid'})
  b.send({type:'ping'})
  await b.next('pong')
  assert.ok(!watcher.messages.some(m=>m.type==='kiss-invite'||m.type==='action'))
  b.send(reply)
  b.send(reply)
  for(const client of [a,b,watcher]){
    const event=await client.next('action')
    assert.deepEqual([event.action,event.id,event.target],['kiss',a.self.id,b.self.id])
    assert.ok(!client.messages.some(m=>m.type==='action'))
  }
  b.send({...kiss,target:a.self.id})
  const second=await a.next('kiss-invite')
  a.send({type:'move',x:0,z:0,yaw:0,speed:0,air:.5})
  a.send({...reply,token:second.token})
  assert.match((await a.next('error')).message,/ground/)
  b.send({type:'action',action:'kiss'})
  assert.equal((await watcher.next('action')).target,undefined)
  b.socket.close()
  await a.next('leave',m=>m.id===b.self.id)
})

test('jetpack arcs into level flight, then settles onto the water without snapping to shore',()=>{
  prepareTerrain()
  const f=takeOff({x:0,z:0,yaw:0}),start=f.y
  const step=(powered=true)=>advanceFlight(f,1/60,0,powered,canMove)
  step()
  assert.ok(f.z<0&&f.y>start)
  const initialSlope=(f.y-start)/-f.z
  for(let i=1;i<120;i++)step()
  const last={z:f.z,y:f.y}
  for(let i=0;i<30;i++)step()
  assert.ok((f.y-last.y)/(last.z-f.z)<initialSlope*.25)
  const cruiseY=f.y
  assert.equal(cruiseY,start+16)
  for(let i=0;i<510;i++){
    const z=f.z
    step()
    assert.ok(f.z<z)
    assert.equal(f.y,cruiseY)
  }
  assert.ok(floorHeight(f.x,f.z)<0)
  let landed=false
  for(let i=0;i<900&&!landed;i++){
    const prev=f.y
    landed=step(false)
    assert.ok(Math.abs(f.y-prev)<.4)
  }
  assert.ok(landed&&canMove(f.x,f.z))
  assert.equal(f.y,swimFloor)
  assert.equal(f.y,floorHeight(f.x,f.z))
  const swimmer={x:f.x,z:f.z}
  assert.deepEqual(spawn(new Map(),swimmer),swimmer)
  const beside=spawn(new Map([['other',{player:swimmer}]]),swimmer)
  assert.ok(Math.abs(beside.x-f.x)>=1.25&&floorHeight(beside.x,beside.z)===swimFloor)
})

test('a glide brakes before the bank, while land releases still land on the meadow',()=>{
  prepareTerrain()
  for(const z of [-87,0]){
    const f=takeOff({x:0,z,yaw:Math.PI,speed:14,air:16})
    let landed=false
    for(let i=0;i<300&&!landed;i++)landed=advanceFlight(f,1/60,Math.PI,false,canMove)
    assert.ok(landed&&f.z>z&&f.speed===0)
    if(z<0)assert.equal(f.y,swimFloor)
    else assert.ok(walkable(f.x,f.z))
  }
})

test('the room shares forward flight and rejects unowned, overspeed and impossible climbs',async t=>{
  const authenticate=req=>async()=>({profile:{id:req.headers.cookie,name:'Pilot',
    unlockedItems:req.headers.cookie==='player1'?['jetpack']:[]},expires:Date.now()+60000})
  const visit=await room(t,{authenticate})
  const pilot=await visit(),observer=await visit()
  const boost={type:'move',yaw:0,speed:5,air:1.1,boosting:true}
  observer.send({...boost,x:observer.self.x,z:observer.self.z})
  assert.equal((await observer.next('position')).player.air,0)
  const move={...boost,x:pilot.self.x,z:pilot.self.z-.35}
  pilot.send({...move,x:pilot.self.x,z:pilot.self.z,air:0,speed:0,boosting:false,deploy:.55})
  const mounting=(await observer.next('moves')).players[0]
  assert.deepEqual([mounting.deploy,mounting.boosting,mounting.air],[.55,false,0])
  pilot.send(move)
  const climb=(await observer.next('moves')).players[0]
  assert.equal(climb.deploy,1)
  assert.deepEqual([climb.air,climb.boosting,climb.speed],[1.1,true,5])
  const next={...move,air:2,z:move.z-.4,speed:7}
  pilot.send(next)
  const forward=(await observer.next('moves')).players[0]
  assert.ok(forward.z<climb.z&&forward.air>climb.air&&forward.boosting)
  pilot.send({...next,speed:25})
  assert.equal((await pilot.next('position')).player.air,2)
  pilot.send({...next,air:50})
  assert.equal((await pilot.next('position')).player.air,2)
  pilot.send({...next,air:0,speed:0,boosting:false})
  const ground=(await observer.next('moves')).players[0]
  assert.equal(ground.deploy,0)
  assert.deepEqual([ground.air,ground.boosting,ground.x,ground.z],[0,false,forward.x,forward.z])
})

test('occupied resets and returns choose a nearby spot without stacking rabbits', async t => {
  const visit = await room(t)
  const alice = await visit(), bob = await visit()
  alice.send({ type: 'reset' })
  assert.equal((await alice.next('position')).player.x, 0)
  bob.send({ type: 'reset' })
  const reset = (await bob.next('position')).player
  assert.ok(Math.abs(reset.x) >= 1.25 && Math.abs(reset.x) <= 1.5)
  assert.equal(reset.z, 0)
  assert.ok(walkable(reset.x, reset.z))
  assert.equal((await alice.next('moves')).players[0].x, reset.x)
  alice.send({ type: 'leave' })
  await bob.next('leave')
  bob.send({ type: 'reset' })
  assert.equal((await bob.next('position')).player.x, 0)
  const back = await visit({ token: alice.welcome.token })
  assert.equal(back.self.id, alice.self.id)
  assert.notEqual(back.self.x, 0)
  assert.equal(back.self.z, 0)
  assert.ok(walkable(back.self.x, back.self.z))
})

test('leave and broken sockets disappear immediately, tokens resume safely and expire', async t => {
  const visit = await room(t, { resumeMs: 800 })
  const alice = await visit(), bob = await visit()
  const token = alice.welcome.token
  const move = stepFrom(alice.self)
  alice.send(move)
  alice.send({ type: 'voice', enabled: true })
  await bob.next('voice')
  alice.send({ type: 'leave' })
  assert.equal((await bob.next('leave')).id, alice.self.id)
  assert.equal((await alice.closed)[0], 1000)
  const resumed = await visit({ token })
  assert.equal(resumed.welcome.resumed, true)
  assert.deepEqual(resumed.self, { ...alice.self, x: move.x, z: move.z, yaw: move.yaw })
  const replacement = await visit({ token })
  assert.equal((await resumed.closed)[0], 4001)
  assert.equal((await bob.next('leave')).id, alice.self.id)
  assert.deepEqual(replacement.self, resumed.self)
  assert.deepEqual(replacement.welcome.players, [bob.self])
  replacement.send({ type: 'ping' })
  await replacement.next('pong')
  replacement.socket.terminate()
  assert.equal((await bob.next('leave')).id, alice.self.id)
  await wait(850)
  const fresh = await visit({ token })
  assert.equal(fresh.welcome.resumed, false)
  assert.equal(fresh.self.id, alice.self.id)
  assert.deepEqual(fresh.welcome.players, [bob.self])
})

test('heartbeat removes an unresponsive connection while healthy clients stay online', async t => {
  const visit = await room(t, { heartbeatMs: 500 })
  const observer = await visit(), stale = await visit({ autoPong: false })
  assert.equal((await observer.next('leave')).id, stale.self.id)
  const sent=Date.now()
  observer.send({ type: 'ping' })
  const {now}=await observer.next('pong')
  assert.ok(now>=sent && now<=Date.now())
})

test('invalid frames, chat spam, cross-origin connections and impossible poses are rejected', async t => {
  const visit = await room(t)
  await assert.rejects(visit({ origin: 'https://different.example' }), /403/)
  const observer = await visit(), bad = await visit()
  const move = stepFrom(bad.self)
  bad.socket.send('{')
  await bad.next('error')
  for (const fields of [{ x: null }, { air: 99 }, { z: -500 }, { speed: -1 }, { yaw: 'x' }, { x: bad.self.x + 20 }]) {
    bad.send({ ...move, ...fields })
    assert.deepEqual((await bad.next('position')).player, bad.self)
  }
  for (const text of [' ', 'a'.repeat(181), '\u200b', 'a', 'b', 'c']) bad.send({ type: 'chat', text })
  for (let i = 0; i < 4; i++) await bad.next('error')
  for (const text of ['a', 'b']) assert.equal((await observer.next('chat')).text, text)
  bad.socket.send('x'.repeat(25000))
  assert.equal((await bad.closed)[0], 1009)
  await observer.next('leave')
  assert.equal(observer.messages.some(m => ['moves', 'chat'].includes(m.type)), false)
  const binary = await visit()
  binary.socket.send(Buffer.from('hello'))
  assert.equal((await binary.closed)[0], 1003)
  const spam = await visit()
  for (let i = 0; i < 10; i++) spam.send({})
  assert.equal((await spam.closed)[0], 1008)
  assert.equal(walkable(-9, -17), false)
  assert.equal(walkable(-8.1, 1.1), false)
  assert.equal(walkable(27, -150), false)
  assert.equal(walkable(282, 0), false)
})

test('every cabin has a passable open entrance, solid walls and a closed barrier',()=>{
  prepareTerrain()
  for(const [i,[x,z,a,s]] of cabins.entries()){
    const open={[i]:{open:true}}
    const clear=(u,v,doors)=>walkable(x+u*Math.cos(a)+v*Math.sin(a),z-u*Math.sin(a)+v*Math.cos(a),doors)
    for(let d=0;d<3.135*s+2;d+=.08)assert.ok(clear(0,d,open),'cabin '+i)
    assert.equal(clear(0,3.1*s,[]),false)
    assert.equal(clear(2.34*s,0,open),false)
    assert.equal(clear(0,-2.87*s,open),false)
    assert.equal(clear(1.7*s,4.1*s,open),false)
  }
})

test('door state, proximity and safe entry are enforced for the room',async t=>{
  const visit=await room(t)
  await checkDoor(await visit(),await visit(),visit)
})

test('vines pin a nearby grounded target, restore late joiners and release on the server clock', async t => {
  const visit=await room(t)
  const a=await visit(), b=await visit(), c=await visit()
  const cast=(client,target)=>client.send({type:'vine',target:target.self.id,by:'someone else',until:Infinity})
  cast(c,c)
  await c.next('vine-error')
  cast(c,a)
  await c.next('vine-error')
  for(const client of [a,b,c]){
    client.send({type:'reset'})
    await client.next('position')
  }
  const move={type:'move',x:1.4,z:0,yaw:0,speed:0,air:.3}
  b.send(move)
  await a.next('moves',e=>e.players.some(p=>p.id===b.self.id&&p.air>.2))
  cast(a,b)
  await a.next('vine-error')
  b.send({...move,air:0})
  await a.next('moves',e=>e.players.some(p=>p.id===b.self.id&&!p.air))
  cast(a,b)
  const {vine,ready}=await a.next('vine')
  assert.equal(vine.by,a.self.id)
  assert.equal(vine.until-vine.start,3550)
  assert.equal(ready-vine.start,12000)
  assert.deepEqual((await b.next('vine')).vine,vine)
  assert.deepEqual((await c.next('vine')).vine,vine)
  b.send({...move,x:2})
  b.send({type:'reset'})
  const pinned=(await b.next('position')).player
  assert.equal(pinned.x,vine.x)
  assert.equal(pinned.air,0)
  cast(b,a)
  await b.next('vine-error')
  const late=await visit()
  assert.deepEqual(late.welcome.players.find(p=>p.id===b.self.id).vine,vine)
  await wait(vine.until-Date.now()+60)
  b.send({...move,x:2,air:0})
  await a.next('moves',e=>e.players.some(p=>p.id===b.self.id&&p.x===2))
  cast(a,c)
  assert.match((await a.next('vine-error')).message,/resting/)
  cast(c,b)
  assert.match((await c.next('vine-error')).message,/protected/)
  cast(c,a)
  await a.next('vine')
  a.socket.close()
  await b.next('leave',m=>m.id===a.self.id)
  const back=await visit({token:a.welcome.token})
  assert.equal(back.self.vine,undefined)
  assert.equal(back.self.vineReady,ready)
})

test('only selected players receive group messages, voice presence and signals', async t => {
  const visit = await room(t)
  const a = await visit(), b = await visit(), c = await visit(), outsider = await visit()
  const members = [c.self.id, b.self.id, a.self.id]
  outsider.send({type:'chat',members,text:'invalid'})
  await outsider.next('error')
  a.send({type:'chat',members,text:'private'})
  for(const client of [a,b,c]){
    const packet=await client.next('chat')
    assert.equal(packet.text,'private')
    assert.deepEqual(packet.members,[...members].sort())
  }
  outsider.send({type:'voice',enabled:true})
  await outsider.next('voice')
  for(const client of [a,b]){
    client.send({type:'voice',enabled:true,members})
    await c.next('voice',m=>m.id===client.self.id && !!m.members)
  }
  const late=await visit()
  assert.equal(late.welcome.players.find(p=>p.id===a.self.id).voice,false)
  const data={description:{type:'offer',sdp:'v=0\r\n'}}
  for(const to of [outsider.self.id,b.self.id])a.send({type:'signal',to,data})
  assert.equal((await b.next('signal')).from,a.self.id)
  a.send({type:'chat',text:'public'})
  assert.equal((await outsider.next('chat')).text,'public')
  assert.ok(!outsider.messages.some(m=>m.members||m.type==='signal'))
})

test('voice is opt-in, relays only valid signals to one listener and frees seats on exit', async t => {
  const visit = await room(t)
  const people = await Promise.all(Array.from({ length: 9 }, () => visit()))
  const [alice, bob, other] = people
  const offer = { description: { type: 'offer', sdp: 'v=0\r\n' } }
  const ice = { candidate: { candidate: 'candidate:example', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: null } }
  const signal = data => alice.send({ type: 'signal', from: other.self.id, to: bob.self.id, data })
  for (const person of people) {
    assert.equal(person.self.voice, false)
    person.send({ type: 'voice', enabled: true })
    const result = await person.next('voice', m => m.id === person.self.id)
    assert.equal(result.enabled, person !== people[8])
    if (person === alice) {
      signal(offer)
      alice.send({ type: 'ping' })
      await alice.next('pong')
    }
  }
  assert.match((await people[8].next('error')).message, /full/)
  signal({ description: { type: 'answer', sdp: 'x'.repeat(17000) } })
  signal({ candidate: { candidate: 'x'.repeat(2049) } })
  signal({ candidate: { candidate: 'x', sdpMLineIndex: -1 } })
  signal({ ...offer, hidden: 'private' })
  signal(ice)
  for (const data of [offer, ice]) {
    assert.deepEqual(await bob.next('signal'), { type: 'signal', from: alice.self.id, data })
  }
  bob.send({ type: 'voice', enabled: false })
  await alice.next('voice', m => m.id === bob.self.id && !m.enabled)
  signal(offer)
  alice.send({ type: 'chat', text: 'hello' })
  for (const person of people) {
    await person.next('chat')
    assert.equal(person.messages.some(m => m.type === 'signal'), false)
  }
  people[8].send({ type: 'voice', enabled: true })
  assert.equal((await people[8].next('voice', m => m.id === people[8].self.id)).enabled, true)
})

test('a full meadow has unique safe spawns, stable names and a bounded player count', async t => {
  const visit = await room(t)
  const clients = await Promise.all(Array.from({ length: 64 }, () => visit()))
  const players = clients.map(c => c.self)
  assert.equal(new Set(players.map(p => p.name)).size, 64)
  assert.equal(new Set(players.map(p => p.id)).size, 64)
  for (const p of players) checkSpawn(p, players.filter(q => q !== p))
  const extra = await visit({ handshake: false })
  extra.send({ type: 'hello' })
  assert.match((await extra.next('error')).message, /full/)
  assert.equal((await extra.closed)[0], 1013)
  clients[0].socket.close()
  await clients[1].next('leave')
  const next = await visit()
  assert.equal(next.welcome.players.length, 63)
  assert.equal(players.some(p => p.name === next.self.name), false)
  checkSpawn(next.self, next.welcome.players)
})

test('repeated random misses still give all 64 visitors separate meadow positions', t => {
  prepareTerrain()
  const online = new Map()
  // Force the random candidate to be the reserved ridge every time.
  t.mock.method(Math, 'random', () => .5)
  for (let i = 0; i < 64; i++) {
    const player = spawn(online)
    checkSpawn(player, [...online.values()].map(p => p.player))
    online.set(i, { player })
  }
})
