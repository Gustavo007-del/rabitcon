import * as THREE from 'three'
import {cabins,gameTable,height} from './world.js'
import {dock} from './dock.js'
import {stations,platformPoint,cableLights} from './zipline-path.js'

const honey=[1,.59,.22],ice=[.38,.85,1],mint=[.27,1,.68],red=[1,.12,.06]

// Each fixture has a visible lens and optionally a pool of light. Draw all
// pools into one top-down texture so light cost per fragment stays constant
// even when the whole room gathers in front of the cabins.
function sprites(count,uniforms,ground){
  const geometry=new THREE.BufferGeometry()
  const positions=new THREE.Float32BufferAttribute(count*3,3)
  const bulbs=new THREE.Float32BufferAttribute(count*4,4)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('bulb',bulbs)
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,blending:THREE.AdditiveBlending,
    depthWrite:false,depthTest:!ground,
    vertexShader:`
      attribute vec4 bulb;
      varying vec3 tint;
      void main(){
        tint=bulb.rgb;
        ${ground?`
        gl_Position=vec4(position.xz/320.,0.,1.);
        gl_PointSize=bulb.a*3.2;
        `:`
        vec4 view=viewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(bulb.a*1450./max(.1,-view.z),9.,190.);
        `}
      }`,
    fragmentShader:`
      uniform float lamps;
      varying vec3 tint;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float falloff=1.-smoothstep(.02,1.,r);
        ${ground?`
        gl_FragColor=vec4(tint,falloff*falloff);
        `:`
        vec3 core=mix(tint,vec3(1.),.48)*(1.-smoothstep(.065,.15,r));
        gl_FragColor=vec4((core+tint*.52*pow(falloff,5.))*lamps,1.);
        `}
      }`
  })
  const points=new THREE.Points(geometry,material)
  points.frustumCulled=false
  let index=0
  return {
    points,
    add(pos,color,size){
      positions.setXYZ(index,pos.x,pos.y,pos.z)
      bulbs.setXYZW(index++,...color,size)
    },
    flush(){
      geometry.setDrawRange(0,index)
      positions.needsUpdate=bulbs.needsUpdate=true
      index=0
    }
  }
}

export function lanterns(scene,renderer,uniforms){
  const fixtures=[]
  const {lamps,lightMapNight}=uniforms
  const target=new THREE.WebGLRenderTarget(1024,1024,{depthBuffer:false})
  lightMapNight.value=target.texture
  const torch=new THREE.PointLight(0xffdfad,0,3.65,1.5)
  scene.add(torch)
  function add(parent,x,y,z,color,size=1,radius=0){
    fixtures.push({parent,offset:new THREE.Vector3(x,y,z),color,size,radius})
  }
  // Match the width of the hayloft openings and the recess behind the
  // slatted vents on both sides of the original cabin model.
  const glass=new THREE.MeshBasicMaterial({color:0xffb445,transparent:true,depthWrite:false})
  const windows=new THREE.InstancedMesh(new THREE.BoxGeometry(),glass,cabins.length*4)
  const pane=new THREE.Object3D()
  let index=0
  for(const [x,z,yaw,s,,y] of cabins){
    const frame=new THREE.Object3D()
    frame.position.set(x,y-.025,z)
    frame.rotation.y=yaw
    frame.scale.setScalar(s)
    frame.updateMatrixWorld()
    function windowAt(px,py,pz,w,h,d){
      pane.position.set(px,py,pz)
      pane.scale.set(w,h,d)
      pane.updateMatrix()
      windows.setMatrixAt(index++,pane.matrix.premultiply(frame.matrixWorld))
    }
    for(const side of [-1,1]){
      windowAt(0,3.21,side*3,1.15,.59,.01)
      windowAt(side*2.486,1.64,.57,.004,.78,1.09)
      add(frame,0,3.21,side*3.11,honey,1.15)
      add(frame,side*2.61,1.64,.57,honey,1.18,4*s)
      add(frame,side*1.61,1.87,3.19,honey,.89,4.6*s)
    }
    add(frame,0,2.17,0,honey,0,4*s)
  }
  scene.add(windows)
  for(const side of [-1,1]){
    for(const i of [0,2,5]){
      add(null,dock.x+side*1.145,i===5?.985:1.47,dock.z-.15-i*1.94,ice,.82,3.7)
    }
    for(const station of stations){
      for(const back of [-2,2]){
        const p=platformPoint(station,side*2.02,back)
        add(null,p.x,station.y+1.2,p.z,back<0?ice:honey,.9,4.6)
      }
    }
    add(null,gameTable.x+side*1.78,height(gameTable.x,gameTable.z)+1.72,gameTable.z-.21,mint,.85,4.5)
  }
  for(const {x,y,z,amber} of cableLights)add(null,x,y,z,amber?honey:ice,.59)
  const pos=new THREE.Vector3(),camera=new THREE.OrthographicCamera()
  const mapScene=new THREE.Scene()
  function finish(){
    const halos=sprites(fixtures.length,{lamps},false)
    const pools=sprites(fixtures.length+64,{lamps},true)
    mapScene.add(pools.points)
    scene.add(halos.points)
    // Timber, painted fittings, iron and rocks use Three's linear lighting.
    // Apply the same spill that the grass and water see to their diffuse term.
    const materials=new Set()
    scene.traverse(obj=>{
      const m=obj.material
      if(m?.isMeshStandardMaterial && m.onBeforeCompile===THREE.Material.prototype.onBeforeCompile)materials.add(m)
    })
    for(const mat of materials)mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{lamps,lightMapNight})
      shader.fragmentShader='uniform sampler2D lightMapNight; uniform float lamps;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',`
          if(lamps>0.){
            vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
            vec3 spill=texture2D(lightMapNight,p.xz/640.+.5).rgb;
            outgoingLight+=diffuseColor.rgb*spill*spill*lamps*.86;
          }
          #include <opaque_fragment>
        `)
    }
    return (rabbit,visitors)=>{
      const dark=lamps.value
      windows.visible=halos.points.visible=dark>0
      torch.intensity=rabbit.visible?dark*2.65:0
      if(!dark)return
      torch.position.copy(rabbit.position)
      torch.position.y+=1.45
      glass.opacity=dark
      for(const {parent,offset,color,size,radius} of fixtures){
        pos.copy(offset)
        if(parent)parent.localToWorld(pos)
        if(size && parent?.visible!==false)halos.add(pos,color,size)
        if(radius)pools.add(pos,color,radius)
      }
      if(visitors)for(const {avatar} of visitors){
        const p=avatar.root.position
        if(avatar.root.visible && p.y-Math.max(0,height(p.x,p.z))<3)pools.add(p,honey,3.65)
      }
      halos.flush()
      pools.flush()
      renderer.setRenderTarget(target)
      renderer.render(mapScene,camera)
      renderer.setRenderTarget(null)
    }
  }
  return {finish,
    farm(parent,x,y,z){add(parent,x,y,z,honey,.92,5.5)},
    shop(store){
      for(const s of [-1,1])add(store,s*2.48,1.75,2.18,honey,1.2,5.4)
    },
    boat(hull){
      add(hull,-.67,.65,-1.32,red,.82,2.65)
      add(hull,.67,.65,-1.32,mint,.82,2.65)
      add(hull,0,.68,2.01,honey,.95,3.1)
      add(hull,0,1.03,-1.36,ice,.66,2.4)
    },
    skiff(mesh){add(mesh,1.2,.51,0,honey,.73,2.6)},
    carriage(head){add(head,0,.23,0,honey,.89)}
  }
}
