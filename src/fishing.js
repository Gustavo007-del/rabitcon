import * as THREE from 'three'
import {$,bindStick} from './play.js'
import {clamp,mix,smooth} from './world.js'
import {createWater,waterLevel} from './archer-water.js'
import {createSchool} from './archer-fish.js'
import {createCrossbow,makeBolt,makeFishBox} from './archer-gear.js'
import {aimAspect, countdownDuration, flightTravel, replayRound, roundDuration, traceShot} from './archer-round.js'
import './fishing.css'

const releaseMs=60
const eye=new THREE.Vector3(0,0,10)
const forward=new THREE.Vector3(0,0,-1)
const keys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'])

function fishingInputs(menu,release){
  const field=$('fishing'),pull=$('archer-pull'),sight=$('archer-sight')
  const aim=new THREE.Vector2(),stick=new THREE.Vector2(),move=new THREE.Vector2()
  const resetStick=bindStick($('archer-aim'),stick)
  const pressed=new Set()
  let holder=null,started=0,active=false
  function charge(){return holder===null?0:clamp((performance.now()-started)/1250)}
  function draw(id){
    if(!active || holder!==null)return
    holder=id
    started=performance.now()
  }
  function fire(id){
    if(holder!==id)return
    const power=charge()
    holder=null
    release(power)
  }
  function cancel(){
    holder=null
    pressed.clear()
    resetStick()
  }
  function point(e){
    aim.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight)
    limit()
  }
  function limit(){
    aim.x=clamp(aim.x,-.96,.96)
    aim.y=clamp(aim.y,-.77,.93)
  }
  for(const zone of [field,pull]){
    zone.onpointerdown=e=>{
      if(e.target.closest('#archer-aim,button')!==null && zone===field)return
      if(!active || e.button!==0 || holder!==null)return
      e.preventDefault()
      zone.setPointerCapture(e.pointerId)
      if(zone===field)point(e)
      draw(e.pointerId)
    }
    zone.onpointerup=e=>fire(e.pointerId)
    zone.onlostpointercapture=zone.onpointercancel=e=>{
      if(holder===e.pointerId)holder=null
    }
    zone.oncontextmenu=e=>e.preventDefault()
  }
  field.onpointermove=e=>{
    if(active && holder===e.pointerId && field.hasPointerCapture(e.pointerId))point(e)
  }
  window.addEventListener('keydown',e=>{
    if(!active || !menu.open || e.ctrlKey || e.metaKey || e.altKey)return
    if(keys.has(e.code))pressed.add(e.code)
    else if(e.code==='Space' || (e.code==='Enter' && e.target===pull)){
      if(e.target===$('end-game'))return
      if(!e.repeat)draw(e.code)
    }else return
    e.preventDefault()
  })
  window.addEventListener('keyup',e=>{
    pressed.delete(e.code)
    fire(e.code)
  })
  window.addEventListener('blur',cancel)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
  const down=(a,b)=>Number(pressed.has(a)||pressed.has(b))
  function update(dt,aspect){
    move.set(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),down('KeyS','ArrowDown')-down('KeyW','ArrowUp'))
    move.add(stick).clampLength(0,1)
    const step=dt*1.43*Math.min(1,aspect)*move.length()
    aim.x+=move.x*step/aspect
    aim.y-=move.y*step
    limit()
    sight.style.left=(50+50*aim.x)+'%'
    sight.style.top=(50-50*aim.y)+'%'
    const power=charge()
    const percent=Math.floor(power*100)+'%'
    const label=holder===null?'Hold':percent
    if(pull.lastElementChild.textContent!==label){
      pull.lastElementChild.textContent=label
      field.style.setProperty('--draw',percent)
      field.style.setProperty('--power-color',power===1?'#84ffcf':'#ffcf70')
    }
    return power
  }
  function enable(value){
    active=value
    if(!active)cancel()
    field.classList.toggle('shooting',!value)
    pull.disabled=!value
  }
  return {aim,update,enable}
}

