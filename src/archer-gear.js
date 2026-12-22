import {bowRail} from './archer-round.js'
import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {paintedParts} from './painted-parts.js'
import {mix,random,smooth} from './world.js'

const brass=0xe5a344,edge=0xffdb83,walnut=0x83391a,leather=0x492015,teal=0x086463
const iron=0x162834,steel=0x92b5c0,ivory=0xffefc6,vermilion=0xd33e19
const block=(x,y,z,r=.008)=>new RoundedBoxGeometry(x,y,z,2,r)
const disc=(r,h)=>new THREE.CylinderGeometry(r,r,h,28)

export function makeBolt(){
  // Local origin at the point, so both the line and impact follow the actual tip.
  const bolt=paintedParts()
  bolt.rod([0,0,.085],[0,0,bowRail.length],.012,ivory)
  bolt.rod([0,0,.08],[0,0,.19],.018,iron)
  for(const z of [.14,.18,.82,.99])bolt.rod([0,0,z],[0,0,z+.018],.017,brass)
  const point=new THREE.Shape()
  point.moveTo(0,0)
  point.lineTo(.06,.208)
  point.lineTo(0,.16)
  point.lineTo(-.06,.208)
  point.closePath()
  const blade=new THREE.ExtrudeGeometry(point,{depth:.013,bevelSize:.004,bevelThickness:.004,bevelSegments:1})
  bolt.add(blade.rotateX(Math.PI/2),steel,0,.009,0)
  bolt.rod([0,.014,.01],[0,.014,.174],.007,ivory)
  const feather=new THREE.Shape()
  feather.moveTo(0,.82)
  feather.lineTo(.047,.93)
  feather.lineTo(.047,.992)
  feather.lineTo(0,.966)
  feather.closePath()
  for(const angle of [0,Math.PI/2,Math.PI]){
    const vane=new THREE.ExtrudeGeometry(feather,{depth:.005,bevelEnabled:false})
    bolt.add(vane.rotateX(Math.PI/2).rotateZ(angle),vermilion)
  }
  return bolt.mesh()
}

// Each limb bends along a fixed length of wood. Its nock follows the end
// of the curve and the two halves of the bowstring keep their rest length.
function bowLimb(side,wood){
  const segments=48
  const geometry=new THREE.BufferGeometry()
  const profile=[[1,.62],[.82,1],[-.82,1],[-1,.62],[-1,-.62],[-.82,-1],[.82,-1],[1,-.62]]
  const positions=new THREE.BufferAttribute(new Float32Array((segments+1)*8*3),3)
  const uv=[],indices=[]
  for(let i=0;i<=segments;i++){
    for(let j=0;j<8;j++){
      uv.push(i/segments,j/8)
      if(i===segments)continue
      const a=i*8+j,b=i*8+(j+1)%8
      indices.push(a,b,b+8,a,b+8,a+8)
    }
  }
  if(side>0)indices.reverse()
  geometry.setIndex(indices)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  const material=new THREE.MeshStandardMaterial({color:0xffffff,map:wood,roughness:.45,side:THREE.DoubleSide})
  const mesh=new THREE.Mesh(geometry,material)
  mesh.position.x=side*.108
  const tip=new THREE.Vector3()
  const cap=paintedParts()
  cap.add(block(.046,.052,.065,.012),leather)
  cap.add(block(.049,.056,.013,.004),brass,0,0,-.012)
  cap.add(disc(.011,.008),brass,0,.028,.009)
  const horn=cap.mesh()
  mesh.add(horn)
  let last
  function flex(draw){
    if(last===draw)return
    last=draw
    let x=0,z=0,angle=0
    for(let i=0;i<=segments;i++){
      const t=i/segments
      angle=-.48+(1.45+.97*draw)*t-.82*smooth(.71,1,t)
      if(i){
        x+=.526/segments*Math.cos(angle)
        z+=.526/segments*Math.sin(angle)
      }
      const width=mix(.054,.019,t),height=mix(.036,.019,t)
      for(let j=0;j<8;j++){
        const [across,up]=profile[j]
        positions.setXYZ(i*8+j,side*(x-width*across*Math.sin(angle)),.042+height*up,z+width*across*Math.cos(angle))
      }
    }
    horn.position.set(side*x,.042,z)
    horn.rotation.y=side*(Math.PI/2-angle)
    tip.set(side*x+mesh.position.x,.065,z)
    positions.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
  }
  flex(0)
  return {mesh,tip,flex}
}

