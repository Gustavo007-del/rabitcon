import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { asset, floorHeight, wave } from './world.js'
import {createSwimWake} from './lake.js'
import {createJetFire} from './jet-fire.js'
import {prepareMount,mountJetpack} from './jet-mount.js'
import {fitSuit} from './flight-suit.js'
import {cruiseSpeed} from './flight.js'

const { sin, cos, PI, exp } = Math
const { clamp, smoothstep, lerp, damp } = THREE.MathUtils

function addFace({ Head, Nose }) {
  const eyes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x29181a, roughness: .18 }),
    2
  )
  const glints = new THREE.InstancedMesh(
    new THREE.SphereGeometry(.007, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffec }),
    2
  )
  const strands = []
  for (let i = 0; i < 2; i++) {
    const sign = i ? 1 : -1
    const y = i ? .301 : .286
    const m = new THREE.Matrix4().makeRotationY(sign * 1.08)
    m.scale(new THREE.Vector3(.04, .047, .029))
    eyes.setMatrixAt(i, m.setPosition(sign*.169, y, .325))
    glints.setMatrixAt(i, new THREE.Matrix4().makeTranslation(sign*.182, y+.016, .351))
    for (let k = 0; k < 6; k++) {
      const points = []
      for (let j = 0; j <= 4; j++) {
        const t = j/4
        points.push([sign*(.076 + (.228+.04*sin(k*7))*t),
          -.032+.006*k + (.028*k-.092)*t - t*t*.046,
          .004 + .03*t - (.038+.008*k)*t*t])
        if (j) strands.push(...points[j-1], ...points[j])
      }
    }
  }
  Head.add(eyes, glints)
  const whiskers = new THREE.BufferGeometry()
  whiskers.setAttribute('position', new THREE.Float32BufferAttribute(strands, 3))
  const lines = new THREE.LineSegments(whiskers, new THREE.LineBasicMaterial({
    color: 0xfff4df, transparent: true, opacity: .24, depthWrite: false,
  }))
  Nose.add(lines)
  return { eyes, glints, lines }
}