function makeTrail(scene){
  const bubbles=new THREE.Group()
  const pearl=new THREE.SphereGeometry(1,7,5)
  const material=new THREE.MeshBasicMaterial({color:0xc8ffff,transparent:true,opacity:.46,depthWrite:false})
  for(let i=0;i<24;i++)bubbles.add(new THREE.Mesh(pearl,material))
  const thread=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]),
    new THREE.LineBasicMaterial({color:0xffefc3,transparent:true,opacity:.82}))
  thread.frustumCulled=false
  scene.add(bubbles,thread)
  return (shot,tip,time,impactAge)=>{
    bubbles.visible=thread.visible=!!shot
    if(!shot)return
    const ends=thread.geometry.attributes.position
    const direction=shot.lineDirection ?? shot.direction
    ends.setXYZ(0,tip.x-direction.x,tip.y-direction.y,tip.z-direction.z)
    ends.setXYZ(1,shot.origin.x,shot.origin.y-1.1,shot.origin.z)
    ends.needsUpdate=true
    for(let i=0;i<bubbles.children.length;i++){
      const bead=bubbles.children[i]
      if(impactAge!==undefined){
        const t=clamp(impactAge/.46)
        const spread=(.17+.58*t)*(1+.36*Math.sin(i*7))
        bead.position.copy(shot.impact)
        bead.position.x+=spread*Math.cos(i*2.4)
        bead.position.y+=spread*Math.sin(i*2.4)
        bead.position.z+=t*(.42+.06*(i%7))
        bead.scale.setScalar((1-t)*(.022+.01*(i%4)))
        bead.visible=t<1
        continue
      }
      const age=(i/bubbles.children.length+time*1.5)%1
      bead.position.copy(tip).addScaledVector(shot.direction,-.24-age*2.6)
      bead.position.x+=Math.sin(i*75)*(.052+age*.26)
      bead.position.y+=Math.cos(i*8)*(.052+age*.24)
      bead.position.z+=age*age*.5
      bead.visible=bead.position.z<waterLevel
      bead.scale.setScalar((1-age)*(.016+.02*(i%3)))
    }
  }
}

