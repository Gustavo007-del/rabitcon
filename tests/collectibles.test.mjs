import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {accounts} from '../server/accounts.mjs'
import {attachMeadow} from '../server/meadow.mjs'
import {prepareTerrain,walkable} from '../server/terrain.mjs'
import {cabinAt,shore} from '../src/world.js'
import {available,bagState,changeBag,sites} from '../src/collectibles.js'

const spot=kind=>sites.find(p=>p.kind===kind)
const fresh={balance:500,unlockedItems:[],progression:{other:37}}
const collect=(profile,kind,time=1000)=>changeBag(profile,'collect',spot(kind).id,time)
const use=(profile,kind)=>changeBag(profile,'use',kind,1001)

test('every find is reachable above water and outside buildings',()=>{
  prepareTerrain()
  assert.equal(new Set(sites.map(s=>s.id)).size,sites.length)
  for(const {x,z,id} of sites){
    assert.ok(walkable(x,z)&&shore(x,z)>1.5&&cabinAt(x,z)===-1,id)
    assert.ok(!sites.some(s=>s.id!==id&&Math.hypot(s.x-x,s.z-z)<3),id)
  }
})

test('healing, nonlethal thorns, item use and personal cooldowns',()=>{
  const full=collect(fresh,'heart').player
  assert.equal(bagState(full).counts.heart,1)
  assert.ok(use(full,'heart').error)
  assert.ok(collect(full,'heart').error)
  assert.equal(available(bagState(full),spot('heart'),301000),true)
  assert.equal(available(bagState(fresh),spot('heart'),1000),true)
  const hurt=collect(full,'briar').player
  assert.equal(bagState(hurt).health,85)
  const fed=use(collect(hurt,'carrot').player,'carrot').player
  assert.equal(bagState(fed).health,95)
  assert.ok(use(fed,'carrot').error)
  const healed=use(fed,'heart').player
  assert.equal(bagState(healed).health,100)
  assert.equal(bagState(healed).counts.heart,0)
  const auto=collect(hurt,'heart',301000).player
  assert.equal(bagState(auto).health,100)
  assert.equal(bagState(auto).counts.heart,1)
  let low=hurt
  for(let i=1;i<=8;i++)low=collect(low,'briar',1000+i*60000).player
  assert.equal(bagState(low).health,1)
  assert.equal(low.progression.other,37)
  assert.deepEqual(fresh.progression,{other:37})
})

test('wallet, crystal trade and all jetpack sites share permanent ownership',()=>{
  const richer=collect(fresh,'coin').player
  const gem=collect(richer,'crystal').player
  assert.equal(gem.balance,505)
  const paid=use(gem,'crystal').player
  assert.equal(paid.balance,525)
  assert.ok(use(paid,'crystal').error)
  const gear=collect(paid,'jetpack').player
  assert.equal(gear.balance,525)
  assert.deepEqual(gear.unlockedItems,['jetpack'])
  for(const point of sites.filter(p=>p.kind==='jetpack')){
    assert.equal(available(bagState(gear),point,1e12),false)
    assert.ok(changeBag(gear,'collect',point.id,1e12).error)
  }
})

test('authenticated pickup checks current pose and saves once across concurrent requests',{timeout:15000},async t=>{
  const auth=accounts({filename:':memory:',secure:false})
  const server=createServer(auth.handle)
  const meadow=attachMeadow(server,auth)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const res=await fetch(origin,{method:'POST',headers:{origin,'Content-Type':'application/json'},
    body:JSON.stringify({name:'Scout',username:'scout',gender:'other',password:'s',action:'register'})})
  const cookie=res.headers.get('set-cookie').split(';')[0]
  const ws=new WebSocket(origin.replace('http','ws')+'/meadow',{origin,headers:{cookie}})
  t.after(async()=>{ws.terminate();meadow.close();server.close();await auth.close()})
  await once(ws,'open')
  const send=data=>ws.send(JSON.stringify(data))
  async function ask(packet,type='bag'){
    send(packet)
    for(;;){
      const result=JSON.parse((await once(ws,'message'))[0])
      if(result.type===type)return result
    }
  }
  const {self}=await ask({type:'hello'},'welcome')
  assert.ok(!('progression' in self))
  await ask({type:'reset'},'position')
  const loot={type:'bag',action:'collect',id:spot('heart').id}
  assert.ok((await ask({...loot,id:spot('jetpack').id,x:99,z:-7})).error)
  assert.ok((await ask({...loot,id:'made-up'})).error)
  const move={type:'move',x:-1,z:-3.2,yaw:0,speed:0}
  send({...move,air:.4})
  assert.ok((await ask(loot)).error)
  send({...move,air:0})
  const result=await ask({...loot,balance:9999,health:400})
  assert.equal(result.player.balance,500)
  assert.equal(bagState(result.player).counts.heart,1)
  assert.ok((await ask(loot)).error)
  const race=await Promise.all([1,2].map(()=>auth.updateBag(self.id,'collect',spot('coin').id)))
  assert.equal(race.filter(p=>!p.error).length,1)
  await auth.updateBag(self.id,'collect',spot('jetpack').id)
  const purchase=await fetch(origin,{method:'POST',headers:{cookie,origin,'Content-Type':'application/json'},
    body:JSON.stringify({action:'purchase',productId:'jetpack'})})
  const {player}=await purchase.json()
  assert.equal(player.balance,505)
  assert.equal(bagState(player).counts.heart,1)
  assert.equal(bagState(player).jetpack,true)
  assert.equal((await ask({type:'jetpack'},'jetpack')).owned,true)
})
