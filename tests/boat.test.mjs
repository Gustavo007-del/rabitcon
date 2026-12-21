import assert from 'node:assert/strict'
import test from 'node:test'
import {Group,PerspectiveCamera} from 'three'
import {prepareTerrain,walkable,canMove} from '../server/terrain.mjs'
import {castVine} from '../server/vines.mjs'
import {floorHeight,gameTable,gangway,height,lake,nearGameTable,skiff,swimFloor,swimAmount} from '../src/world.js'
import {takeOff,advanceFlight} from '../src/flight.js'
import {boardingRoute,createVoyage} from '../src/archer-voyage.js'
import {dock,berth,dockExit,onDock} from '../src/dock.js'
import {advance,afloat,moored,boatCommand,abandonBoat,safeExit,overHull,canBoardBoat} from '../src/boat-motion.js'

prepareTerrain()
const actor=id=>({id,...dockExit()})
const command=(b,id,action,now=1000,params={})=>boatCommand(b,actor(id),{action,...params},now,walkable)
test('Aqua Archer has a dry approach and the lake launch clears its moored skiff',()=>{
  assert.ok(walkable(gameTable.x,gameTable.z+2))
  assert.equal(gangway.x,gameTable.x)
  assert.equal(skiff.x,gangway.x)
  for(const side of [-1,1]){
    assert.ok(!walkable(gameTable.x+side*gameTable.width/3,gameTable.z))
  }
  for(let z=gameTable.z+2;z>=gameTable.z;z-=.05)assert.ok(walkable(gameTable.x,z))
  assert.ok(height(skiff.x,skiff.z)<-.3)
  assert.ok(!afloat(skiff.x,skiff.z-1,Math.PI/2))
  assert.ok(afloat(skiff.x,skiff.z-2,Math.PI/2))
})

test('the gangway leads to the skiff and stops rabbits at the ropes and water',()=>{
  const {x,startZ,endZ,width,y}=gangway
  assert.ok(walkable(x,startZ+.1))
  assert.ok(Math.abs(floorHeight(x,startZ+.1)-y)<.15)
  for(let z=startZ;z>endZ+.16;z-=.05){
    assert.ok(walkable(x,z))
    assert.equal(floorHeight(x,z),y)
    assert.ok(!walkable(x+width/2-.05,z))
    assert.ok(!walkable(x-width/2+.05,z))
  }
  assert.ok(!walkable(x,endZ-.1))
  assert.ok(Math.abs(endZ-skiff.z)<.8)
})

test('Aqua Archer boarding paths clear the counters from both sides and the gangway',()=>{
  for(let i=-12;i<=12;i++)for(let j=-12;j<=12;j++){
    const x=gameTable.x+i/4,z=gameTable.z+j/4
    if(!nearGameTable(x,z)||!walkable(x,z))continue
    const path=boardingRoute({x,z})
    for(const p of path.getSpacedPoints(80))assert.ok(walkable(p.x,p.y))
    assert.equal(path.getPoint(1).x,gangway.x)
  }
})

test('the rabbit jumps aboard, stays on the seat and opens the menu once at lake center',()=>{
  const origin=Object.freeze({x:gameTable.x+1.4,z:gameTable.z+1.7,yaw:.6})
  const camera=new PerspectiveCamera(60,.55,.05,3000)
  let jumped=false,arrivals=0
  const rabbit={root:new Group(),update(dt,time,speed,air){if(air>.5)jumped=true}}
  const ride=createVoyage(origin,rabbit,()=>{
    assert.equal(ride.skiff.x,lake.x)
    assert.equal(ride.skiff.z,lake.z)
    assert.equal(ride.skiff.speed,0)
    arrivals++
  })
  for(let i=0;i<420;i++){
    ride.animate(1/30,i/30,camera)
    const boat=ride.skiff
    const p=rabbit.root.position
    if(boat.speed>0){
      assert.ok(jumped)
      assert.equal(arrivals,0)
      assert.ok(height(boat.x,boat.z)<-.3)
      assert.ok(Math.abs(p.distanceTo(boat)-.405)<.001)
    }
    const screen=p.clone().project(camera)
    assert.ok(Math.abs(screen.x)<.85 && Math.abs(screen.y)<.85 && screen.z<1)
  }
  assert.equal(arrivals,1)
})