export function* createFishing(menu,sounds,renderer,expire,models){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,.03,70)
  const water=yield* createWater(scene)
  const school=yield* createSchool(scene,models)
  yield
  const crossbow=createCrossbow()
  yield
  const bolt=makeBolt(),box=makeFishBox()
  const trail=makeTrail(scene)
  const spray=new THREE.Group()
  const dropGeometry=new THREE.SphereGeometry(1,7,5)
  const dropMaterial=new THREE.MeshBasicMaterial({color:0xd4ffff,transparent:true,opacity:.78,depthWrite:false})
  for(let i=0;i<22;i++)spray.add(new THREE.Mesh(dropGeometry,dropMaterial))
  scene.add(spray)
  scene.add(bolt,box)
  renderer.compileAsync(scene,camera)
  yield
  crossbow.compile(renderer)
  const field=$('fishing'),total=$('fish-count'),score=$('archer-points'),feedback=$('archer-feedback')
  const clock=$('archer-clock'),seconds=$('archer-time'),intro=$('archer-intro')
  const number=$('archer-number'),tick=$('archer-tick'),cue=$('archer-cue')
  const input=fishingInputs(menu,release)
  const previous=new THREE.Vector3(),look=new THREE.Vector3(),chase=new THREE.Vector3()
  let shot=null,caught=null,time=0,count=0,phase,elapsed,aspect,hideMessage=0
  let startsAt,endsAt,reloadAt,points,shots,unavailable

  function message(text,duration){
    feedback.textContent=text
    feedback.classList.toggle('below',input.aim.y>.4)
    hideMessage=time+duration
  }
  function stage(name){
    phase=name
    elapsed=0
  }
  function ready(starting=false){
    reloadAt=!starting && shot?time:-1
    stage(starting?'intro':'aim')
    shot=caught=null
    spray.visible=box.visible=bolt.visible=false
    camera.position.copy(eye)
    camera.quaternion.identity()
    input.enable(!starting)
    trail(null)
  }
  function resize(ratio){
    aspect=camera.aspect=ratio
    camera.updateProjectionMatrix()
  }
  function start(){
    ready(true)
    resize(innerWidth/innerHeight)
    shots=[]
    unavailable=[]
    school.swim(0,aimAspect(aspect),unavailable)
    count=points=time=0
    score.textContent='0'
    total.textContent='0'
    input.aim.set(0,.12)
    input.update(0,aspect)
    field.hidden=false
    menu.classList.add('playing')
    field.classList.add('starting')
    message('',0)
    clock.classList.remove('urgent')
    seconds.textContent='60'
    intro.hidden=false
    number.textContent=''
    $('archer-hint').textContent=matchMedia('(pointer:coarse)').matches?'Aim with the stick · Hold and release':'WASD to aim · Hold Space or drag to shoot'
    // Keep the game clock independent of the animation step and frame rate.
    const now=performance.now()
    startsAt=now+countdownDuration
    endsAt=startsAt+roundDuration
    countdown(now)
  }
  function countdown(now){
    const left=startsAt-now
    if(left<=0){
      intro.hidden=true
      field.classList.remove('starting')
      ready()
      $('archer-pull').focus({preventScroll:true})
      return
    }
    const digit=Math.ceil(left/1000)-1
    const label=digit?String(digit):'Catch Fish!'
    if(number.textContent!==label){
      number.textContent=label
      $('archer-countdown').hidden=!digit
      cue.hidden=!!digit
      sounds.countdown(!digit)
    }
    if(digit)tick.style.strokeDashoffset=100-(left-digit*1000)/10
  }
  function stop(){
    input.enable(false)
    field.hidden=true
    menu.classList.remove('playing')
    const end=clamp(performance.now()-startsAt,0,roundDuration)
    const completedShots=shots.filter(shot=>shot.at<end)
    return {...replayRound(completedShots,end),shots:completedShots,end}
  }

  function release(power){
    if(phase!=='aim' || performance.now()>=endsAt)return
    const {aim}=input
    const launch={at:Math.max(0,performance.now()-startsAt)+releaseMs,x:aim.x,y:aim.y,power,aspect:aimAspect(aspect)}
    if(launch.at>=roundDuration)return
    shots.push(launch)
    const path=[0]
    shot={...traceShot(launch,unavailable,path),...launch,path,travel:0}
    bolt.position.copy(shot.origin)
    bolt.quaternion.setFromUnitVectors(forward,shot.direction)
    bolt.visible=false
    input.enable(false)
    message('',0)
    stage('snap')
    sounds.latch()
  }
  function fly(roundTime){
    previous.copy(bolt.position)
    // Interpolate the same water-drag samples used to validate the catch.
    const finished=roundTime>=shot.at+shot.duration*1000
    shot.travel=flightTravel(shot,roundTime)
    bolt.position.copy(shot.origin).addScaledVector(shot.direction,shot.travel)
    if(finished)bolt.position.copy(shot.impact)
    if(previous.z>waterLevel && bolt.position.z<=waterLevel){
      water.splash(bolt.position)
      sounds.paddle(0,true)
    }
    if(finished && shot.hitIndex>=0){
      const impactTime=shot.at+shot.duration*1000
      school.swim(impactTime,shot.aspect,unavailable)
      caught=school.fish[shot.hitIndex]
      unavailable[caught.index]=impactTime+2300
    }
    if(caught){
      // A hit before the buzzer counts even if the box is still opening.
      total.textContent=String(++count)
      points+=caught.type.points
      score.textContent=String(points)
      shot.impact=bolt.position.clone()
      shot.fishStart=caught.position.clone()
      shot.contact=shot.impact.clone().sub(shot.fishStart).applyQuaternion(caught.mesh.quaternion.clone().invert())
      shot.heading=caught.mesh.rotation.z
      shot.flatHeading=Math.round(shot.heading/Math.PI)*Math.PI
      shot.tilt=caught.mesh.rotation.x
      shot.entryRotation=bolt.quaternion.clone()
      shot.cameraWeight=smooth(.015,.76,shot.travel/shot.distance)
      shot.landed=false
      caught.shadow.visible=false
      stage('reel')
      sounds.latch()
    }else if(finished){
      stage('miss')
      message(shot.travel<shot.distance-.12?'Short shot · Hold longer':'Miss',1.1)
    }
  }
  function follow(weight,centerX=0){
    // Offset the eye from the shaft so both the vanes and the point stay in view.
    const p=bolt.position
    chase.copy(p).addScaledVector(shot.direction,-3.32/Math.min(1,aspect+.26))
    chase.y+=1.36
    chase.x+=.84*Math.min(1,aspect)
    // Keep the camera above the shoal even when a miss reaches the lake bed.
    chase.z=Math.max(2.35,chase.z)
    camera.position.lerpVectors(eye,chase,weight)
    look.copy(p).addScaledVector(shot.direction,.4)
    look.y+=.28
    look.multiplyScalar(weight)
    camera.position.x+=centerX*(1-weight)
    look.x+=centerX*(1-weight)
    camera.lookAt(look)
  }
  function splashDrops(age){
    spray.visible=age>=0 && age<.54
    if(!spray.visible)return
    spray.children.forEach((drop,i)=>{
      const angle=i*2.4
      const radius=(1.4+.34*(i%5))*age
      drop.position.set(radius*Math.cos(angle),radius*Math.sin(angle),age*(3.5+i%4-10*age))
      drop.scale.setScalar((.035+.009*(i%3))*(1-age/.54))
      drop.scale.z*=1.8
    })
  }

  function retrieve(age){
    // Let the strike register, then take up the line in two pulls.
    const pull=.42*smooth(.12,.64,age)+.58*smooth(.53,1.19,age)
    const struggle=Math.sin(age*23)*smooth(0,.14,age)*(1-smooth(.66,1.23,age))
    const size=Math.min(1,aspect*1.25)
    const toss=clamp((age-1.15)/.62)
    const settle=Math.max(0,age-1.77)
    const bounce=Math.abs(Math.sin(22*settle))*Math.exp(-12*settle)
    const p=caught.position
    const submerged=p.z<waterLevel
    const mesh=caught.mesh
    const scale=caught.scale
    const stowedScale=Math.min(scale,caught.type.boxScale*size)
    const roll=caught.type.boxRoll
    const boxX=.42*Math.min(aspect,1.5)*size
    box.visible=age>.72
    box.scale.setScalar(size)
    box.position.set(boxX,-.76-3.65*(1-smooth(.72,1.27,age)+smooth(2.13,2.43,age))-.07*bounce,5)
    box.open(smooth(.76,1.14,age)*(1-smooth(1.92,2.21,age)))

    // Guide the catch past the left of the lid, then arc into the box.
    const liftX=-.65*Math.min(aspect,1)
    p.x=mix(shot.fishStart.x,liftX,pull)+.095*struggle
    p.y=mix(shot.fishStart.y,.16,pull)+.08*struggle
    p.z=mix(shot.fishStart.z,6.06,pull)
    const turn=smooth(.24,1.66,age)
    mesh.rotation.z=mix(shot.heading,shot.flatHeading,turn)+.18*struggle
    mesh.rotation.x=mix(shot.tilt,roll,turn)+.24*struggle
    mesh.scale.setScalar(mix(scale,stowedScale,smooth(.55,1.7,age)))
    if(submerged && p.z>=waterLevel && shot.surfaced===undefined){
      shot.surfaced=age
      spray.position.copy(p)
      water.splash(p)
      sounds.paddle(0,true)
    }
    if(shot.surfaced!==undefined)splashDrops(age-shot.surfaced)
    if(toss>0){
      p.x=mix(liftX,boxX,toss)
      p.y=mix(.16,box.position.y,toss)+.37*4*toss*(1-toss)
      p.z=mix(6.06,4.94,toss)+.9*4*toss*(1-toss)+.22*bounce
      mesh.rotation.z+=.16*Math.sin(toss*Math.PI)+.09*bounce
      mesh.rotation.x+=.25*Math.sin(toss*Math.PI*2)+.18*bounce
    }
    if(age>=1.77 && !shot.landed){
      shot.landed=true
      message('+'+caught.type.points+' pts · '+caught.type.name,1.45)
      sounds.land()
    }
    if(age>=2.21 && mesh.visible){
      mesh.visible=false
      sounds.latch()
    }

    // Rotate the shaft around its actual contact point as the tether tightens.
    bolt.visible=age<1.31
    if(bolt.visible){
      bolt.position.copy(shot.contact).applyQuaternion(mesh.quaternion)
        .multiplyScalar(mesh.scale.x/scale).add(p)
      const line=shot.lineDirection ??= new THREE.Vector3()
      line.copy(bolt.position).sub(shot.origin).normalize()
      bolt.quaternion.setFromUnitVectors(forward,line).slerp(shot.entryRotation,1-smooth(.1,.42,age))
      line.copy(forward).applyQuaternion(bolt.quaternion)
      const detach=smooth(1.09,1.31,age)
      bolt.position.addScaledVector(line,-1.35*detach)
      bolt.position.y-=2*detach
      follow(shot.cameraWeight*(1-smooth(.16,1.04,age)),p.x*(1-smooth(.72,1.12,age)))
    }
    if(age>=2.43)ready()
  }
  function render(dt,ratio){
    const now=performance.now()
    if(now>=endsAt)return expire()
    if(phase==='intro')countdown(now)
    const remaining=Math.min(60,Math.ceil((endsAt-now)/1000))
    if(seconds.textContent!==String(remaining)){
      seconds.textContent=String(remaining)
      clock.classList.toggle('urgent',remaining<=10)
    }
    if(aspect!==ratio)resize(ratio)
    time+=dt
    if(time>=hideMessage && feedback.textContent)feedback.textContent=''
    water.update(dt)
    const roundTime=Math.max(0,now-startsAt)
    elapsed+=dt
    if(phase==='snap' && roundTime>=shot.at){
      stage('flight')
      bolt.visible=true
    }
    school.swim(roundTime,phase==='flight' || phase==='snap'?shot.aspect:aimAspect(aspect),unavailable,caught)
    if(phase==='flight')fly(roundTime)
    if(phase==='snap'){
      // The bolt stays on the accelerating string until it clears the rail.
      const progress=clamp(1-(shot.at-roundTime)/releaseMs)
      crossbow.update(aspect,input.aim,shot.power*Math.cos(progress*Math.PI/2),0)
    }else if(phase==='flight'){
      follow(smooth(.015,.76,shot.travel/shot.distance))
      const kick=(.25+.75*shot.power)*Math.sin(Math.PI*clamp(elapsed/.125))
      crossbow.update(aspect,input.aim,0,-kick*.18,1.8*smooth(.04,.195,elapsed),true)
    }else if(phase==='miss'){
      const weight=smooth(.015,.76,shot.travel/shot.distance)
      const retrieve=smooth(.11,.5,elapsed)
      bolt.position.copy(shot.origin).addScaledVector(shot.direction,shot.travel*(1-retrieve))
      follow(weight*(1-smooth(.06,.44,elapsed)))
      if(elapsed>.5)ready()
    }else if(phase==='reel')retrieve(elapsed)
    if(phase==='aim' || phase==='intro'){
      const power=input.update(dt,aspect)
      const raise=1-smooth(0,.18,time-reloadAt)
      crossbow.update(aspect,input.aim,power,0,raise)
    }
    trail(bolt.visible?shot:null,bolt.position,time,phase==='reel'?elapsed:undefined)
    renderer.render(scene,camera)
    if(phase==='aim' || phase==='intro' || phase==='snap' || (phase==='flight' && elapsed<.195))crossbow.render(renderer)
  }
  return {start,stop,render}
}
