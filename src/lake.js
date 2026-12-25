import * as THREE from 'three'
import { meshShader, u, optics, groundInfo } from './nature.js'

const displacement=`.024*sin(wp.x*1.2+wp.z*2.+clock*1.2)+.017*sin(wp.x*2.9-wp.z*1.65+clock*1.54)`
const width=308,length=178,cols=240,rows=152
let wakePatch

// Snap a tiny patch to the same triangles and wave phase as the lake. This
// keeps the wake on the surface without looping over players in the lake shader.
export function createSwimWake(){
  wakePatch??=new THREE.PlaneGeometry(width*6/cols,length*6/rows,6,6).rotateX(-Math.PI/2)
  const uniforms={clock:u(0),amount:u(0),pace:u(0),entry:u(0)}
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      uniform float clock;
      varying vec2 local;
      void main(){
        vec2 centre=modelMatrix[3].xz;
        vec2 cell=vec2(${width/cols},${length/rows}), origin=vec2(27.,-150.);
        vec3 wp=position;
        wp.xz+=origin+floor((centre-origin)/cell+.5)*cell;
        wp.y=${displacement}+.002;
        vec2 delta=wp.xz-centre;
        local=vec2(dot(delta,modelMatrix[0].xz),dot(delta,modelMatrix[2].xz));
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`
      varying vec2 local;
      uniform float clock,amount,pace,entry;
      void main(){
        vec2 p=local;
        float dist=length(p);
        float t=clock;
        float noise=sin(p.x*43.+t*4.)*sin(p.y*31.-t*5.)+.5*sin(p.x*71.+p.y*60.+t*5.);
        float r=dist+.011*noise;
        float rim=exp(-abs(length(p*vec2(1.22,.79))-.253+.01*noise)*30.);
        float ripple=pow(max(0.,sin(r*24.-t*5.)),6.)*(1.-smoothstep(.24,1.25,r));
        float splash=exp(-abs(r-.22-entry*1.64)*23.)*(1.-smoothstep(.05,.92,entry));
        float tail=p.y+.09;
        float v=abs(p.x)-.18-tail*.32-.028*sin(tail*11.-t*8.)-.028*noise;
        float wake=(exp(-abs(v)*23.)+.34*exp(-abs(v-.12)*30.))*smoothstep(-.06,.27,tail)
                  *(1.-smoothstep(.3,2.25,tail))*(.76+.24*noise);
        float alpha=.49*rim+.25*ripple+.7*splash+.81*wake*pace;
        gl_FragColor=vec4(.85,.96,.93,min(.86,alpha)*amount);
      }`
  })
  const mesh=new THREE.Mesh(wakePatch,material)
  mesh.name='Swimmer ripples'
  let entered=0
  mesh.visible=false
  function update(time,amount,speed){
    if(amount>.01&&!mesh.visible)entered=time
    mesh.visible=amount>.01
    uniforms.clock.value=time
    uniforms.amount.value=amount
    uniforms.pace.value=Math.min(1,speed*.52)
    uniforms.entry.value=Math.min(1,time-entered)
  }
  return {mesh,update}
}

