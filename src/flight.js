import {farmBarrier} from './carrot-rush.js'
import {floorHeight,insideCabin,clamp,mix,smooth} from './world.js'
import {shopWall} from './shop-site.js'
import {stationBarrier} from './zipline-path.js'
import {dockBarrier} from './dock.js'

export const lift=16, cruiseSpeed=14
const climbSeconds=2.35,limit=281.6
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))

// Heights here are absolute. The wire format still sends metres above the
// local floor, so ordinary jumps, seats and map coordinates stay compatible.
export function clearance(x,z){
  const floor=floorHeight(x,z)
  if(insideCabin(x,z)||shopWall(x,z))return floor+5
  if(stationBarrier(x,z))return floor+3.3
  if(dockBarrier(x,z))return floor+1.1
  return floor+farmBarrier(x,z)
}

export function takeOff({x,z,yaw,air=0,speed=0}){
  const base=floorHeight(x,z),y=base+air
  return {x,z,y,yaw,speed,base,level:Math.max(base+lift,y),
    phase:Math.asin(clamp(air/lift)),landing:null}
}

// The same free-space test covers swimmers and walkers. Only search for
// another landing site when the projected one intersects an obstacle.
export function landingSpot(x,z,clear){
  x=clamp(x,-limit,limit)
  z=clamp(z,-limit,limit)
  const safe=(a,b)=>clear(a,b)&&!insideCabin(a,b,1)&&!shopWall(a,b,1)
  if(safe(x,z))return {x,z}
  for(let r=1;r<170;r+=r<8?.75:2){
    for(let i=0;i<32;i++){
      const a=x+r*Math.sin(i*Math.PI/16),b=z+r*Math.cos(i*Math.PI/16)
      if(safe(a,b))return {x:a,z:b}
    }
  }
  return {x:0,z:0}
}

function beginGlide(f,clear){
  const startFloor=floorHeight(f.x,f.z)
  const time=clamp(Math.sqrt(Math.max(0,f.y-startFloor)*.32),.36,3.2)
  const drift=f.speed*time*.5,dx=-Math.sin(f.yaw),dz=-Math.cos(f.yaw)
  let distance=drift
  // Brake before reaching the bank or pier when the pilot releases over
  // water, even if the usual coast would carry them all the way across it.
  if(startFloor<0){
    distance=0
    const steps=Math.ceil(drift/.4)
    for(let i=1;i<=steps;i++){
      const d=drift*i/steps,x=f.x+dx*d,z=f.z+dz*d
      if(floorHeight(x,z)>startFloor || !clear(x,z))break
      distance=d
    }
  }
  const goal=landingSpot(f.x+dx*distance,f.z+dz*distance,clear)
  const d=Math.hypot(goal.x-f.x,goal.z-f.z)
  const g=f.landing={...goal,startX:f.x,startZ:f.z,goalY:floorHeight(goal.x,goal.z),
    duration:Math.max(time,2*d/cruiseSpeed,Math.abs(f.y-floorHeight(goal.x,goal.z))*.11),elapsed:0}
  // Precompute a clearance envelope so the glide starts braking before a
  // roof or bank instead of popping up when it reaches the obstruction.
  const steps=Math.max(12,Math.ceil(d/.22))
  g.profile=new Float32Array(steps+1)
  for(let i=0;i<=steps;i++){
    const t=i/steps,u=t*(2-t)
    const x=mix(f.x,g.x,u),z=mix(f.z,g.z,u)
    const margin=Math.min(1,t*8,(1-t)*6)
    g.profile[i]=Math.max(mix(f.y,g.goalY,smooth(0,1,t)),clearance(x,z)+margin*.5)
  }
  const dy=10*g.duration/steps
  for(let i=steps-1;i>=0;i--)g.profile[i]=Math.max(g.profile[i],g.profile[i+1]-dy)
  for(let i=1;i<=steps;i++){
    const remaining=steps-i+1
    const drop=Math.max(dy,1.5*(g.profile[i-1]-g.goalY)/remaining)
    g.profile[i]=Math.max(g.profile[i],g.profile[i-1]-drop)
  }
}

export function advanceFlight(f,dt,course,boost,clear){
  const ox=f.x,oz=f.z
  let landed=false
  if(boost&&!f.limited){
    if(f.landing){
      // Re-ignition resumes the same arc instead of stacking more altitude.
      f.base=Math.min(f.y,f.level-lift)
      f.level=f.base+lift
      f.phase=Math.asin(clamp((f.y-f.base)/lift))
      f.landing=null
    }
    f.phase=Math.min(Math.PI/2,f.phase+dt*Math.PI/(2*climbSeconds))
    const rise=Math.sin(f.phase)
    f.yaw+=clamp(wrap(course-f.yaw),-3.5*dt,3.5*dt)
    const speed=mix(4.5,cruiseSpeed,rise)
    const dx=-Math.sin(f.yaw),dz=-Math.cos(f.yaw)
    const x=clamp(ox+dx*speed*dt,-limit,limit),z=clamp(oz+dz*speed*dt,-limit,limit)
    const arc=f.base+lift*rise
    // Maintain a level course over valleys. Rising hills are the only
    // reason to climb further, with a short look-ahead to ease over them.
    if(f.phase===Math.PI/2){
      const ahead=floorHeight(x+dx*7,z+dz*7)+7
      f.level=Math.max(f.level,Math.min(ahead,f.level+dt*10))
    }
    f.y=Math.max(arc,f.phase===Math.PI/2?f.level:0)
    const floor=clearance(x,z)
    if(f.y>floor && (floor<=.044||f.y-floor>1||clear(x,z))){
      f.x=x
      f.z=z
    }
    // Leave room for a glide before reaching the edge of the playable valley.
    f.limited=(Math.abs(x)>limit-12&&x*dx>0)||(Math.abs(z)>limit-12&&z*dz>0)
  }else{
    if(!f.landing)beginGlide(f,clear)
    const g=f.landing
    g.elapsed+=dt
    const t=clamp(g.elapsed/g.duration),horizontal=t*(2-t)
    f.x=mix(g.startX,g.x,horizontal)
    f.z=mix(g.startZ,g.z,horizontal)
    const sample=t*(g.profile.length-1),i=Math.min(g.profile.length-2,Math.floor(sample))
    const y=mix(g.profile[i],g.profile[i+1],sample-i)
    f.y=Math.max(y,clearance(f.x,f.z)+.01*(1-t))
    if(f.x!==ox||f.z!==oz)f.yaw+=clamp(wrap(Math.atan2(ox-f.x,oz-f.z)-f.yaw),-3.5*dt,3.5*dt)
    if(t===1){
      f.x=g.x
      f.z=g.z
      f.y=g.goalY
      landed=true
    }
  }
  f.speed=landed?0:Math.hypot(f.x-ox,f.z-oz)/Math.max(dt,.00001)
  return landed
}

