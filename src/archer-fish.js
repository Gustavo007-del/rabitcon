import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset} from './world.js'
import {creatures, creaturePose, squidCycle} from './archer-round.js'

export async function loadCreatures(){
  const loader = new GLTFLoader()
  const keys = new Set(creatures.map(([type]) => type.key))
  return Object.fromEntries(await Promise.all([...keys].map(async key => {
    const {scene} = await loader.loadAsync(asset('/models/archer-'+key+'.glb'))
    return [key,scene]
  })))
}

function animateMesh(root, type, phase){
  root.traverse(part => {
    if(!part.isMesh)return
    const name = part.parent.name + part.name
    let movement
    if(name.includes('_legs'))movement = `
      float stride=sin(archerPhase*2.+position.x*12.+sign(position.y)*1.4);
      transformed.x+=.13*stride*smoothstep(.47,1.,abs(position.y));
      transformed.z+=.14*max(0.,stride)*smoothstep(.52,1.2,abs(position.y));`
    if(type.key === 'squid')movement = `
      float stroke = smoothstep(.0,.24,archerPhase)*(1.-smoothstep(.26,.92,archerPhase));
      float pump = 6.2831853*archerPhase;
      float mantle = smoothstep(.04,.62,-position.x);
      float fin = smoothstep(.31,.78,abs(position.y))*mantle;
      float arms = smoothstep(.42,2.22,position.x);
      float flutter = sin(2.*pump+position.x*6.);
      transformed.y *= 1.-.17*stroke*mantle;
      transformed.z -= (position.z-.74)*.16*stroke*mantle;
      transformed.z += fin*(.15*flutter-.09*stroke);
      transformed.y *= 1.+fin*(.09*flutter-.24*stroke);
      transformed.y *= 1.+arms*(.28-.66*stroke);
      transformed.y += arms*.15*sin(pump-position.x*2.4+position.y*3.);
      transformed.z += arms*.12*cos(pump-position.x*3.2+position.y*2.);
      transformed.x += arms*(.14*stroke-.07);`
    if(name.includes('_swim'))movement = type.key === 'ray' ? `
      transformed.z+=.33*sin(archerPhase-abs(position.y)*2.1)*smoothstep(.35,1.7,abs(position.y));
      transformed.y+=.12*sin(archerPhase+position.x)*smoothstep(.5,2.5,-position.x);` : `
      transformed.y+=.39*sin(archerPhase+position.x*2.4)*smoothstep(.24,2.1,-position.x);`
    if(!movement)return
    part.material = part.material.clone()
    part.material.customProgramCacheKey = () => movement
    part.material.onBeforeCompile = shader => {
      shader.uniforms.archerPhase = phase
      shader.vertexShader = 'uniform float archerPhase;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n'+movement)
    }
  })
}

export function* createSchool(scene, models){
  const fish = []
  const shadowMaterial = new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
    void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
    void main(){gl_FragColor=vec4(.012,.12,.15,.38*(1.-smoothstep(.15,1.,dot(p,p))));}`
  })
  const shadowPlane = new THREE.PlaneGeometry(2.5,1.15)
  for(const [index,[type]] of creatures.entries()){
    const model = models[type.key].clone()
    const mesh = new THREE.Group()
    model.position.z = -type.centerZ
    mesh.add(model)
    const shelter = model.getObjectByName('lobster_shelter')
    if(shelter){shelter.removeFromParent();scene.add(shelter)}
    const shadow = new THREE.Mesh(shadowPlane,shadowMaterial)
    const phase = {value:0}
    animateMesh(mesh,type,phase)
    scene.add(mesh,shadow)
    fish.push({type,index,mesh,shadow,shelter,phase,position:mesh.position})
    yield
  }
  function swim(ms, aspect, unavailable, caught){
    for(const creature of fish){
      const {type,index,mesh,shelter,shadow,phase} = creature
      phase.value = type.key === 'squid' ? squidCycle(ms) : ms * (type.key === 'shark' ? .010 : .005) + index
      if(creature === caught)continue
      creaturePose(index,ms,aspect,creature)
      mesh.visible = creature.visible && !(unavailable[index] > ms)
      mesh.scale.setScalar(creature.scale)
      mesh.rotation.set(0,0,creature.angle,'ZXY')
      if(shelter){
        shelter.position.set(creature.shelterX,creature.shelterY,-2.91)
        shelter.scale.setScalar(creature.scale)
        shelter.rotation.z = creature.angle
      }
      shadow.visible = mesh.visible
      shadow.position.set(mesh.position.x+.22,mesh.position.y-.22,-2.9)
      shadow.rotation.z = creature.angle
      shadow.scale.setScalar(creature.scale)
    }
  }
  return {fish,swim}
}