function woodTexture(){
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=256
  const ctx=canvas.getContext('2d')
  const grain=ctx.createImageData(canvas.width,canvas.height)
  const rand=random(611)
  for(let y=0;y<256;y++)for(let x=0;x<1024;x++){
    const knot=Math.exp(-(((x-435)/91)**2+((y-51)/16)**2))
    const ring=y+.013*x+3*Math.sin(x*.013+y*.04)+1.8*Math.sin(x*.024)+9*knot
    const light=1+.11*Math.sin(ring*.7)+.07*Math.sin(ring*2.9)+.04*Math.cos(ring*4)+.11*(rand()-.5)-.32*knot
    const i=(y*1024+x)*4
    grain.data.set([174*light,91*light,40*light,255],i)
  }
  ctx.putImageData(grain,0,0)
  for(const [start,end] of [[0,124],[796,875],[956,1024]]){
    ctx.fillStyle='#41221a'
    ctx.fillRect(start,0,end-start,256)
    for(let x=start;x<end;x+=12){
      ctx.fillStyle='#743e26'
      ctx.fillRect(x,0,7,256)
    }
    for(const x of [start,end-9]){
      ctx.fillStyle='#cb914b'
      ctx.fillRect(x,0,9,256)
      ctx.fillStyle='#ffe2a1'
      ctx.fillRect(x+2,0,2,256)
    }
  }
  const texture=new THREE.CanvasTexture(canvas)
  texture.colorSpace=THREE.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

export function createCrossbow(){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,.01,8)
  const key=new THREE.DirectionalLight(0xffedd0,3.2)
  key.position.set(-3,5,-1)
  scene.add(key,new THREE.HemisphereLight(0xfffffa,0x79b8c2,1.65))
  const stock=paintedParts(),bow=new THREE.Group()
  scene.add(bow)
  const wood=woodTexture()
  const stockGeometry=block(.195,.147,1.18,.032)
  const {position,uv}=stockGeometry.attributes
  for(let i=0;i<position.count;i++){
    const z=position.getZ(i)
    const x=position.getX(i)*(1-.17*Math.exp(-((z-.13)**2)/.025))
    position.setX(i,x)
    uv.setXY(i,.13+.64*(z+.59)/1.18,.5+x*3+position.getY(i))
  }
  stockGeometry.computeVertexNormals()
  const timber=new THREE.Mesh(stockGeometry,new THREE.MeshStandardMaterial({map:wood,roughness:.43}))
  timber.position.set(0,-.042,.375)
  bow.add(timber)
  stock.add(block(.069,.032,.97),iron,0,.016,.315)
  stock.add(block(.30,.118,.145,.026),walnut,0,-.008,0)
  stock.add(block(.181,.088,.055),brass,0,-.008,-.172)
  stock.add(block(.201,.15,.09,.02),leather,0,-.042,.64)
  for(const side of [-1,1]){
    stock.rod([side*.029,.04,-.195],[side*.029,.04,.792],.006,brass)
    stock.rod([side*.082,.018,-.16],[side*.082,.018,.79],.003,brass)
    stock.add(block(.04,.137,.154),brass,side*.128,-.006,0)
    stock.add(disc(.024,.016),iron,side*.088,.056,0)
    stock.add(disc(.013,.026),edge,side*.088,.056,0)
    stock.rod([side*.052,.025,-.165],[side*.079,.035,-.31],.013,iron)
    for(const z of [.13,.47]){
      stock.add(disc(.009,.005),brass,side*.06,.033,z)
      stock.add(block(.012,.002,.002,.0005),iron,side*.06,.036,z)
    }
  }
  stock.rod([-.079,.035,-.31],[.079,.035,-.31],.013,brass)
  // Side-mounted brass reel with alternating windings and a small crank.
  stock.rod([.07,-.04,.27],[.211,.025,.27],.025,iron)
  for(const [r,y,c] of [[.104,-.016,leather],[.105,.021,brass],[.089,.043,iron],[.071,.05,walnut],[.027,.063,edge]]){
    stock.add(disc(r,.029),c,.207,y,.27)
  }
  for(let i=0;i<4;i++)stock.add(new THREE.TorusGeometry(.045+.008*i,.0036,6,40).rotateX(Math.PI/2),ivory,.207,.067,.27)
  stock.rod([.207,.09,.27],[.272,.09,.296],.011,brass)
  stock.add(disc(.017,.047),walnut,.272,.112,.296)
  bow.add(stock.mesh())
  const bolt=makeBolt(),limbs=[bowLimb(-1,wood),bowLimb(1,wood)]
  bow.add(bolt,...limbs.map(l=>l.mesh))
  const cord=new THREE.Mesh(new THREE.CylinderGeometry(.005,.005,1,8),new THREE.MeshBasicMaterial({color:0x231819}))
  const cords=[cord,cord.clone()]
  bow.add(...cords)
  const up=new THREE.Vector3(0,1,0),span=new THREE.Vector3(),nock=new THREE.Vector3()
  const rest=limbs[0].tip
  const halfStringSquared=rest.x**2+(bowRail.rest-rest.z)**2
  function update(aspect,aim,power,recoil,raise=0,firing=false){
    camera.aspect=aspect
    camera.updateProjectionMatrix()
    const scale=Math.min(1,aspect*.9)
    bow.scale.setScalar(scale)
    bow.position.set(0,-.47+.016*power-recoil*.35-raise*.34,-1.55-.025*power)
    bow.rotation.set(aim.y*.11+recoil*.22,-aim.x*.34,-aim.x*.065,'YXZ')
    for(const limb of limbs)limb.flex(power)
    const end=limbs[0].tip
    nock.set(0,bowRail.height,end.z+Math.sqrt(Math.max(0,halfStringSquared-end.x**2)))
    bolt.position.copy(nock)
    bolt.position.z-=bowRail.length
    bolt.visible=!firing
    for(const [i,{tip}] of limbs.entries()){
      const string=cords[i]
      string.position.lerpVectors(tip,nock,.5)
      string.scale.y=tip.distanceTo(nock)
      string.quaternion.setFromUnitVectors(up,span.subVectors(tip,nock).normalize())
    }
  }
  function render(renderer){
    renderer.autoClear=false
    renderer.clearDepth()
    renderer.render(scene,camera)
    renderer.autoClear=true
  }
  return {update,render,bolt,compile:renderer=>renderer.compileAsync(scene,camera)}
}

