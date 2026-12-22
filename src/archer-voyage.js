import * as THREE from 'three'
import {clamp,floorHeight,gameTable,gangway,lake,mix,skiff,smooth} from './world.js'

// A side approach has to go around the counter before joining the gangway.
export function boardingRoute(start){
  const path=[new THREE.Vector2(start.x,start.z)]
  const dx=start.x-gameTable.x
  const front=gangway.startZ+.4
  const outside=gameTable.width/2+.35
  const corner=gameTable.x+Math.sign(dx)*outside
  if(Math.abs(dx)>=gangway.width/2){
    if(start.z<gameTable.z-gameTable.depth/2 && Math.abs(dx)<outside){
      path.push(new THREE.Vector2(corner,gameTable.z-.83))
    }
    if(start.z<front)path.push(new THREE.Vector2(corner,front))
  }
  if(Math.abs(dx)>gangway.width/2-.28)path.push(new THREE.Vector2(gangway.x,front))
  path.push(new THREE.Vector2(gangway.x,gangway.endZ+.32))
  const route=new THREE.CurvePath()
  for(let i=1;i<path.length;i++){
    if(!path[i].equals(path[i-1]))route.add(new THREE.LineCurve(path[i-1],path[i]))
  }
  return route
}

// The hull points along local +X. The curve leaves parallel to the pier's
// end, then banks into open water and straightens as the skiff coasts in.
const course=new THREE.CubicBezierCurve(
  new THREE.Vector2(skiff.x,skiff.z),
  new THREE.Vector2(skiff.x+19,skiff.z-2),
  new THREE.Vector2(lake.x-32,lake.z+5),
  new THREE.Vector2(lake.x,lake.z))
const crossing=7.2,leap=.64

export function skiffPose(seconds,time){
  const t=clamp(seconds/crossing)
  const u=smooth(0,1,t)
  const point=course.getPointAt(u),forward=course.getTangentAt(u)
  const speed=6*t*(1-t)*course.getLength()/crossing
  const yaw=Math.atan2(-forward.y,forward.x)
  const bob=.019*Math.sin(1.2*time)+.009*Math.sin(1.54*time)
  const pitch=.025*Math.cos(1.2*time)+.004*speed
  const roll=.023*Math.sin(1.54*time)+.005*speed*Math.cos(Math.PI*t)
  return {x:point.x,y:bob,z:point.y,yaw,pitch,roll,speed}
}

export function createVoyage(start,rabbit,arrive,finishTrip){
  const path=boardingRoute(start)
  const length=path.getLength()
  const run=Math.max(.65,length/4.1)
  const departure=run+leap+.34
  const arrival=departure+crossing+.65
  const target=new THREE.Vector3(),seat=new THREE.Vector3()
  const hull=new THREE.Quaternion(),rotation=new THREE.Euler()
  const facing=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,-Math.PI/2,0))
  const originEye=new THREE.Vector3(),originView=new THREE.Quaternion()
  let elapsed=0,arrived=false,returning=false
  const trip={animate,skiff:null,fishing:null,returnHome(){returning=true}}
  function animate(dt,time,camera){
    if(trip.fishing)return
    if(!elapsed){
      originEye.copy(camera.position)
      originView.copy(camera.quaternion)
    }
    if(returning)elapsed=Math.max(0,elapsed-dt)
    else elapsed=Math.min(arrival,elapsed+dt)
    const sailing=elapsed-departure
    const boat=trip.skiff=skiffPose(sailing,time)
    if(returning){
      // Turn at the lake, follow the course in reverse, then align with the berth.
      const turn=1-smooth(crossing-.75,crossing+.65,sailing)
      boat.yaw+=Math.PI*turn*smooth(-.34,1.2,sailing)
    }
    const hero=rabbit.root
    const hop=clamp((elapsed-run)/leap)
    const air=2.6*hop*(1-hop)
    const progress=clamp(elapsed/run)
    const point=path.getPoint(progress)
    const direction=path.getTangent(progress)
    const heading=Math.atan2(-direction.x,-direction.y)+(returning?Math.PI:0)
    const turn=Math.atan2(Math.sin(heading-hero.rotation.y),Math.cos(heading-hero.rotation.y))
    hull.setFromEuler(rotation.set(boat.roll,boat.yaw,boat.pitch,'YXZ'))
    seat.set(0,.405,0).applyQuaternion(hull).add(boat)
    hero.position.set(point.x,floorHeight(point.x,point.y)+.013,point.y).lerp(seat,hop)
    hero.position.y+=air
    hero.rotation.set(0,hero.rotation.y+turn*(1-Math.exp(-dt*15)),0,'YXZ')
    const mount=smooth(.1,1,hop)
    if(mount)hero.quaternion.slerp(hull.multiply(facing),mount)
    rabbit.update(dt,time,elapsed<run?length/run:0,air)

    // Follow the approach, arc alongside the jump, then crane out over the wake.
    const board=smooth(run-.6,run+.55,elapsed)
    const chase=smooth(-.12,2.8,sailing)
    const finish=smooth(3.4,crossing+.45,sailing)
    const angle=board*1.04-1.91*chase+1.68*finish
    const radius=(3.2+2.55*chase-2.05*finish)*Math.max(1,.69/camera.aspect)
    const lift=1.64-.55*board+1.76*chase-1.47*finish
    target.set(point.x,mix(hero.position.y-air,boat.y+.4,board),point.y).lerp(seat,board*.4+hop*.6)
    camera.position.set(target.x+radius*Math.sin(angle),target.y+lift,target.z+radius*Math.cos(angle))
    target.x+=.04*boat.speed
    target.y+=.42+air*.42
    target.z-=.42*(1-board)+.025*boat.speed
    camera.lookAt(target)
    if(returning){
      const blend=1-smooth(0,Math.min(run,.55),elapsed)
      camera.position.lerp(originEye,blend)
      camera.quaternion.slerp(originView,blend)
    }
    camera.updateMatrixWorld()
    if(returning && !elapsed)return finishTrip()
    if(!arrived && elapsed>=arrival){
      arrived=true
      arrive()
    }
  }
  return trip
}