export function lake(scene,uniforms,meadow,renderer) {
  const reflection=new THREE.WebGLRenderTarget(768,448,{depthBuffer:true})
  const mirror=new THREE.PerspectiveCamera()
  const proj=new THREE.Matrix4()
  const plane=new THREE.PlaneGeometry(width,length,cols,rows)
  plane.rotateX(-Math.PI/2)
  plane.translate(27,0,-150)
  const water=meshShader(plane,{...uniforms,reflected:u(reflection.texture),mirrorMatrix:u(proj)},`
    uniform mat4 mirrorMatrix;
    uniform float clock;
    varying vec4 projected;
    varying vec3 wp;
    void main(){
      wp=position;
      wp.y+=${displacement};
      projected=mirrorMatrix*vec4(wp,1.);
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }`,optics+groundInfo+`
    varying vec4 projected;
    varying vec3 wp;
    uniform sampler2D reflected;
    uniform vec4 launch,skiffWake;
    float boatWake(vec4 boat,float scale,inout vec2 surface){
      // Hull contact, divergent bow waves and aerated prop wash. Disturb
      // the reflection as well as the colour, only close to the moving boat.
      vec2 delta=(wp.xz-boat.xy)/scale;
      float foam=0.;
      if(dot(delta,delta)<225.){
        vec2 axis=vec2(sin(boat.z),cos(boat.z));
        float speed=clamp(abs(boat.w)/6.,0.,1.);
        float aft=dot(delta,axis)*sign(boat.w);
        float across=dot(delta,vec2(axis.y,-axis.x));
        float span=max(aft+1.8,0.);
        float d=abs(across)-(.37+.36*span);
        float power=speed*smoothstep(.0,1.2,span)*(1.-smoothstep(2.,5.+9.*speed,span));
        float crest=d+.055*surface.y;
        float wave=sin(crest*14.-clock*2.)*exp(-1.7*abs(crest));
        surface+=vec2(.41*sign(across),.31)*wave*power;
        float wash=smoothstep(1.65,2.8,aft)*(1.-smoothstep(.06,.52+.15*span,abs(across)));
        foam=power*(exp(-6.*abs(crest))*.73+wash*.76)*clamp(.66+1.16*surface.y+.57*surface.x,0.,1.);
      }
      return foam;
    }
    vec2 ripples(vec2 uv){return texture2D(seeds,uv/256.).gb-.5;}
    void main(){
      float depth=max(0.,wp.y-decode(readField(wp.xz)));
      vec3 V=normalize(cameraPosition-wp);
      float dist=distance(cameraPosition,wp);
      vec2 p=wp.xz;
      float t=clock;
      vec2 surface=ripples(p*vec2(2.2,5.6)-t*vec2(.93,-1.14))*.68+
                   ripples(p*vec2(6.4,12.9)+t*vec2(1.19,2.31))*.57+
                   ripples(p*vec2(.59,1.2)+t*vec2(-.43,.27))*.29+
                   ripples(p*vec2(13.,26.)-t*vec2(-3.1,2.34))*.34;
      float foam=boatWake(launch,1.,surface);
      if(skiffWake.w>0.)foam=max(foam,boatWake(skiffWake,.56,surface));
      vec3 N=normalize(vec3(surface.x*.24,1.,surface.y*.32));
      vec2 uv=projected.xy/projected.w*.5+.5;
      vec2 distortion=surface*vec2(.018,.078)*(.84+max(.0,1.-dist*.08));
      vec3 env=texture2D(reflected,clamp(uv+distortion,.002,.998)).rgb;
      float wave=dot(normalize(V+sun),N);
      float fresnel=pow(1.-max(.0,dot(V,N)),4.);
      float light=.84+.23*surface.y+.21*surface.x;
      vec3 base=mix(vec3(.33,.553,.474),vec3(.068,.291,.383),smoothstep(.0,4.8,depth+surface.x));
      vec3 spill=lamplight(wp);
      vec3 col=base*light;
      float reflectivity=.29+.48*fresnel;
      col=lit(col,wp)*(1.-reflectivity)+env*reflectivity;
      vec3 skylight=mix(vec3(.66,.80,1.),vec3(1.,.52,.32),dusk);
      col+=skylight*.33*(1.-V.y)*(.9+surface.y*.48)*(.11+.89*day);
      float shine=pow(max(0.,dot(reflect(-V,N),sun)),28.);
      col+=vec3(1.,.69,.286)*day*(shine*.77+pow(max(.0,wave),610.)*2.4);
      // Broader warm sky reflection under the solar disk, with fine glints.
      vec3 R=reflect(-V,N);
      float warm=pow(max(0.,.5+.5*dot(R,sun)),9.);
      float glitter=smoothstep(.33,.62,surface.x+surface.y*.43);
      col+=vec3(1.,.67,.29)*day*warm*(.16+glitter*1.04);
      float rim=(1.-smoothstep(.03,.195,depth))*(.38+surface.y*.44);
      col+=spill*(.29+.24*surface.y);
      col=mix(col,lit(vec3(.8,.845,.762),wp),rim);
      col=mix(col,vec3(.87,.96,.93)*(.27+.73*day),foam);
      gl_FragColor=vec4(col,1.);
    }`)
  scene.add(water)
  const look=new THREE.Vector3()
  const lastCam=new THREE.Vector3(1e4,1e4,1e4)
  const lastRot=new THREE.Quaternion()
  let last=-9
  const lastSun=new THREE.Vector3()
  const frustum=new THREE.Frustum(), matrix=new THREE.Matrix4()
  return function reflect(cam,time) {
    matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    if(!frustum.intersectsObject(water))return
    const still=lastCam.distanceTo(cam.position)<.4 && lastRot.angleTo(cam.quaternion)<.045 && cam.aspect===mirror.aspect
    if(lastSun.dot(uniforms.sun.value)>.99995 && (time-last<.085 || (time-last<1.4 && still)))return
    lastSun.copy(uniforms.sun.value)
    last=time
    lastRot.copy(cam.quaternion)
    lastCam.copy(cam.position)
    mirror.copy(cam)
    mirror.position.y=-cam.position.y
    cam.getWorldDirection(look)
    look.y*=-1
    mirror.up.set(0,-1,0)
    mirror.lookAt(look.add(mirror.position))
    mirror.updateMatrixWorld()
    proj.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    water.visible=false
    meadow.show(false)
    renderer.setRenderTarget(reflection)
    const previousClipping=renderer.localClippingEnabled
    renderer.localClippingEnabled=true
    try{
      renderer.render(scene,mirror)
    }finally{
      renderer.localClippingEnabled=previousClipping
      renderer.setRenderTarget(null)
      meadow.show(true)
      water.visible=true
    }
  }
}
