import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Batch the small painted fittings of each model into a single draw call.
export function paintedParts(){
  const parts=[]
  function add(source,colour,x=0,y=0,z=0){
    const geometry=source.index ? source.toNonIndexed() : source
    const count=geometry.attributes.position.count
    const tint=new THREE.Color(colour)
    const colors=new THREE.BufferAttribute(new Float32Array(count*3),3)
    for(let i=0;i<count;i++)colors.setXYZ(i,tint.r,tint.g,tint.b)
    geometry.setAttribute('color',colors)
    geometry.deleteAttribute('uv')
    parts.push(geometry.translate(x,y,z))
  }
  function rod(start,end,radius,colour){
    const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end)
    const shaft=new THREE.CylinderGeometry(radius,radius,a.distanceTo(b),10)
    shaft.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0,1,0),b.clone().sub(a).normalize()))
    const mid=a.lerp(b,.5)
    add(shaft,colour,mid.x,mid.y,mid.z)
  }
  function mesh(){
    const result=new THREE.Mesh(mergeGeometries(parts),
      new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5}))
    result.castShadow=result.receiveShadow=true
    return result
  }
  return {add,rod,mesh}
}
