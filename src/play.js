import {farmBarrier} from './carrot-rush.js'
import {carnivalMusic} from './carnival.js'
import * as THREE from 'three'
import {height, floorHeight, cabinAt, cabins, insideCabin, clamp, mix, smooth, collisions, swimAmount, swimSpeed} from './world.js'
import {heading} from './zipline-path.js'
import {shopWall} from './shop-site.js'
import {takeOff,advanceFlight} from './flight.js'
import {dock,onDock} from './dock.js'

export const $=id=>document.getElementById(id)
export function bindStick(joy,stick){
  let pointer=null
  function update(e){
    const bounds=joy.getBoundingClientRect()
    const radius=bounds.width*.36
    stick.set((e.clientX-bounds.left-bounds.width/2)/radius,(e.clientY-bounds.top-bounds.height/2)/radius).clampLength(0,1)
    joy.firstElementChild.style.transform='translate('+stick.x*radius*.84+'px,'+stick.y*radius*.84+'px)'
  }
  function reset(){
    if(pointer!==null && joy.hasPointerCapture(pointer))joy.releasePointerCapture(pointer)
    pointer=null
    stick.set(0,0)
    joy.firstElementChild.style.transform=''
  }
  joy.onpointerdown=e=>{
    if(pointer!==null || e.button!==0)return
    pointer=e.pointerId
    joy.setPointerCapture(pointer)
    update(e)
  }
  joy.onpointermove=e=>{if(e.pointerId===pointer)update(e)}
  joy.onlostpointercapture=e=>{if(e.pointerId===pointer)reset()}
  return reset
}
function soundscape() {
  let music
  let muted=false
  try{muted=localStorage.getItem('rabitcon-muted')==='true'}catch{}
  let ctx, volume,enabled=!muted,lastStep=0,rocket,thrust=false,splash,lastSplash=0
  const button=$('audio')
  button.ariaPressed=String(enabled)
  button.title=button.ariaLabel=enabled?'Mute world sounds':'Enable world sounds'
  function tone(frequency,duration=.13,gain=.055,type='sine',end=frequency*.65){
    if(!enabled||!ctx||ctx.state!=='running')return
    const time=ctx.currentTime,osc=ctx.createOscillator(),env=ctx.createGain()
    osc.type=type;osc.frequency.setValueAtTime(frequency,time)
    osc.frequency.exponentialRampToValueAtTime(Math.max(30,end),time+duration)
    env.gain.setValueAtTime(.0001,time)
    env.gain.exponentialRampToValueAtTime(gain,time+.012)
    env.gain.exponentialRampToValueAtTime(.0001,time+duration)
    osc.connect(env).connect(volume);osc.start(time);osc.stop(time+duration+.01)
  }
  function unlock(){if(enabled){if(!ctx)start();else ctx.resume().catch(()=>{})}}
  window.addEventListener('pointerdown',unlock,{once:true,capture:true})
  window.addEventListener('keydown',unlock,{once:true,capture:true})
  function chirp() {
    if(ctx.state==='running'){
      const pitch=1850+Math.random()*1420
      for(let j=0;j<2+Math.random()*3;j++){
        const t=ctx.currentTime+.145*j
        const tone=ctx.createOscillator(), env=ctx.createGain()
        tone.frequency.setValueAtTime(pitch*(1+Math.random()*.12),t)
        tone.frequency.exponentialRampToValueAtTime(pitch*1.45,t+.057)
        tone.frequency.exponentialRampToValueAtTime(pitch*.86,t+.125)
        env.gain.setValueAtTime(0,t)
        env.gain.linearRampToValueAtTime(.011,t+.023)
        env.gain.exponentialRampToValueAtTime(.0001,t+.133)
        tone.connect(env).connect(volume)
        tone.start(t);tone.stop(t+.14)
      }
    }
    setTimeout(chirp,3800+Math.random()*7200)
  }
  function start() {
    ctx=new AudioContext()
    volume=ctx.createGain()
    volume.gain.value=.65
    volume.connect(ctx.destination)
    music=carnivalMusic(ctx,volume)
    const waves=ctx.createBuffer(2,ctx.sampleRate*5,ctx.sampleRate)
    for(let ch=0;ch<2;ch++) {
      const data=waves.getChannelData(ch)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    }
    const source=ctx.createBufferSource()
    source.buffer=waves
    source.loop=true
    for(const [hz,range,speed,level] of [[430,197,.113,.27],[1840,660,.199,.048]]){
      const filter=ctx.createBiquadFilter(), breeze=ctx.createOscillator(), amp=ctx.createGain(), out=ctx.createGain()
      breeze.frequency.value=speed
      amp.gain.value=range
      filter.type='lowpass'
      filter.frequency.value=hz
      filter.Q.value=-3
      out.gain.value=level
      breeze.connect(amp).connect(filter.frequency)
      source.connect(filter).connect(out).connect(volume)
      breeze.start()
    }
    source.start()
    const exhaust=ctx.createBiquadFilter()
    exhaust.type='lowpass'
    exhaust.frequency.value=620
    rocket=ctx.createGain()
    rocket.gain.value=0
    source.connect(exhaust).connect(rocket).connect(volume)
    const water=ctx.createBiquadFilter()
    water.type='bandpass'
    water.frequency.value=1160
    water.Q.value=.65
    splash=ctx.createGain()
    splash.gain.value=0
    source.connect(water).connect(splash).connect(volume)
    setTimeout(chirp,500)
  }
  button.onclick=async ()=>{
    enabled=!enabled
    try{localStorage.setItem('rabitcon-muted',String(!enabled))}catch{}
    if(enabled)unlock()
    else if(ctx)await ctx.suspend()
    button.ariaPressed=String(enabled)
    button.title=button.ariaLabel=enabled?'Mute world sounds':'Enable world sounds'
  }
  return {jump:()=>tone(365,.19,.095,'triangle',165),land:()=>tone(95,.11,.055,'triangle',48),
    pickup(thorns){
      if(thorns)return tone(210,.22,.052,'triangle',75)
      tone(696,.19,.034,'sine',880)
      tone(1044,.31,.022,'sine',1320)
    },
    carnival(level){if(enabled)music?.(level)},
    countdown(go){tone(go?880:440,go?.26:.105,.062,'sine',go?1320:440)},
    latch(){tone(1140,.055,.034,'sine',590);tone(275,.095,.055,'triangle',91)},
    servo(closing){
      tone(closing?295:780,.145,.024,'triangle',closing?825:246)
      tone(closing?970:570,.046,.019,'sine',385)
    },
    step:()=>{const now=performance.now();if(now-lastStep>260){lastStep=now;tone(120,.055,.016,'triangle',72)}},
    paddle(speed,entry){
      if(!enabled||!splash||ctx.state!=='running')return
      const t=ctx.currentTime
      if(!entry&&(speed<.28||t-lastSplash<.46-.052*speed))return
      lastSplash=t
      const gain=splash.gain
      gain.cancelScheduledValues(t)
      gain.setValueAtTime(.001,t)
      gain.linearRampToValueAtTime(entry ? .31 : .055+.017*speed,t+.036)
      gain.exponentialRampToValueAtTime(.001,t+(entry ? .48 : .24))
    },
    boost(on){
      if(!rocket||thrust===on)return
      thrust=on
      if(on)tone(85,.42,.09,'triangle',280)
      rocket.gain.setTargetAtTime(on ? .49 : 0,ctx.currentTime,on ? .04 : .09)
    }}
}

