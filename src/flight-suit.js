import * as THREE from 'three'
import { smooth } from './world.js'

// The lens reflects a stylized strip of sun, sky and dark pines. Keep it
// opaque and use view direction so there is no extra camera or render pass.
function flightFinish(scan,lens){
  const mat=new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:lens ? .14 : .32,metalness:lens ? .32 : .22
  })
  mat.customProgramCacheKey=()=>lens?'alpine-lens':'alpine-enamel'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.suitLock=scan
    shader.fragmentShader='uniform float suitLock;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',(lens?`
        vec3 gaze=normalize(vViewPosition);
        vec3 glint=reflect(-gaze,normal);
        vec3 skyRay=inverseTransformDirection(glint,viewMatrix);
        float horizon=skyRay.y+.035*sin(19.*skyRay.x)+.013*sin(41.*skyRay.z);
        float edge=1.-max(0.,dot(normal,gaze));
        vec3 tint=mix(vec3(.004,.019,.032),vec3(.024,.38,.50),smoothstep(-.14,.38,horizon));
        tint=mix(tint,vec3(.009,.07,.16),smoothstep(.39,1.,horizon));
        tint+=vec3(.94,.59,.19)*.55*exp(-abs(horizon)*24.);
        float flare=glint.x+.48*glint.y;
        float sweep=1.-smoothstep(.028,.15,abs(flare-mix(-1.65,1.65,suitLock)));
        tint+=vec3(.44,.83,.98)*(sweep*.74+pow(edge,3.)*.84);
        outgoingLight=outgoingLight*.24+tint+vec3(.58,.88,1.)*smoothstep(.95,1.,glint.y);
      `:`
        float diode=step(.8,vColor.b)*step(.76,vColor.g)*(1.-step(.29,vColor.r));
        outgoingLight+=diode*vec3(.085,.92,1.35)*smoothstep(.38,.82,suitLock);
      `)+'\n#include <opaque_fragment>')
  }
  return mat
}

export function fitSuit(template,bones,pack,scale){
  const lock={value:0}
  const enamel=flightFinish(lock,false),glass=flightFinish(lock,true)
  const saddle=new THREE.Group()
  saddle.rotation.y=Math.PI
  saddle.scale.setScalar(scale)
  pack.add(saddle)
  const parts={}
  const joints=[]
  for(const source of template.children){
    const {socket,offset}=source.userData
    const parent=socket==='Saddle'?saddle:bones[socket]
    const mesh=source.clone()
    mesh.position.fromArray(offset)
    mesh.material=mesh.name==='Lenses'?glass:enamel
    mesh.castShadow=mesh.receiveShadow=true
    joints.push({mesh,parent,rest:mesh.position.clone()})
    parts[mesh.name]=mesh
  }
  const {Headband:band,Goggles:rim,Lenses:lenses,Gorget:vest,Manifold:hub}=parts
  const pairs=[1,-1].map(side=>{
    const key=side===1?'L':'R'
    return {side,cuff:parts['Cuff'+key],guard:parts['Guard'+key],fin:parts['Wing'+key]}
  })
  let previous=0
  function pose(t){
    // The motor tilts into cruise. Counter-rotate each foil about its
    // hinge so the leading edge stays level while the rabbit banks.
    const pitch=pack.rotation.x-.19
    if(t===1)for(const {fin} of pairs)fin.rotation.x=pitch
    if(t===previous)return
    if(!previous)for(const {mesh,parent} of joints)parent.add(mesh)
    previous=t
    if(!t){
      for(const {mesh} of joints)mesh.removeFromParent()
      return
    }
    for(const {mesh,rest} of joints)mesh.position.copy(rest)
    // All channels sample the networked latch position. Reversing the
    // control mid-fold retraces the hinge paths without restarting clips.
    const harness=smooth(.02,.46,t)
    vest.position.y+=.21*(1-harness)
    vest.position.z+=.23*(1-harness)
    vest.rotation.x=-.38*(1-harness)
    vest.scale.setScalar(smooth(.01,.29,t)*(1+.045*Math.sin(harness*Math.PI)))
    const strap=smooth(.11,.51,t)
    band.position.z-=.32*(1-strap)
    band.position.y+=.17*(1-strap)
    band.scale.set(strap,strap*strap,strap)
    const hinge=smooth(.37,.78,t)
    const catchBounce=Math.sin(Math.PI*smooth(.78,.91,t))
    const angle=-1.03*(1-hinge)+.047*catchBounce
    lock.value=smooth(.64,.97,t)
    rim.rotation.x=angle
    rim.position.z+=.074*(1-hinge)
    rim.position.y+=.063*(1-hinge)
    const visor=smooth(.25,.46,t)
    rim.scale.set(visor,visor*visor,visor)
    lenses.position.copy(rim.position)
    lenses.rotation.x=angle
    lenses.scale.copy(rim.scale)
    hub.scale.setScalar(smooth(.24,.63,t))
    hub.position.z-=.24*(1-smooth(.24,.68,t))
    for(const {side,cuff,guard,fin} of pairs){
      const skew=side===1?0:.05
      const seal=smooth(.07+skew,.47+skew,t)
      guard.position.x+=side*.30*(1-seal)
      guard.rotation.y=side*.62*(1-seal)
      guard.scale.setScalar(smooth(.06+skew,.34+skew,t))
      const slide=smooth(.18+skew,.59+skew,t)
      cuff.position.x+=side*.29*(1-slide)
      cuff.position.y+=.21*(1-slide)
      cuff.rotation.y=side*1.42*(1-slide)
      cuff.scale.setScalar(smooth(.16+skew,.41+skew,t))
      const swing=smooth(.6+skew,.91+skew*.5,t)
      const settle=Math.sin(Math.PI*smooth(.91+skew*.5,1,t))
      fin.scale.setScalar(smooth(.54+skew,.76+skew,t))
      fin.rotation.set(.31*(1-swing)+pitch*swing,side*(1.28*(1-swing)-.055*settle),
        side*(.32*(1-swing)+.08*settle),'YXZ')
    }
    for(const {mesh} of joints)mesh.visible=mesh.scale.x>.004
  }
  return {pose,dispose(){
    pose(0)
    saddle.removeFromParent()
    enamel.dispose()
    glass.dispose()
  }}
}
