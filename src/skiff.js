import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {skiff} from './world.js'
import {paintedParts} from './painted-parts.js'

export function buildSkiff(scene,uniforms,lights){
  const boat=paintedParts()
  // Stretch the hull rings along the keel, pinch the ends and lift the bow.
  function hull(profile,colour){
    const surface=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48)
    const points=surface.attributes.position
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i)
      points.setXYZ(i,1.32*x,y+.16*x**4,.51*z*(1-.42*x*x))
    }
    surface.computeVertexNormals()
    boat.add(surface,colour)
  }
  hull([[0,-.14],[.64,-.14],[.88,.025],[.96,.2]],0x006462)
  hull([[.96,.2],[.98,.24]],0xffdfa0)
  hull([[.98,.24],[1,.31]],0xe25828)
  hull([[1,.31],[1.01,.35],[.92,.35],[.92,.31]],0xbc6328)
  hull([[.92,.31],[.76,.075],[0,.075]],0xf1bb74)
  for(const i of [-2,-1,0,1,2]){
    boat.add(new THREE.BoxGeometry(1.76-.18*Math.abs(i),.025,.118),0xad5a29,0,.09,i*.128)
  }
  // One thwart, a padded seat and a paddle resting along the far gunwale.
  boat.add(new RoundedBoxGeometry(.41,.065,.94,1,.018),0x8e431b,0,.295,0)
  boat.add(new RoundedBoxGeometry(.38,.075,.52,2,.036),0x194447,0,.36,0)
  boat.rod([-.9,.39,-.24],[.84,.39,-.24],.025,0xffc479)
  boat.add(new RoundedBoxGeometry(.47,.046,.17,2,.022),0xe77c2b,.81,.39,-.24)
  boat.rod([-.91,.39,-.31],[-.91,.39,-.17],.03,0x78451e)
  const mesh=boat.mesh()
  mesh.position.set(skiff.x,0,skiff.z)
  lights.skiff(mesh)
  scene.add(mesh)
  const wake=new THREE.Vector4()
  uniforms.skiffWake={value:wake}
  return (time,pose)=>{
    if(pose){
      mesh.position.copy(pose)
      mesh.rotation.set(pose.roll,pose.yaw,pose.pitch,'YXZ')
      wake.set(pose.x,pose.z,pose.yaw-Math.PI/2,pose.speed)
    }else{
      mesh.position.set(skiff.x,.019*Math.sin(1.2*time)+.009*Math.sin(1.54*time),skiff.z)
      mesh.rotation.set(.023*Math.sin(1.54*time),.09+.025*Math.sin(.54*time),.025*Math.cos(1.2*time),'YXZ')
      wake.w=0
    }
  }
}