export function play(camera,rabbit,trees,onQuality) {
  const el=$('view'), panel=$('panel'), hints=$('instructions')
  const keys=new Set(), stick=new THREE.Vector2(), input=new THREE.Vector2(), vel=new THREE.Vector2()
  const hero=rabbit.root
  const boatCenter=new THREE.Vector3()
  const {hitsTree,clear,canMove}=collisions(trees)
  let swim=0
  let yaw,pitch,zoom,actual,ground,air,vertical,speed,hideAt=Infinity
  let boosting=false,flight=null,deploy=0,primed=false,finishTap=false
  function place({x,z,yaw:heading,air:altitude=0,boosting:powered},resetView=false) {
    air=altitude
    vertical=speed=0
    boosting=primed=finishTap=false
    flight=controls.jetpack && (powered||air>1.1)?takeOff({x,z,yaw:heading,air}):null
    deploy=0
    ground=floorHeight(x,z)
    swim=swimAmount(ground,air)
    hero.position.set(x,ground+air,z)
    hero.rotation.y=heading
    vel.set(0,0)
    if(!resetView)return
    yaw=camera.aspect<.68?.116:0
    pitch=.14
    zoom=actual=5.1
    $('zoom').value=zoom
    document.body.classList.remove('hide')
    hints.classList.remove('dim')
    hideAt=Infinity
  }
  const controls={
    update,place,stop,clear,axes,rooted:false,ride:null,doors:[],jetpack:false,
    face(x,z){
      const p=hero.position
      yaw=Math.atan2(p.x-x,p.z-z)
      pitch=.14
    },
    get yaw(){return yaw},
    pose(){
      const {x,z}=hero.position
      return {x,z,yaw:hero.rotation.y%(2*Math.PI),speed,air,boosting,
        ...(controls.jetpack&&{deploy:Math.round(deploy*100)/100})}
    }
  }
  function reset(){
    if(controls.rooted||controls.ride)return
    place({x:0,z:0,yaw:-1.18},true)
    controls.onReset?.()
  }
  reset()
  const toggle=()=>{
    if(panel.open)panel.close()
    else{
      stop()
      panel.showModal()
    }
  }
  $('settings').onclick=toggle
  const quick=$('quick-settings'),menu=$('quick-menu')
  function showMenu(open){
    menu.hidden=!open
    quick.setAttribute('aria-expanded',String(open))
    if(open)stop()
  }
  quick.onclick=()=>showMenu(menu.hidden)
  menu.addEventListener('click',e=>{
    if(e.target.closest('button')?.id!=='audio')showMenu(false)
  })
  function dismiss(e){
    if(!menu.hidden&&!menu.contains(e.target)&&!quick.contains(e.target))showMenu(false)
  }
  document.addEventListener('pointerdown',dismiss,true)
  document.addEventListener('focusin',dismiss)
  window.addEventListener('keydown',e=>{
    if(menu.hidden)return
    if(e.code==='Escape'){
      showMenu(false)
      quick.focus()
      e.preventDefault()
      e.stopImmediatePropagation()
    }else if(!['Tab','Enter','Space','ShiftLeft','ShiftRight'].includes(e.code))showMenu(false)
  },true)
  panel.addEventListener('click',ev=>{if(ev.target===panel)panel.close()})
  $('reset').onclick=reset
  $('quality').onchange=()=>onQuality($('quality').value)
  $('hints').onchange=()=>{
    document.body.classList.toggle('noHints',!$('hints').checked)
    hints.classList.remove('dim')
    hideAt=Infinity
  }
  $('zoom').oninput=()=>zoom=Number($('zoom').value)
  const north=()=>{yaw=0;pitch=.14}
  const full=async ()=>{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  $('fullscreen').onclick=full
  if(!document.fullscreenEnabled)$('fullscreen').hidden=true
  document.onfullscreenchange=()=>{
    $('fullscreen').ariaPressed=String(!!document.fullscreenElement)
    $('fullscreen').ariaLabel=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen'
  }
  const sounds=soundscape()
  controls.sounds=sounds
  let touchBoost=false
  function hop(){
    if(!controls.counting&&!controls.rooted&&!controls.ride&&!air&&swim<.25){vertical=5.32;sounds.jump()}
  }
  function jump(){
    const {x,z}=hero.position
    if(controls.racing||!controls.jetpack||cabinAt(x,z)>=0)return hop()
    if(!controls.rooted&&!controls.ride)primed=true
  }
  function releaseJump(){
    if(touchBoost||keys.has('Space'))return
    // Even a tap between animation frames gets a complete lock and stow.
    if(primed&&!flight&&deploy<1){
      hop()
      finishTap=true
    }
    primed=false
  }
  $('jump').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);touchBoost=true;jump()}
  for(const type of ['pointerup','pointercancel','lostpointercapture'])$('jump').addEventListener(type,()=>{
    touchBoost=false
    releaseJump()
  })
  window.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey || e.isComposing)return
    if(e.code==='Space' && e.target.tagName==='BUTTON')return
    if(['Space','ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.code))e.preventDefault()
    keys.add(e.code)
    if(e.repeat)return
    switch(e.code){
      case 'Space':jump();break
      case 'KeyF':if(document.fullscreenEnabled)full();break
      case 'KeyR':reset();break
      case 'KeyN':north();break
      case 'KeyH':document.body.classList.toggle('hide');break
      case 'Escape':
        e.preventDefault()
        if(document.body.classList.contains('hide')) document.body.classList.remove('hide')
        else toggle()
        break
    }
  })
  window.addEventListener('keyup',e=>{
    keys.delete(e.code)
    if(e.code==='Space')releaseJump()
  })
  window.addEventListener('blur',stop)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  for(const b of document.querySelectorAll('button'))b.addEventListener('click',()=>b.blur())
  let drag=null
  el.onpointerdown=e=>{
    if(drag || e.button!==0)return
    el.setPointerCapture(e.pointerId)
    drag=e
  }
  el.onpointermove=e=>{
    if(!drag || e.pointerId!==drag.pointerId)return
    yaw-=(e.clientX-drag.clientX)*.0048
    pitch=clamp(pitch+(e.clientY-drag.clientY)*.0038,-1.55,1.06)
    drag=e
  }
  el.onlostpointercapture=()=>drag=null
  el.onwheel=e=>{
    e.preventDefault()
    zoom=clamp(zoom*Math.exp(clamp(e.deltaY,-120,120)*.00165),1.8,9)
    $('zoom').value=zoom
  }
  const stopStick=bindStick($('joystick'),stick)
  function stop(){
    keys.clear()
    touchBoost=false
    primed=finishTap=false
    deploy=0
    boosting=false
    sounds.boost(false)
    if(drag && el.hasPointerCapture(drag.pointerId))el.releasePointerCapture(drag.pointerId)
    drag=null
    stopStick()
    vel.set(0,0)
    speed=0
    controls.onStop?.()
  }
  const down=(a,b)=>Number(keys.has(a)||keys.has(b))
  function axes(){
    input.set(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),down('KeyS','ArrowDown')-down('KeyW','ArrowUp'))
    return input.add(stick).clampLength(0,1)
  }
  const canLand=(x,z)=>canMove(x,z)&&!controls.overHull?.(x,z)
  function walk(dt,time) {
    axes()
    const p=hero.position,ox=p.x,oz=p.z
    if(flight?.limited||!controls.jetpack||controls.rooted||
       (primed&&!flight&&cabinAt(ox,oz)>=0))primed=finishTap=false
    const before=deploy
    // Let the harness, lenses and fins settle in sequence. A quick tap
    // still hops immediately, and a repeat boost needs less wind-up.
    const duration=flight ? .22 : finishTap ? .34 : .64
    deploy=clamp(deploy+dt*(primed||finishTap ? 1/duration : -1/.46))
    if(before<.29&&deploy>=.29)sounds.servo(true)
    if(before>.82&&deploy<=.82)sounds.servo(false)
    if(before<1&&deploy===1){
      finishTap=false
      sounds.latch()
    }
    boosting=primed&&deploy===1
    sounds.boost(boosting)
    if(boosting||flight){
      swim=0
      // With the stick centred, fly where the camera is looking.
      const course=yaw+(input.lengthSq()>.04?Math.atan2(-input.x,-input.y):0)
      if(!flight){
        flight=takeOff({x:ox,z:oz,yaw:course,air})
        if(hideAt===Infinity)hideAt=time+3
      }
      const landed=advanceFlight(flight,dt,course,boosting,canLand)
      p.set(flight.x,flight.y+.013,flight.z)
      ground=floorHeight(p.x,p.z)
      air=Math.max(0,flight.y-ground)
      speed=flight.speed
      vertical=0
      vel.set(0,0)
      const turn=flight.yaw-hero.rotation.y
      hero.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*12))
      if(landed){
        flight=null
        swim=swimAmount(ground)
        if(swim)sounds.paddle(0,true)
        else sounds.land()
      }
      if(time>hideAt)hints.classList.add('dim')
      return
    }
    if(controls.rooted||controls.counting){
      input.set(0,0)
      vel.set(0,0)
    }
    const running=down('ShiftLeft','ShiftRight')||stick.length()>.88
    const pace=mix(running?9:4.1,running?swimSpeed:2.15,swim)
    input.multiplyScalar(pace)
    const c=Math.cos(yaw),s=Math.sin(yaw)
    input.set(c*input.x+s*input.y,-s*input.x+c*input.y)
    // Walk to the starting line using the regular movement substeps,
    // collisions and network updates, including on a slow phone.
    const target=controls.lineup?.[0]
    if(target && !controls.rooted){
      const stamp=performance.now()
      dt=Math.max(dt,Math.min(.3,(stamp-controls.lineupStamp)/1000))
      controls.lineupStamp=stamp
      input.set(target.x-ox,target.z-oz)
      if(input.length()<=dt*8.5)controls.lineup.shift()
      input.multiplyScalar(1/Math.max(dt,.001)).clampLength(0,8.5)
      vel.copy(input)
    }
    vel.lerp(input,1-Math.exp(-dt*(air>0?6:14-9*swim)))
    if(swim)vel.clampLength(0,mix(9,swimSpeed,swim))
    const steps=1+Math.floor(vel.length()*dt/.094)
    for(let j=0;j<steps;j++){
      const x=p.x+vel.x*dt/steps,z=p.z+vel.y*dt/steps
      if(canMove(x,p.z,controls.doors)&&!controls.hullBlocks?.(p.x,p.z,x,p.z))p.x=x
      if(canMove(p.x,z,controls.doors)&&!controls.hullBlocks?.(p.x,p.z,p.x,z))p.z=z
    }
    speed=Math.hypot(p.x-ox,p.z-oz)/Math.max(.00001,dt)
    if(input.length()>.02 || controls.counting){
      const heading=input.length()>.02?Math.atan2(-input.x,-input.y):0
      const theta=heading-hero.rotation.y
      hero.rotation.y+=Math.atan2(Math.sin(theta),Math.cos(theta))*(1-Math.exp(-dt*14))
      if(hideAt===Infinity)hideAt=time+4
    }
    if(time>hideAt)hints.classList.add('dim')
    const surface=floorHeight(p.x,p.z),wasSwimming=swim
    // Step off the unrailed deck in a short arc before meeting the water.
    // Reuse the normal jump pose and its height budget on the wire.
    if(surface<0&&onDock(ox,oz)){
      air=Math.min(1.08,air+Math.min(.78,dock.y-surface))
      vertical=Math.min(0,vertical)
    }
    const previous=air
    vertical-=dt*15.7
    air=Math.max(0,air+vertical*dt)
    swim=swimAmount(surface,air)
    if(!air){
      if(previous>0&&!swim)sounds.land()
      vertical=0
    }
    if(swim>.25)sounds.paddle(speed,wasSwimming<=.25)
    else if(speed>.9 && air<.03)sounds.step()
    p.y=surface+air+.013
    ground=mix(ground,surface,1-Math.exp(-dt*14))
  }
  function update(dt,time){
    const trip=controls.ride
    if(trip?.animate)return trip.animate(dt,time,camera)
    if(trip){
      air=vertical=speed=swim=0
      boosting=primed=finishTap=false
      flight=null
      deploy=0
      sounds.boost(false)
      ground=trip.y-.013
      hero.position.set(trip.x,trip.y,trip.z)
      hero.rotation.set(trip.pitch||0,trip.yaw,trip.roll||0,'YXZ')
      if(trip.boat){
        if(trip.lastYaw===undefined){
          yaw=trip.yaw
          pitch=.275
        }else yaw+=trip.yaw-trip.lastYaw
        trip.lastYaw=trip.yaw
      }else if(trip.initialYaw===undefined){
        trip.initialYaw=yaw
        trip.initialPitch=pitch
      }
      if(!trip.boat && !trip.facing){
        const turn=Math.atan2(Math.sin(heading-trip.initialYaw),Math.cos(heading-trip.initialYaw))
        yaw=trip.initialYaw+turn*trip.mount
        pitch=mix(trip.initialPitch,.025,trip.mount)
        trip.facing=trip.mount===1
      }
    }else{
      hero.rotation.x=hero.rotation.z=0
      walk(dt,time)
    }
    rabbit.update(dt,time,speed,air,boosting,swim,time,deploy)

    // Track from the side of the wire. Ease back to the walking heading
    // on dismount without changing the player's orbit or zoom bindings.
    const viewYaw=yaw+(trip ? trip.weight*.44 : 0)
    const ascent=flight ? smooth(.15,4.5,air) : 0
    // Keep the orbit above the hillside, then tilt in place to see the high sun.
    const viewPitch=Math.max(controls.racing ? .55 : -.29,pitch)+(trip ? trip.weight*.15 : ascent*.10)
    // Orbit the hull rather than an individual bench, keeping the stern
    // and wake clear of the mobile controls from every seat.
    const p=trip?.boat ? boatCenter.set(trip.cx,trip.y,trip.cz) : hero.position
    const c=Math.cos(viewYaw),s=Math.sin(viewYaw)
    // Bring the pilot higher in the frame to leave room for the full wake.
    const tilt=viewPitch+(trip?.boat ? .046 : .20-.162*ascent-.09*swim)
    const dx=s*Math.cos(tilt),dz=c*Math.cos(tilt)
    const range=trip?.boat ? Math.max(4.5,zoom+2.6) : controls.racing ? 8.5 : mix(zoom,Math.max(5.5,zoom+.85),ascent)
    const focus=ground+.322+.09*swim+air*(flight ? mix(.56,1,smooth(.4,1.6,air)) : .56)
    let reach=range
    for(let i=.16;i<range;i+=.14) {
      const x=p.x+dx*i,z=p.z+dz*i
      const h=cabins[cabinAt(x,z)]
      const ceiling=h && focus+i*Math.sin(tilt)>h[5]+2.17*h[3]-.08
      const rail=controls.racing?0:farmBarrier(x,z)
      if(air<5&&((rail && rail>focus+i*Math.sin(tilt)-height(x,z))||ceiling||insideCabin(x,z,.12,controls.doors)||shopWall(x,z,.12))){reach=Math.max(.32,i-.17);break}
      if(air<14&&hitsTree(x,z)){reach=Math.max(.65,i-.17);break}
    }
    actual=Math.min(reach,mix(actual,reach,1-Math.exp(-dt*7)))
    const x=p.x+dx*actual,z=p.z+dz*actual
    const cy=focus+actual*Math.sin(tilt)
    const terrain=height(x,z)
    let rise=Math.max(0,trip?.boat||swim||terrain<0 ? .35-cy : 0,terrain+.42-cy)
    // Lift above convex terrain as well as the ground right under the camera.
    for(let fraction=.24;fraction<1;fraction+=.12){
      const px=mix(p.x,x,fraction),pz=mix(p.z,z,fraction)
      const y=swim&&onDock(px,pz) ? dock.y : height(px,pz)
      rise=Math.max(rise,(y+.27-mix(p.y+.32,cy,fraction))/fraction)
    }
    camera.position.set(x,cy+rise,z)
    const correction=Math.atan2(actual*Math.sin(tilt)+rise,actual*Math.cos(tilt))-tilt
    camera.rotation.set(-viewPitch-correction+(controls.racing?0:Math.max(0,-.29-pitch)),viewYaw,0,'YXZ')
    camera.updateMatrixWorld()
  }
  return controls
}
