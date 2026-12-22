import {Euler, Vector3} from 'three'
import {clamp, smooth} from './world.js'
import {advanceBolt, firstContact, launchBolt} from './archer-shot.js'

export const roundDuration = 60000
export const countdownDuration = 4000
export const cashForPoints = points => points / 10
export const aimAspect = aspect => clamp(aspect, .28, 4)
const halfHeight = 10 * Math.tan(25 * Math.PI / 180)
const step = 1 / 120

const perch = {key:'perch', boxScale:.48, boxRoll:1.04, name:'Perch', points:20, size:.57, centerZ:.61, body:[.42,.25,.29], pace:.72, depth:.24}
const crab = {key:'crab', boxScale:.32, boxRoll:.2, name:'Crab', points:10, size:.53, centerZ:.43, body:[.43,.38,.19], pace:.27, depth:-2.75}
const squid = {key:'squid', boxScale:.37, boxRoll:.76, name:'Squid', points:10, size:.54, centerZ:.71, body:[.51,.28,.23], offset:-.36, pace:.37, depth:-.54}
const ray = {key:'ray', boxScale:.23, boxRoll:.25, name:'Stingray', points:30, size:.59, centerZ:.77, body:[.43,.79,.17], pace:.89, depth:-1.08}
const shark = {key:'shark', boxScale:.39, boxRoll:1.12, name:'Small shark', points:60, size:.87, centerZ:.69, body:[1.13,.31,.34], pace:2.32, depth:.55}
const lobster = {key:'lobster', boxScale:.39, boxRoll:.22, name:'Lobster', points:50, size:.61, centerZ:.54, body:[.18,.15,.15], offset:.32, depth:-2.56}

export const creatures = [
  [perch,.71,1,.14], [squid,.55,-1,.36], [shark,.35,1,.29],
  [perch,.12,-1,.23], [ray,-.09,-1,.19], [perch,-.24,1,.72],
  [crab,-.47,-1,.76], [lobster,-.60,1,0], [crab,-.75,1,.62],
]

export function creatureScale(type, aspect) {
  return type.size * clamp(aspect / .95, .61, 1)
}

// A short mantle contraction drives a longer, slower refill and glide.
export const squidCycle = ms => (ms / 2180 + .13) % 1

export function creaturePose(index, time, aspect, pose) {
  const [type,lane,heading,offset] = creatures[index]
  const seconds = time / 1000
  const scale = creatureScale(type,aspect)
  const viewWidth = halfHeight * aspect * (10 - type.depth) / 10
  const viewHeight = halfHeight * (10 - type.depth) / 10
  const travelWidth = viewWidth + 2.05 * scale
  const rhythm = seconds * 1.45 + index
  pose.visible = true
  pose.catchable = true
  pose.angle = heading < 0 ? Math.PI : 0
  pose.scale = scale
  let x, y = viewHeight * lane
  let z = type.depth
  if(type === lobster){
    const cycle = (seconds + 1.5) % 8.4
    const peek = smooth(2.35,3.08,cycle) * (1 - smooth(4.22,4.93,cycle))
    pose.shelterX = viewWidth * -.48
    pose.shelterY = y + .78
    x = pose.shelterX - scale * 1.75 * (1-peek)
    y = pose.shelterY
    pose.visible = peek > .23
    pose.catchable = peek > .87
  }else{
    let travelTime = seconds
    if(type === squid){
      const cycle = squidCycle(time)
      const jet = smooth(.025,.44,cycle)
      travelTime += 2.18 * .58 * (jet - cycle)
      // The mantle leads and the arms trail behind the head.
      pose.angle = heading < 0 ? 0 : Math.PI
      pose.angle += .19 * Math.cos(seconds * .63) + .05 * Math.sin(cycle * Math.PI * 2)
      z += .15 * Math.sin(seconds * .87) + .07 * Math.sin(cycle * Math.PI * 2)
    }
    const run = offset + travelTime * type.pace * clamp(aspect,.64,1.3) / (2 * travelWidth)
    const wrap = ((run % 1) + 1) % 1
    x = heading * (wrap * 2 - 1) * travelWidth
    y += Math.sin(seconds * (type === shark ? .92 : .54) + index) * (type === shark ? .62 : .26)
    if(type === crab)pose.angle = heading * Math.PI / 2
    else if(type !== squid){
      pose.angle += .09 * Math.cos(rhythm)
      z += Math.sin(rhythm) * .1
    }
  }
  pose.position.set(x,y,z)
  return pose
}

export const bowRail = {height:.066, rest:.176, length:1.02}

export function shotOrigin({x,y,aspect}) {
  const scale = Math.min(1,aspect*.9)
  return new Vector3(0,bowRail.height,bowRail.rest-bowRail.length)
    .multiplyScalar(scale)
    .applyEuler(new Euler(y*.11,-x*.34,-x*.065,'YXZ'))
    .add(new Vector3(0,-.47,8.45))
}

export function traceShot(input, unavailable, path) {
  const {x,y,power,aspect,at} = input
  const origin = shotOrigin(input)
  const shot = launchBolt(origin,new Vector3(halfHeight*aspect*x,halfHeight*y,0),power)
  const poses = creatures.map(([type],index) => ({type,index,position:new Vector3()}))
  const from = origin.clone(), to = origin.clone()
  let finished = false, hit = null, steps = 0
  while(!finished && !hit && steps < 600){
    steps++
    from.copy(to)
    finished = advanceBolt(shot,to,step)
    const time = at + steps * step * 1000
    for(const pose of poses){
      creaturePose(pose.index,time,aspect,pose)
      if(unavailable[pose.index] > time)pose.catchable = false
    }
    hit = firstContact(from,to,poses)
    if(path)path.push(to.distanceTo(origin))
  }
  return {...shot, impact:to, duration:steps * step, hitIndex:hit?.index ?? -1}
}

export function flightTravel(shot, roundTime) {
  const ageSeconds = (roundTime - shot.at) / 1000
  const sample = clamp(ageSeconds / shot.duration) * (shot.path.length - 1)
  const index = Math.min(Math.floor(sample), shot.path.length - 2)
  return shot.path[index] + (shot.path[index + 1] - shot.path[index]) * (sample - index)
}

export function replayRound(shots, end) {
  if(!Number.isFinite(end) || end < 0 || end > roundDuration || !Array.isArray(shots) || shots.length > 64)return null
  let next = 0, points = 0, count = 0
  const unavailable = []
  for(const input of shots){
    if(!input || typeof input !== 'object')return null
    const {at,x,y,power,aspect} = input
    if(![at,x,y,power,aspect].every(Number.isFinite) || at < next || at >= end ||
      x < -.96 || x > .96 || y < -.77 || y > .93 || power < 0 || power > 1 || aspect !== aimAspect(aspect))return null
    const shot = traceShot(input,unavailable)
    const impactTime = at + shot.duration * 1000
    const caught = shot.hitIndex >= 0 && impactTime < end
    if(caught){
      unavailable[shot.hitIndex] = impactTime + 2300
      points += creatures[shot.hitIndex][0].points
      count++
    }
    next = impactTime + (caught ? 2250 : 490)
  }
  return {points,count,cash:cashForPoints(points)}
}