test('rabbits can swim bank to bank, board a boat and launch while vines require land',()=>{
  let wading=false,swimming=false
  for(let z=-78;z>=-218;z-=.1){
    const floor=floorHeight(0,z),amount=swimAmount(floor)
    assert.ok(canMove(0,z))
    assert.ok(floor>=swimFloor)
    if(amount>0&&amount<1)wading=true
    if(amount===1){
      assert.equal(walkable(0,z),false)
      assert.equal(swimAmount(floor,.5),0)
      swimming=true
    }
  }
  assert.ok(wading&&swimming)
  assert.equal(swimAmount(floorHeight(0,-218)),0)
  assert.ok(walkable(0,-218))
  assert.equal(swimAmount(floorHeight(dock.x,berth.z)),0)
  assert.ok(!canMove(dock.x+1.12,dock.z-2))
  const fish={id:'swimmer',x:berth.x+1.7,z:berth.z,air:0,yaw:0}
  assert.equal(swimAmount(floorHeight(fish.x,fish.z)),1)
  assert.ok(castVine(fish,{...fish,id:'neighbor',x:fish.x+.1},[]).error)
  assert.equal(boatCommand(moored(),fish,{action:'board'},1000,walkable).boat.seats[1],fish.id)
  const f=takeOff(fish)
  advanceFlight(f,1/60,0,true,canMove)
  assert.ok(f.z<fish.z&&f.y>swimFloor)
})

test('the dock joins the dry bank and boarding cannot exceed four unique seats',()=>{
  assert.ok(Math.abs(dock.y-height(dock.x,dock.z))<.18)
  for(let i=0;i<99;i++){
    const z=dock.z-i/10
    assert.ok(walkable(dock.x,z))
    assert.equal(floorHeight(dock.x,z),dock.y)
  }
  assert.ok(!walkable(dock.x+1.12,dock.z-2))
  assert.ok(!walkable(dock.x,dock.z-10.6))
  assert.ok(afloat(berth.x,berth.z,0))
  let b=moored()
  for(const extra of [{x:100},{air:1},{vine:{until:1200}},{ride:{until:1700}}])
    assert.ok(boatCommand(b,{...actor('a'),...extra},{action:'drive'},1000,walkable).error)
  for(const id of ['a','b','c'])b=command(b,id,'board').boat
  assert.ok(command(b,'d','board').error)
  b=command(b,'d','drive').boat
  assert.deepEqual(b.seats,['d','a','b','c'])
  assert.ok(command(b,'a','drive').error)
  assert.ok(command(b,'d','board').error)
  assert.ok(command(b,'e','call').error)
  assert.ok(command(b,'c','steer',1000,{gas:1,steer:1}).error)
  for(const gas of [null,-2,1.1,NaN,Infinity])assert.ok(command(b,'d','steer',1000,{gas,steer:0}).error)
  assert.ok(castVine(actor('a'),{...actor('b'),aboard:true},[]).error)
  b=abandonBoat(b,['d','b'],1100).boat
  b=command(b,'a','drive',1200).boat
  assert.deepEqual(b.seats,['a',null,null,'c'])
  const out=command(b,'c','leave',1300)
  assert.ok(walkable(out.exit.x,out.exit.z))
  assert.ok(onDock(out.exit.x,out.exit.z))
  assert.equal(out.boat.seats[0],'a')
})

test('bounded steering, lease timeout, shoal clearance, shore exit and empty recall',()=>{
  let b=command(moored(),'d','drive').boat
  const push=(gas,steer=0)=>{
    b=command(b,'d','steer',b.at+200,{gas,steer}).boat
    assert.ok(b.speed<=7.2 && b.speed>=-3.1 && afloat(b.x,b.z,b.yaw))
  }
  push(1)
  push(1)
  assert.ok(b.speed>0 && b.speed<1.5)
  const stale=advance({...b},b.at+30000)
  assert.equal(stale.speed,0)
  assert.ok(stale.z>berth.z-10)
  for(let i=0;i<125;i++)push(1)
  assert.ok(b.z< -200 && b.speed===0)
  const shore=safeExit(b,0,walkable)
  assert.ok(shore.z< -200 && walkable(shore.x,shore.z))
  for(let i=0;i<25;i++)push(-1)
  assert.ok(b.speed< -2.8)
  for(let i=0;i<5;i++)push(-1,1)
  assert.ok(b.yaw>0)
  const out=command(b,'d','leave',b.at)
  assert.equal(floorHeight(out.exit.x,out.exit.z),swimFloor)
  assert.ok(!overHull(out.boat,out.exit.x,out.exit.z))
  assert.ok(canBoardBoat(out.exit,{...out.boat,speed:0}))
  const reset=command(out.boat,'e','call',b.at)
  assert.equal(reset.boat.z,berth.z)
  assert.equal(reset.boat.speed,0)
})