export function makeFishBox(){
  const chest=new THREE.Group(),body=paintedParts(),lid=paintedParts()
  body.add(block(2.14,.98,.12),iron,0,0,-.34)
  for(const side of [-1,1]){
    body.add(block(.12,1.1,.75),teal,side*1.07,0,0)
    for(let i=0;i<3;i++)body.add(block(2.2,.12,.24),i===1?walnut:leather,0,side*.51,i*.245-.25)
    body.add(block(2.28,.115,.065),brass,0,side*.51,.38)
    body.add(block(.13,1.1,.067),edge,side*1.07,0,.38)
    for(const y of [-.5,.5])body.add(disc(.032,.015).rotateX(Math.PI/2),iron,side*1.07,y,.418)
  }
  body.add(block(.25,.14,.18),brass,0,-.56,.27)
  lid.add(block(2.25,1.13,.115),teal,0,-.565,.012)
  for(const side of [-1,1])lid.add(block(.105,1.16,.125),brass,side*.82,-.565,.012)
  lid.add(block(.38,.38,.14).rotateZ(Math.PI/4),brass,0,-.565,.012)
  lid.add(block(.25,.25,.15).rotateZ(Math.PI/4),teal,0,-.565,.012)
  const cover=lid.mesh()
  cover.position.set(0,.56,.435)
  chest.add(body.mesh(),cover)
  // Fold the lid back far enough for the catch to pass over its outer edge.
  chest.open=amount=>{cover.rotation.x=mix(0,-3.07,amount)}
  return chest
}