let template
let jetpackTemplate,mountParts,suitTemplate,jetpackLoading=false
let packAsset
export function jetpackModel(){
  return packAsset??=new GLTFLoader().loadAsync(asset('/models/jetpack.glb'))
    .then(gltf=>gltf.scene).catch(error=>{packAsset=null;throw error})
}
function loadJetpack(){
  if(jetpackLoading)return
  jetpackLoading=true
  const loader=new GLTFLoader()
  loader.load(asset('/models/flight-suit.glb'),gltf=>{
    suitTemplate=gltf.scene
  },undefined,()=>console.warn('Flight accessories unavailable. Using the jetpack alone.'))
  jetpackModel().then(model=>{
    mountParts=prepareMount(model)
    jetpackTemplate=model
  }).catch(()=>{jetpackLoading=false})
}
export async function createRabbit({sun,day}) {
  const { scene } = await new GLTFLoader().loadAsync(asset('/models/rabbit.glb'))
  const coat = scene.getObjectByName('Coat')
  coat.castShadow = coat.receiveShadow = true
  coat.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8)
  coat.material.normalScale.multiplyScalar(.58)
  // Simulate backlit guard hairs at grazing angles on the coat.
  coat.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,{sun,day})
    shader.fragmentShader='uniform vec3 sun; uniform float day;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 worldNormal = inverseTransformDirection(normal,viewMatrix);
      float facing = 1.0 - max(dot(normal,normalize(vViewPosition)),0.0);
      float rim = pow(facing,2.3)*smoothstep(-.35,.84,dot(worldNormal,sun));
      outgoingLight += vec3(.8,.56,.26)*rim*day + diffuseColor.rgb*mix(vec3(.16,.11,.068),vec3(.035,.042,.056),day);
      #include <opaque_fragment>
    `)
  }

  template = scene
  return createPeerRabbit()
}

// Share the coat geometry and textures. Each visitor has their own skeleton.
export function createPeerRabbit() {
  const scene = clone(template)
  const root = new THREE.Group()
  root.name = 'Rabbit'
  // Gestures live below the networked root, so they never move a player's
  // collision body, camera target, or map marker.
  const body=new THREE.Group()
  root.add(body)
  body.add(scene)
  let pack,flames,mount,suit,unlocked=false,power=0,cruise=0,bank=0,lastYaw=0
  const rabbit={root,update,dispose,setJetpack}
  function setJetpack(owned){
    unlocked=owned
    if(!owned){
      pack?.removeFromParent()
      suit?.dispose()
      flames?.dispose()
      pack=flames=mount=suit=null
      bank=cruise=power=body.rotation.z=0
    }else if(!jetpackTemplate)loadJetpack()
  }
  function assemble(){
    // Pivot at the saddle, keeping the jets attached as the pack vectors
    // from downward thrust into an angled wake at cruising speed.
    pack=new THREE.Group()
    flames=createJetFire()
    mount=mountJetpack(pack,jetpackTemplate,mountParts,flames)
    pack.position.set(0,.32,.125)
  }
  const scale = .72 / 1.819
  scene.scale.setScalar(scale)
  scene.rotation.y = PI
  const coat = scene.getObjectByName('Coat')
  const original=coat.material
  coat.material=original.clone()
  coat.material.onBeforeCompile=original.onBeforeCompile
  const bones = Object.fromEntries(coat.skeleton.bones.map(b => [b.name, b]))
  const { Chest, Head, Nose, Tail, Pelvis } = bones
  const { eyes, glints, lines } = addFace(bones)
  const legs = ['L', 'R'].map(s => ({
    sign: s === 'L' ? 1 : -1,
    ear: bones['Ear'+s], tip: bones['Tip'+s], arm: bones['Arm'+s],
    paw: bones['Paw'+s], thigh: bones['Thigh'+s], hock: bones['Hock'+s]
  }))

  let phase = 0, stride = 0, jumpPitch = 0, prevAir = 0,gesture
  let wake,stroke=0
  rabbit.nose=Nose
  rabbit.kissing=start=>gesture?.kind==='kiss'&&gesture.start===start
  function act(kind,start,partner,reverse=false){
    body.position.set(0,0,0)
    body.rotation.y=0
    gesture={kind,start,partner,reverse}
  }
  function gesturePose(speed,air){
    const {kind,start,partner}=gesture
    const t=(performance.now()-start)/1900
    if(t>=1||air>.02||speed>1||(partner&&(!partner.root.parent||!partner.kissing(start)))){
      gesture=null
      body.position.set(0,0,0)
      body.rotation.y=0
      return
    }
    const weight=smoothstep(t,0,.29)*(1-smoothstep(t,.64,1))
    if(kind==='wave'){
      legs[0].arm.rotation.x+=weight*(-1.3+.32*sin(t*26))
    }else if(kind==='bow'){
      Chest.rotation.x+=weight*.48
      Head.rotation.x+=weight*.3
    }else if(kind==='kiss'){
      if(partner){
        const p=root.position,q=partner.root.position
        const dx=q.x-p.x,dz=q.z-p.z,distance=Math.hypot(dx,dz)
        const yaw=distance<.001 ? (gesture.reverse?PI:0) : Math.atan2(-dx,-dz)
        const angle=yaw-root.rotation.y
        body.rotation.y=Math.atan2(sin(angle),cos(angle))*weight
        // The nose lies 35 cm ahead of the rig. Meet at the midpoint,
        // and ease both rabbits back to their own footprints afterwards.
        const travel=(distance*.5-.36)*weight
        const x=p.x-sin(yaw)*travel,z=p.z-cos(yaw)*travel
        body.position.set(-sin(angle)*travel,floorHeight(x,z)+.013-p.y+.055*sin(weight*PI),-cos(angle)*travel)
      }
      Head.rotation.x-=weight*.09
      Head.rotation.y*=1-weight
      Head.rotation.z+=weight*.12
      Chest.position.z+=weight*(partner ? .018 : .12)
      if(t>.34&&t<.58)eyes.visible=glints.visible=false
      if(!partner)legs[0].arm.rotation.x-=weight*(1.1+.32*cos(t*9))
    }
  }
  function update(dt, time, speed = 0, air = 0, boosting=false, swim=0, waterTime=time,deploy=0) {
    const velocity = (air-prevAir) / Math.max(dt, .001)
    prevAir = air
    if(!unlocked)deploy=0
    if(deploy&&!pack&&jetpackTemplate)assemble()
    if(pack){
      if(deploy&&!pack.parent)body.add(pack)
      if(!deploy&&pack.parent)pack.removeFromParent()
      if(deploy&&!suit&&suitTemplate)suit=fitSuit(suitTemplate,bones,pack,scale)
      mount(smoothstep(deploy,0,.76))
      const turn=root.rotation.y-lastYaw
      const rate=Math.atan2(sin(turn),cos(turn))/Math.max(dt,.001)
      lastYaw=root.rotation.y
      const flying=boosting||air>1.1
      power=damp(power,boosting?1:0,boosting?18:7,dt)
      cruise=damp(cruise,flying?smoothstep(speed,5,cruiseSpeed):0,7,dt)
      bank=damp(bank,flying?clamp(rate*.14,-.42,.42):0,7,dt)
      body.rotation.z=bank
      pack.rotation.x=-.14*power-.72*cruise
      suit?.pose(deploy)
      flames.update(time,air>.015?power*smoothstep(deploy,.86,1):0,cruise,bank*.82)
    }
    const fast = clamp(speed/9, 0, 1)
    const jump = smoothstep(air, 0, .35)
    const moving = smoothstep(speed, .02, 1.65)
    stride = damp(stride, moving, moving > stride ? 14 : 19, dt)
    if (stride < .007) phase = 0
    else phase = (phase + dt*(1.72 + 1.91*fast)) % 1
    jumpPitch = damp(jumpPitch, clamp(-velocity*.075, -.35, .37), 18, dt)

    // A bound has a short contact phase. The hind legs push off together,
    // extend behind the hips, then tuck back beneath the chest for landing.
    const t = clamp((phase-.066)/.84, 0, 1)
    const arc = 4*t*(1-t)
    const run = stride*(1-jump)*(1-swim)
    const reach = run*arc + jump
    const flex = run*(1-arc)
    let lift = run*arc*lerp(.139,.288,fast)
    if(swim){
      if(!wake){
        wake=createSwimWake()
        root.add(wake.mesh)
      }
      // Small alternating strokes also keep a resting rabbit afloat.
      stroke=(stroke+dt*(3.8+speed*2.08))%(2*PI)
      const p=root.position
      lift+=swim*(wave(p.x,p.z,waterTime)*.72+.011*sin(stroke*2)+.009*sin(time*3))
    }
    wake?.update(waterTime,swim,speed)
    const brace=deploy>0&&deploy<1?sin(PI*smoothstep(deploy,.22,1)):0
    const nod=.075*sin(PI*smoothstep(deploy,.62,.93))
    lift-=.026*brace*(1-swim)
    if(pack)pack.position.y=.32+lift+.003*power*sin(time*28)
    const pitch = -.202*sin(2*PI*t)*run + jumpPitch*jump*(1-power)
    const breathe = sin(time*4.8 + .28*sin(time*.7))
    const sniff = (.58+.42*sin(2.62*time))*(1-stride)
    const look = sin(.86*time)*Math.pow(.5+.5*sin(time*.68), 4)*(1-stride)*(1-jump)
    scene.position.y = scale*.906 + lift
    Pelvis.rotation.x = pitch
    Pelvis.rotation.z = swim*.067*sin(stroke)
    Pelvis.scale.y = 1-.078*flex+.019*reach
    Pelvis.position.y = -.41-.015*flex
    Chest.position.z = .21+.087*reach-.019*flex
    Chest.scale.set(1+.012*breathe, 1+.013*breathe, 1)
    Chest.rotation.x = .047*flex - .71*pitch + .03*reach - .35*power + .36*cruise - .13*swim
    Head.rotation.set(-.053-.04*sniff+.033*breathe+.084*flex-.21*pitch, .56*look, -.13*look)
    Head.rotation.x+=power*.1-cruise*.17-swim*.12+.095*brace+nod
    Head.rotation.z-=bank*.52
    Nose.position.y = .12 + sniff*.009*sin(26*time)
    Nose.scale.x = 1+sniff*.098*cos(26*time)
    Tail.rotation.x = .26*reach + .075*sin(5.9*time)
    Tail.rotation.y = .115*sin(time*5.3)*(.34+stride)
    const blink = ((time+1.9)%5.1)
    eyes.visible = glints.visible = blink > .085

    for (const {sign, ear, tip, arm, paw, thigh, hock} of legs) {
      const flick = exp(-((time%6.8 - (sign>0 ? 2.2 : 4.5))**2)*15)
      const lag = run*sin(phase*2*PI-.45)
      ear.rotation.set(
        -.122-.42*reach-.21*stride+.115*lag+.034*sin(time*2.2+sign)+power*(.19-.09*cruise)-.35*brace,
        sign*(.078+.49*flick+.061*sin(time*1.86+sign)),
        sign*(-.032-.21*flick-.046*sin(time*2.45+sign)-power*(.16+.065*sin(15*time+sign)))
      )
      tip.rotation.x = -.058-.21*reach+.094*lag+power*.14*sin(time*19+sign)
      tip.rotation.z = sign*.119*flick*sin(18*time)
      const fore = reach*(.485+.265*sin(t*2*PI)+.1*sign*(t-.47))
      arm.rotation.x = -fore+.118*flex+power*.62-cruise*.88
      arm.rotation.z=sign*(power*.32+cruise*.16+.23*brace)
      paw.rotation.x = fore*.64+.11*reach
      thigh.position.z = -.113-.082*reach
      thigh.rotation.x = reach*.745-.075*flex+cruise*.28
      hock.rotation.x = -reach*.365-.055*flex
      if(swim){
        const pull=sign*sin(stroke),kick=sign*cos(stroke-.38)
        const strength=.36+.64*stride
        arm.rotation.x+=swim*(-.42+.84*strength*pull)
        arm.rotation.z+=swim*sign*(.29+.18*sign*cos(stroke))
        paw.rotation.x+=swim*(.39-.47*pull)
        thigh.rotation.x+=swim*(.68+.44*strength*kick)
        hock.rotation.x-=swim*(.33+.49*strength*pull)
        ear.rotation.x+=swim*(-.19+.083*kick)
        tip.rotation.x+=swim*.09*pull
      }
    }
    if(gesture)gesturePose(speed,air)
  }
  update(0, 0)
  function dispose() {
    wake?.mesh.material.dispose()
    suit?.dispose()
    flames?.dispose()
    root.removeFromParent()
    coat.skeleton.dispose()
    coat.material.dispose()
    for (const mesh of [eyes, glints, lines]) {
      mesh.dispose?.()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
  rabbit.act=act
  return rabbit
}

export function setRabbitGender(rabbit,gender) {
  const coat=rabbit.root.getObjectByName('Coat')
  if(!coat)return
  // Keep the original fur texture and lighting while tinting female coats.
  coat.material.color.set(gender==='female' ? 0xf7c9d9 : 0xffffff)
}
