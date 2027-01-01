import * as THREE from 'three'
import {paintedParts} from './painted-parts.js'
import {random,smooth} from './world.js'
import {farm,counter,crop,plots,varieties} from './carrot-rush.js'

const cedar=0xa96133,heartwood=0x74381e,oak=0xd59856,iron=0x394742
const cream=0xffecb8,orange=0xf36224,leaf=0x327558,gold=0xffb939

function signboard(){
  const canvas=document.createElement('canvas')
  canvas.width=1536
  canvas.height=320
  const c=canvas.getContext('2d'),rand=random(287)
  const back=c.createLinearGradient(0,0,0,320)
  back.addColorStop(0,'#28614a')
  back.addColorStop(1,'#0c3329')
  c.fillStyle=back
  c.fillRect(0,0,1536,320)
  for(let i=0;i<1600;i++){
    c.fillStyle=rand()<.5?'#ffefa209':'#091f1f12'
    c.fillRect(rand()*1536,rand()*320,rand()*230,rand()*3)
  }
  c.strokeStyle='#ffcf79'
  c.lineWidth=6
  c.beginPath()
  c.roundRect(14,14,1508,292,40)
  c.stroke()
  c.font='900 162px Georgia, serif'
  c.textAlign='center'
  c.lineWidth=15
  c.strokeStyle='#421d0d'
  c.strokeText('CARROT RUSH',768,230,1110)
  c.fillStyle='#dc6724'
  c.fillText('CARROT RUSH',768,229,1110)
  c.fillStyle='#ffe6a1'
  c.fillText('CARROT RUSH',768,217,1110)
  for(const side of [-1,1]){
    c.save()
    c.translate(768+side*640,158)
    c.rotate(side*.38)
    for(let i=-1;i<=1;i++){
      c.beginPath()
      c.ellipse(i*25,-66,16,48,i*.63,0,Math.PI*2)
      c.fillStyle=i?'#81bf52':'#c6e775'
      c.fill()
    }
    c.fillStyle='#ff8925'
    c.beginPath()
    c.moveTo(0,118)
    c.bezierCurveTo(-32,62,-93,-42,0,-42)
    c.bezierCurveTo(86,-42,36,56,0,118)
    c.fill()
    c.fillStyle='#ffe28f'
    c.fillRect(-46,-2,38,7)
    c.fillRect(4,32,30,6)
    c.restore()
  }
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=8
  const material=new THREE.MeshBasicMaterial({map})
  // A brief warm reflection crosses the painted lettering every few seconds.
  const glint={value:-1}
  material.onBeforeCompile=shader=>{
    shader.uniforms.glint=glint
    shader.fragmentShader='uniform float glint;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`
        #include <map_fragment>
        float shine=1.-smoothstep(0.,.09,abs(vMapUv.x-.08*vMapUv.y-glint));
        diffuseColor.rgb+=vec3(.38,.29,.14)*shine*diffuseColor.r;
      `)
  }
  return {sign:new THREE.Mesh(new THREE.PlaneGeometry(4.6,.96),material),glint}
}

function farmStand(group,lights){
  const stall=new THREE.Group(),wood=paintedParts(),lanterns=[]
  group.add(stall)
  stall.position.set(counter.x-farm.x,0,counter.z-farm.z)
  function board(x,y,z,w,h,d,color,tilt=0){
    wood.add(new THREE.BoxGeometry(w,h,d).rotateX(tilt),color,x,y,z)
  }
  for(const side of [-1,1]){
    const x=side*2.03
    board(x,1.41,0,.17,2.9,.19,cedar)
    wood.rod([x,1.42,.01],[x-side*.67,2.1,.01],.08,oak)
    board(x,1.72,.25,.09,.08,.5,iron)
    const lamp=paintedParts()
    lamp.add(new THREE.BoxGeometry(.21,.31,.21),cream,0,-.28,0)
    for(const y of [-.46,-.09])lamp.add(new THREE.BoxGeometry(.26,.07,.26),iron,0,y,0)
    const pendant=lamp.mesh()
    pendant.position.set(x,1.72,.44)
    lights.farm(pendant,0,-.27,.13)
    lanterns.push(pendant)
    stall.add(pendant)
    // Slatted produce crates with carrot tops spilling over the lip.
    const cx=side*1.27
    for(let j=0;j<3;j++)board(cx,.84+j*.088,.4,1,.074,.055,j===1?cedar:oak)
    for(const s of [-1,1])board(cx+s*.48,.92,.11,.05,.27,.57,cedar)
    for(let i=-2;i<=2;i++){
      const px=cx+i*.176
      wood.add(new THREE.CylinderGeometry(.09,.031,.33,8).rotateZ(i*.17),orange,px,1.081,.17)
      for(const s of [-1,1])wood.add(new THREE.SphereGeometry(.06,6,4).scale(.64,2,.69)
        .rotateZ(s*.48),i%2?0x61943e:0x98b836,px+s*.036,1.27,.17)
    }
  }
  for(let i=0;i<18;i++)board((i-8.5)*.23,.34,.37,.223,.76,.14,[cedar,0xaa693e,0x92512b][i%3])
  for(const y of [.12,.61])board(0,y,.46,4.3,.083,.08,oak)
  board(0,.76,0,4.58,.14,1.13,heartwood)
  board(0,.817,0,4.61,.052,1.16,oak)
  board(0,2.69,0,4.83,1.14,.25,heartwood)
  board(0,2.69,.14,4.69,1.04,.08,gold)
  // Striped canvas awning with a scalloped valance.
  for(let i=-7;i<=7;i++){
    const x=i*.327,color=i%2?cream:0xe25224
    board(x,2.16,.43,.328,.066,1.24,color,.21)
    board(x,1.985,1.027,.327,.118,.043,color)
    wood.add(new THREE.CylinderGeometry(.163,.163,.045,16).rotateX(Math.PI/2),color,x,1.941,1.027)
  }
  const {sign,glint}=signboard()
  sign.position.set(0,2.69,.19)
  stall.add(wood.mesh(),sign)
  const still=matchMedia('(prefers-reduced-motion: reduce)')
  return {stall,animate(time){
    glint.value=still.matches?-1:(time%8)*.7-.2
    for(const [i,pendant] of lanterns.entries()){
      pendant.visible=stall.visible
      pendant.rotation.z=still.matches?0:.10*Math.sin(2.4*time+i*.76)
    }
  }}
}

function boundary(group,lights){
  const frame=paintedParts(),rand=random(452)
  const {halfWidth:w,halfDepth:d,gate}=farm
  const posts=new Set()
  function rail(x,z,dx,dz,count){
    for(let i=0;i<=count;i++){
      const a=x+dx*i/count,b=z+dz*i/count
      if(!posts.has(a+','+b)){
        posts.add(a+','+b)
        const h=1.07+rand()*.1
        frame.add(new THREE.BoxGeometry(.19,h+.08,.19),cedar,a,h/2-.04,b)
        frame.add(new THREE.BoxGeometry(.23,.08,.23),heartwood,a,h,b)
        frame.add(new THREE.CylinderGeometry(.036,.154,.15,4).rotateY(Math.PI/4),oak,a,h+.111,b)
        if(i===0 || i===count || i%3===0)lights.farm(group,a,h+.24,b)
      }
      if(!i)continue
      const across=dx/count,along=dz/count
      for(const y of [.36,.81]){
        frame.add(new THREE.BoxGeometry(Math.abs(across)||.09,.15,Math.abs(along)||.09),
          rand()>.45?oak:0xbf7e46,a-across/2,y,b-along/2)
        frame.add(new THREE.SphereGeometry(.031,6,4),iron,a+Math.sign(a)*.096*(along?1:0),y,b+Math.sign(b)*.096*(across?1:0))
      }
      if(i%3===1)frame.rod([a-across,.34,b-along],[a,.83,b],.055,cedar)
    }
  }
  rail(-w,-d,2*w,0,12)
  for(const s of [-1,1])rail(w*s,-d,0,2*d,10)
  rail(gate,d,w-gate,0,5)
  rail(-w,d,w-6.6,0,3)
  group.add(frame.mesh())
  // A single animated mesh for the pennants, pinned along their top edges.
  const flags=paintedParts(),rope=paintedParts()
  for(const [x,z,length] of [[-w,-d,28],[-w,d,7.3],[gate,d,12]]){
    const spans=Math.round(length/7)
    for(let i=0;i<=spans;i++){
      const a=x+length*i/spans
      rope.rod([a,0,z],[a,1.98,z],.052,heartwood)
      rope.add(new THREE.SphereGeometry(.087,8,6),gold,a,1.98,z)
    }
    const point=t=>[x+length*t,1.88-.38*Math.abs(Math.sin(Math.PI*t*spans)),z]
    for(let i=0;i<spans*12;i++){
      const n=spans*12,from=point(i/n),to=point((i+1)/n)
      rope.rod(from,to,.014,cedar)
      const [a,b]=point((i+.5)/n)
      const tri=new THREE.BufferGeometry()
      tri.setAttribute('position',new THREE.Float32BufferAttribute([a-.208,b,z,a,b-.38,z,a+.208,b,z],3))
      tri.computeVertexNormals()
      flags.add(tri,[orange,cream,leaf,gold][i%4])
    }
  }
  const pennants=flags.mesh()
  pennants.material.side=THREE.DoubleSide
  const vertices=pennants.geometry.attributes.position
  group.add(rope.mesh(),pennants)
  return time=>{
    for(let j=1;j<vertices.count;j+=3)
      vertices.setZ(j,vertices.getZ(j-1)+.12*Math.sin(time*3+vertices.getX(j)*1.7))
    vertices.needsUpdate=true
  }
}

function field(group,uniforms){
  const soil=new THREE.PlaneGeometry(farm.halfWidth*2,farm.halfDepth*2,112,88).rotateX(-Math.PI/2)
  const positions=soil.attributes.position,rand=random(217),colors=[]
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i)
    const bed=Math.max(0,Math.cos(x*Math.PI*2/3))*smooth(9.65,8.8,Math.abs(z))
    positions.setY(i,.016+bed*.083+rand()*.016)
    const tint=new THREE.Color(0xbb8651).lerp(new THREE.Color(0x693819),bed*.87).multiplyScalar(.69+rand()*.4)
    colors.push(tint.r,tint.g,tint.b)
    soil.attributes.uv.setXY(i,x*.37,z*.37)
  }
  soil.computeVertexNormals()
  soil.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  const dirt=new THREE.Mesh(soil,new THREE.MeshStandardMaterial({vertexColors:true,map:uniforms.gravel.value,roughness:1}))
  dirt.receiveShadow=true
  group.add(dirt)
  const root=new THREE.LatheGeometry([[0,0],[.064,.08],[.18,.43],[.17,.53],[.12,.59],[0,.608]]
    .map(([r,y])=>new THREE.Vector2(r,y)),12)
  const carrots=new THREE.InstancedMesh(root,new THREE.MeshStandardMaterial({roughness:.76}),plots.length)
  const tops=paintedParts()
  for(let i=0;i<7;i++){
    const angle=i*2.4
    tops.add(new THREE.SphereGeometry(1,6,4).scale(.074,.26,.04).translate(0,.195,0)
      .rotateZ(.3+i*.14).rotateY(angle),[0x549634,0xaac942,0x3c772e][i%3],0,.59,0)
  }
  const crown=tops.mesh()
  const leaves=new THREE.InstancedMesh(crown.geometry,crown.material,plots.length)
  // Keep each variety's tint readable across the unlit centre of the field.
  for(const {material} of [carrots,leaves])material.onBeforeCompile=shader=>{
    shader.uniforms.lamps=uniforms.lamps
    shader.fragmentShader='uniform float lamps;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight += diffuseColor.rgb * lamps * .41;\n#include <opaque_fragment>')
  }
  const rings=new THREE.InstancedMesh(new THREE.TorusGeometry(.39,.025,6,28).rotateX(Math.PI/2),
    new THREE.MeshBasicMaterial(),plots.length)
  const palette=varieties.map(v=>new THREE.Color(v.color))
  const dummy=new THREE.Object3D()
  for(const part of [carrots,leaves,rings]){
    part.boundingSphere=new THREE.Sphere(new THREE.Vector3(),16)
    part.castShadow=part!==rings
    group.add(part)
  }
  return (time,round,now)=>{
    rings.count=0
    for(const [i,p] of plots.entries()){
      const kind=round?crop(round,i):0
      const growth=round?smooth(-280,0,now-round.readyAt[i]):1
      const bob=round ? .12+.077*Math.sin(time*3+i):-.17
      dummy.position.set(p.x-farm.x,.085+bob,p.z-farm.z)
      dummy.rotation.set(0,i*4.1,Math.sin(time*2+i)*.061)
      dummy.scale.setScalar(growth*(1+kind*.105))
      dummy.updateMatrix()
      carrots.setMatrixAt(i,dummy.matrix)
      carrots.setColorAt(i,palette[kind])
      leaves.setMatrixAt(i,dummy.matrix)
      if(round && growth>0){
        dummy.position.y=.143
        dummy.rotation.set(0,0,0)
        dummy.updateMatrix()
        rings.setMatrixAt(rings.count,dummy.matrix)
        rings.setColorAt(rings.count++,palette[kind])
      }
    }
    carrots.instanceMatrix.needsUpdate=leaves.instanceMatrix.needsUpdate=carrots.instanceColor.needsUpdate=true
    if(rings.count)rings.instanceMatrix.needsUpdate=rings.instanceColor.needsUpdate=true
  }
}

export function buildFarm(scene,uniforms,lights){
  const group=new THREE.Group()
  group.position.set(farm.x,farm.y,farm.z)
  scene.add(group)
  const {stall,animate}=farmStand(group,lights)
  const wave=boundary(group,lights)
  const grow=field(group,uniforms)
  grow(0)
  return (camera,time,round,now,player)=>{
    const eye=camera.position
    const near=Math.hypot(eye.x-farm.x,eye.z-farm.z)<85
    // A high chase camera can pass behind the awning as a racer enters.
    stall.visible=true
    if(near && round){
      const reach=Math.max(1,eye.y-player.y)
      for(let h=0;h<3.5;h+=.35){
        const x=player.x+(eye.x-player.x)*h/reach
        const z=player.z+(eye.z-player.z)*h/reach
        if(Math.abs(x-counter.x)<2.85 && Math.abs(z-counter.z)<1.18){
          stall.visible=false
          break
        }
      }
    }
    animate(near?time:0)
    if(!near)return
    wave(time)
    grow(time,round,now)
  }
}
