import * as THREE from 'three'
import {smooth} from './world.js'

// The export joins the Blender parts by material. Separate the two motor
// assemblies once in model space, sharing the original vertices and finishes.
// During sustained flight the intact GLB handles the entire draw as before.
export function prepareMount(model){
  const parts=new THREE.Group()
  const pivots=[0,-1,1].map(side=>{
    const group=new THREE.Group()
    group.position.set(side*.224,.32,.125)
    parts.add(group)
    return group
  })
  model.updateMatrixWorld(true)
  model.traverse(mesh=>{
    if(!mesh.isMesh)return
    mesh.castShadow=mesh.receiveShadow=true
    const {geometry,material,matrixWorld}=mesh
    const index=geometry.index,point=new THREE.Vector3()
    const x=new Float32Array(geometry.attributes.position.count)
    for(let i=0;i<x.length;i++)
      x[i]=point.fromBufferAttribute(geometry.attributes.position,i).applyMatrix4(matrixWorld).x
    const groups=[[],[],[]]
    // The side clamps begin at 14 cm. Both leather straps stay on the saddle.
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
      const mid=(x[a]+x[b]+x[c])/3
      const motor=material.name!=='Saddle leather'&&Math.abs(mid)>.1395
      groups[motor?(mid<0?1:2):0].push(a,b,c)
    }
    groups.forEach((indices,i)=>{
      if(!indices.length)return
      const geo=new THREE.BufferGeometry()
      geo.attributes={...geometry.attributes}
      geo.setIndex(indices)
      const part=new THREE.Mesh(geo,material)
      part.applyMatrix4(matrixWorld)
      part.position.sub(pivots[i].position)
      part.castShadow=part.receiveShadow=true
      pivots[i].add(part)
    })
  })
  return parts
}

export function mountJetpack(pack,model,parts,flames){
  const full=model.clone(true)
  const rig=parts.clone(true)
  const [saddle,left,right]=rig.children
  const motors=[left,right]
  const pivot=new THREE.Group()
  pivot.position.set(0,-.32,-.125)
  pivot.add(full,rig,flames.group)
  pack.add(pivot)
  pack.visible=false

  return function mount(t){
    pack.visible=t>0
    if(!pack.visible)return
    full.visible=t===1
    rig.visible=!full.visible
    if(full.visible)return
    const buckle=smooth(0,.65,t)
    saddle.scale.setScalar(smooth(0,.38,t))
    saddle.rotation.x=-.62*(1-buckle)
    saddle.position.set(0,.32+.23*(1-buckle),.125+.38*(1-buckle))
    // Swing in from opposite sides, then compress the catches and settle.
    for(let i=0;i<2;i++){
      const side=i===0?-1:1,motor=motors[i]
      const unfold=smooth(.06+i*.06,.51+i*.05,t)
      const lock=smooth(.35+i*.06,.84+i*.05,t)
      const recoil=Math.sin(Math.PI*smooth(.84,1,t))
      const spread=.28*(1-lock)-.012*recoil
      motor.position.set(side*(.224+spread),.32+.25*(1-lock)+.105*Math.sin(unfold*Math.PI),
        .125+.35*(1-lock))
      motor.rotation.set(-.72*(1-lock),side*.3*(1-lock),side*(-.85*(1-lock)+.06*recoil))
      motor.scale.setScalar(unfold)
      motor.visible=unfold>0
    }
  }
}
