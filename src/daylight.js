import * as THREE from 'three'
import {smooth,mix} from './world.js'
import {regionalSun,horizon} from './solar.js'
import {sunlight} from './nature.js'

export function lightLevels(elevation){
  return {
    day:smooth(-8,12,elevation),
    dusk:smooth(-11,horizon,elevation)*(1-smooth(horizon,17,elevation)),
    noon:smooth(19,52,elevation),
    lamps:1-smooth(-5,4,elevation)
  }
}

export function daylight(scene,sun,uniforms,trees){
  const sky=new THREE.HemisphereLight()
  scene.add(sky)
  const sample=regionalSun()
  const {day,dusk,noon,lamps}=uniforms
  const dir=uniforms.sun.value,shadowDir=new THREE.Vector3()
  const night=new THREE.Color(0x739be6),gold=new THREE.Color(0xffdfa9)
  const white=new THREE.Color(0xfff9e6),amber=new THREE.Color(0xff8641)
  const fog=new THREE.Color(0x192d4a),mist=new THREE.Color(0xa6bac4)
  let previous
  return ()=>{
    const solar=sample()
    if(previous===solar)return
    previous=solar
    const levels=lightLevels(solar.elevation)
    day.value=levels.day
    dusk.value=levels.dusk
    noon.value=levels.noon
    lamps.value=levels.lamps
    dir.set(solar.x,solar.y,solar.z)
    sun.color.copy(gold).lerp(white,noon.value).lerp(amber,dusk.value).lerp(night,1-day.value)
    sun.intensity=4.7*smooth(horizon,13,solar.elevation)
    // Allocate once even for a nighttime arrival, then skip the shadow
    // pass in darkness until the landscape needs it again.
    sun.shadow.autoUpdate=day.value>0
    sun.shadow.needsUpdate=!sun.shadow.map
    sky.color.set(0xfff8f0).lerp(night,1-day.value)
    sky.groundColor.set(0xe2ce98).lerp(fog,1-day.value)
    sky.intensity=mix(.16,1.55,day.value)
    scene.fog.color.copy(fog).lerp(mist,day.value)
    // The nearby shadow camera follows continuously. Refresh the large
    // canopy texture only after a visible change in the light direction.
    if(!uniforms.shade.value || (day.value>0 && shadowDir.dot(dir)<.9994)){
      shadowDir.copy(dir)
      uniforms.shade.value=sunlight(trees,dir,uniforms.shade.value)
    }
  }
}
