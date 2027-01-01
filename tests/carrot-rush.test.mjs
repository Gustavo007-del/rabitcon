import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareTerrain,walkable} from '../server/terrain.mjs'
import {crossesWall} from '../server/doors.mjs'
import {height,lake,shore,generateTrees} from '../src/world.js'
import {places} from '../src/landmarks.js'
import {atCounter,capacity,counter,crop,emptyRush,farm,farmDistance,finished,lineUp,plots,ripePlot,rushCommand,varieties} from '../src/carrot-rush.js'

const player=id=>({id,name:'Rabbit '+id,x:counter.x,z:counter.z+2,air:0})
const host=player('a'),guest=player('b')
function act(r,p,action,msg={},t=10000){
  const result=rushCommand(r,p,{action,...msg},t)
  assert.ok(result.rush,result.error)
  assert.equal(result.rush.rev,r.rev+1)
  return result.rush
}

test('Carrot Rush lies inland beyond the north shore, with walkable rows and a single open gate',()=>{
  prepareTerrain()
  assert.ok(farm.z+farm.halfDepth<lake.z-lake.rz-25)
  assert.ok(atCounter(host))
  assert.ok(walkable(host.x,host.z))
  assert.ok(!walkable(counter.x,counter.z))
  assert.ok(!atCounter({...host,z:counter.z-2}))
  assert.equal(places(host,{}).find(p=>p.name==='Carrot Rush').x,counter.x)
  assert.ok(generateTrees().every(t=>farmDistance(t.x,t.z)>5))
  for(const p of plots){
    assert.ok(shore(p.x,p.z)>28)
    assert.ok(walkable(p.x,p.z))
    assert.ok(Math.abs(height(p.x,p.z)-farm.y)<.01)
  }
  assert.ok(crossesWall({x:farm.x+5,z:counter.z+1},farm.x+5,counter.z-1))
  let lobby=emptyRush()
  for(let i=0;i<capacity;i++)lobby=act(lobby,player(i),'join')
  assert.ok(rushCommand(lobby,player(9),{action:'join'},10000).error)
  const lanes=new Set()
  for(const p of lobby.players){
    let from=player(p.id)
    for(const point of lineUp(lobby,p.id)){
      assert.ok(!crossesWall(from,point.x,point.z))
      assert.ok(walkable(point.x,point.z))
      from=point
    }
    assert.ok(plots.some(plot=>plot.x===from.x))
    lanes.add(from.x)
  }
  assert.equal(lanes.size,capacity)
})

test('joining needs proximity, only host can start, duration resets readiness and host passes on leave',()=>{
  let room=emptyRush()
  assert.ok(rushCommand(room,{...host,x:0},{action:'join'},10000).error)
  room=act(room,host,'join',{seconds:45})
  assert.equal(room.seconds,45)
  room=act(room,host,'ready')
  assert.ok(rushCommand(room,host,{action:'start'},10000).error)
  room=act(room,guest,'join')
  assert.ok(rushCommand(room,host,{action:'start'},10000).error)
  room=act(room,guest,'ready')
  assert.ok(rushCommand(room,guest,{action:'start'},10000).error)
  room=act(room,host,'duration',{seconds:90})
  assert.ok(room.players.every(p=>!p.ready))
  room=act(room,host,'leave')
  assert.equal(room.players[0].id,guest.id)
  room=act(room,guest,'leave')
  assert.equal(room.players.length,0)
})

test('both players share an indivisible harvest, regrowth and the finish time',()=>{
  let r=emptyRush()
  for(const p of [host,guest]){
    r=act(r,p,'join')
    r=act(r,p,'ready')
  }
  r=act(r,host,'start')
  assert.equal(r.start,13000)
  const i=plots.findIndex((_,i)=>crop(r,i)===2)
  const pick={action:'pick',start:r.start,plot:i,points:5000}
  const a={...host,...plots[i]},b={...guest,...plots[i]}
  assert.ok(rushCommand(r,host,pick,r.start).error)
  assert.ok(rushCommand(r,a,pick,r.start-1).error)
  assert.ok(rushCommand(r,{...a,id:'other'},pick,r.start).error)
  assert.equal(ripePlot(r,a,r.start),i)
  r=act(r,a,'pick',pick,r.start)
  assert.equal(r.players[0].score,10)
  assert.ok(rushCommand(r,b,pick,r.start).error)
  assert.equal(ripePlot(r,b,r.start+7499),-1)
  const value=varieties[crop(r,i)].points
  r=act(r,b,'pick',pick,r.start+7500)
  assert.equal(r.players[1].score,value)
  const end=r.start+90000
  assert.ok(finished(r,end))
  assert.ok(rushCommand(r,b,pick,end).error)
  r=act(r,guest,'join',{},end)
  assert.equal(r.start,0)
  assert.equal(r.players[0].score,0)
})
