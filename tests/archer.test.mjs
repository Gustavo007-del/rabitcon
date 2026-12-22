import assert from 'node:assert/strict'
import test from 'node:test'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {advanceBolt,firstContact,launchBolt} from '../src/archer-shot.js'
import {createVoyage} from '../src/archer-voyage.js'
import {gameTable,skiff} from '../src/world.js'
import {prepareTerrain} from '../server/terrain.mjs'

function target(x,y,z){
  return {position:new Vector3(x,y,z),mesh:new Group(),length:1.8,type:{width:.15,height:.19}}
}

test('a longer draw increases velocity and reaches fish that a short shot misses',()=>{
  const fish=target(0,0,0)
  function shoot(power,aim){
    const origin=new Vector3(0,-.4,8)
    const shot=launchBolt(origin,aim,power)
    const tip=origin.clone(),from=new Vector3()
    for(let i=0;i<180;i++){
      from.copy(tip)
      const done=advanceBolt(shot,tip,1/60)
      const hit=firstContact(from,tip,[fish])
      if(hit || done)return {hit,tip,shot}
    }
    assert.fail('shot did not finish')
  }
  const weak=shoot(.18,fish.position)
  const full=shoot(1,fish.position)
  assert.ok(full.shot.speed>weak.shot.speed && weak.tip.z>0)
  assert.equal(weak.hit,null)
  assert.equal(full.hit,fish)
  assert.equal(shoot(1,new Vector3(1.8,0,0)).hit,null)
})

test('fast bolts hit the nearest visible body along the segment, respecting its heading',()=>{
  const near=target(0,0,.4),far=target(0,0,-.4)
  near.mesh.rotation.z=Math.PI/2
  const from=new Vector3(0,.6,1),to=new Vector3(0,.6,-1)
  assert.equal(firstContact(from,to.clone(),[far,near]),near)
  near.mesh.visible=false
  assert.equal(firstContact(from,to.clone(),[far,near]),null)
  near.mesh.visible=true
  from.y=to.y=0
  assert.equal(firstContact(from,to,[far,near]),near)
  assert.ok(to.z>near.position.z)
})

test('ending Aqua Archer brings the rabbit back down the gangway to the same side of the counter',()=>{
  prepareTerrain()
  const home={x:gameTable.x-2.5,z:gameTable.z-.5,yaw:0}
  const camera=new PerspectiveCamera(46,1.7,.05,3000)
  camera.position.set(home.x,2,home.z+4)
  const eye=camera.position.clone()
  let arrived=0,landed=false,jumpedOut=false
  const rabbit={root:new Group(),update(dt,time,speed,air){
    if(arrived && air>.5)jumpedOut=true
  }}
  const trip=createVoyage(home,rabbit,()=>arrived++,()=>{landed=true})
  for(let frame=0;frame<400 && !arrived;frame++)trip.animate(1/30,frame/30,camera)
  assert.equal(arrived,1)
  trip.returnHome()
  for(let frame=0;frame<400 && !landed;frame++)trip.animate(1/30,15+frame/30,camera)
  assert.ok(landed && jumpedOut)
  assert.equal(arrived,1)
  assert.equal(trip.skiff.x,skiff.x)
  assert.equal(trip.skiff.z,skiff.z)
  assert.equal(rabbit.root.position.x,home.x)
  assert.equal(rabbit.root.position.z,home.z)
  assert.ok(camera.position.distanceTo(eye)<.001)
})

test('the start menu opens even for routes whose durations round down at the lake',()=>{
  const camera=new PerspectiveCamera()
  const rabbit={root:new Group(),update(){}}
  for(const side of [-1,1]){
    const start={x:gameTable.x+side*1.6,z:gameTable.z+1.1}
    let opened=false
    const trip=createVoyage(start,rabbit,()=>{opened=true})
    trip.animate(15,15,camera)
    assert.ok(opened)
  }
})

test('the larger shark is worth more than a perch and lobster can only be caught during a peek',async()=>{
  const {creatures, creaturePose, replayRound, traceShot}=await import('../src/archer-round.js')
  assert.deepEqual(creatures.map(([type])=>type.points),[20,10,60,20,30,20,10,50,10])
  assert.ok(creatures[2][0].size>creatures[0][0].size)
  const aspect=1.6,pose={position:new Vector3()}
  assert.equal(creaturePose(7,0,aspect,pose).catchable,false)
  assert.equal(creaturePose(7,2000,aspect,pose).catchable,true)
  assert.equal(creaturePose(7,4400,aspect,pose).catchable,false)
  const shot={at:1550,aspect,power:1}
  for(let x=-.68;x<.15;x+=.025)for(let y=-.91;y<-.35;y+=.025){
    if(y<-.77)continue
    const input={...shot,x,y}
    if(traceShot(input,[]).hitIndex!==7)continue
    assert.deepEqual(replayRound([input],4000),{count:1,points:50,cash:5})
    assert.equal(replayRound([input,input],4000),null)
    assert.deepEqual(replayRound([input],1600),{count:0,points:0,cash:0})
    return
  }
  assert.fail('The lobster must be reachable with a full draw during its peek')
})

test('bolt flight progresses over real milliseconds and ends at the verified impact',async()=>{
  const {traceShot,flightTravel}=await import('../src/archer-round.js')
  const path=[0], at=1700
  const shot={...traceShot({at,aspect:1.6,x:.1,y:.3,power:1},[],path),path,at}
  const impact=shot.impact.distanceTo(shot.origin)
  assert.equal(flightTravel(shot,at),0)
  assert.ok(flightTravel(shot,at+16)>0 && flightTravel(shot,at+16)<impact*.2)
  assert.ok(flightTravel(shot,at+shot.duration*500)<impact)
  assert.ok(Math.abs(flightTravel(shot,at+shot.duration*1000)-impact)<1e-6)
})
