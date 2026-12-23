import * as THREE from 'three'
import {clamp} from './world.js'

// The sight is calibrated to the middle of the shoal at z = 0. Water drag
// limits penetration, so the same draw falls shorter on an oblique shot.
export function launchBolt(origin,target,power){
  const direction=target.clone().sub(origin)
  const distance=direction.length()
  const range=2.1+power*14
  const speed=5+power*21
  return {origin,direction:direction.normalize(),distance,range,speed,power,travel:0}
}

export function advanceBolt(shot,point,dt){
  const {origin,direction,travel,range,speed}=shot
  const limit=Math.min(range,(-2.93-origin.z)/direction.z,shot.distance+3.35)
  shot.travel=Math.min(limit,travel+dt*speed*(1-.72*travel/range))
  point.copy(origin).addScaledVector(direction,shot.travel)
  return shot.travel>=limit
}

// Sweep the tip against an oriented body ellipsoid in the fish's frame.
// A fast bolt can pass all the way through a fish between display frames.
export function firstContact(from,to,fish){
  let hit=null,nearest=Infinity
  for(const f of fish){
    if(f.catchable === false || (f.mesh && !f.mesh.visible))continue
    const p=f.position,angle=f.angle ?? f.mesh.rotation.z
    const c=Math.cos(angle),s=Math.sin(angle)
    const [length,width,height]=f.type.body?.map(radius=>radius*f.scale/f.type.size) ??
      [f.length*.48,f.length*f.type.width+.035,f.length*f.type.height+.035]
    const offset=(f.type.offset ?? (f.length ? .045*f.length : 0))*(f.scale ? f.scale/f.type.size : 1)
    const x=from.x-p.x,y=from.y-p.y
    const u=(x*c+y*s-offset)/length,v=(y*c-x*s)/width,w=(from.z-p.z)/height
    const dx=to.x-from.x,dy=to.y-from.y
    const du=(dx*c+dy*s)/length,dv=(dy*c-dx*s)/width,dw=(to.z-from.z)/height
    const a=du*du+dv*dv+dw*dw
    const b=u*du+v*dv+w*dw
    const d=u*u+v*v+w*w-1
    const discriminant=b*b-a*d
    if(discriminant<0 || a===0)continue
    const entry=(-b-Math.sqrt(discriminant))/a
    if(d>0 && (entry<0 || entry>1))continue
    if(clamp(entry)<nearest){
      nearest=clamp(entry)
      hit=f
    }
  }
  if(hit)to.lerp(from,1-nearest)
  return hit
}
