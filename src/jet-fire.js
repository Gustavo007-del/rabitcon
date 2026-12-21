import * as THREE from 'three'

// The two nozzles share a shell and a single pool of ember sprites.
// All turbulence and particle lifetimes run on the GPU.
const flow=`
  uniform float clock, power, cruise, bend;
  vec3 stream(float t,float side) {
    float s=clock*27.-t*19.+side*2.;
    float flicker=.055*sin(39.*clock+side)+.03*sin(65.*clock-side);
    float len=(1.+.48*cruise+flicker)*power;
    float flutter=t*t*(.038*sin(s)+.019*sin(1.5*s+side));
    return vec3(flutter+bend*t*t*len,-t*len,t*t*len*(.12+.27*cruise)+.45*flutter);
  }
`

export function createJetFire(){
  const group=new THREE.Group()
  group.position.set(0,.14,.125)
  group.visible=false
  const uniforms={clock:{value:0},power:{value:0},cruise:{value:0},bend:{value:0}}
  const fire=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:flow+`
      varying float t,edge,heat;
      void main(){
        t=-position.y;
        float side=sign(instanceMatrix[3].x);
        vec2 radial=normalize(position.xz);
        float phase=t*27.-clock*33.+side*1.7;
        float twist=sin(phase+radial.x*4.)*cos(radial.y*5.-phase*.4);
        twist+=.44*sin(phase*2.6+radial.y*8.+2.*sin(phase));
        float rings=cos(phase*.86);
        float radius=.041*min(1.,power*3.)*(1.+1.12*sin(t*3.14))*
          (1.-t*t)*(1.+(.18*twist+.11*rings)*smoothstep(0.,.2,t));
        vec3 p=stream(t,side)+vec3(radius*radial.x,0.,radius*radial.y);
        vec4 view=modelViewMatrix*instanceMatrix*vec4(p,1.);
        edge=abs(dot(normalize(normalMatrix*vec3(radial.x,0.,radial.y)),normalize(view.xyz)));
        heat=twist*.22+rings*.13;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying float t,edge,heat;
      void main(){
        float d=clamp(t+heat*t*.65,0.,1.);
        float core=smoothstep(.18,.97,edge+.18*heat);
        vec3 flame=mix(vec3(.018,.36,1.),vec3(.22,.94,1.),core);
        vec3 gold=mix(vec3(1.,.055,.005),vec3(1.,.64,.045),core);
        flame=mix(flame,gold,smoothstep(.12,.46,d));
        flame=mix(flame,vec3(1.,.97,.78),core*(1.-smoothstep(.09,.64,d)));
        float opacity=smoothstep(.04,.68,edge)*(1.-smoothstep(.36,.98,d));
        gl_FragColor=vec4(flame,opacity);
        #include <colorspace_fragment>
      }`
  })
  const jets=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,14,40,true).translate(0,-.5,0),fire,2)
  for(let i=0;i<2;i++)jets.setMatrixAt(i,new THREE.Matrix4().makeTranslation(i ? .224 : -.224,0,0))
  group.add(jets)

  // Six soft halo sprites per jet surround the hot core. Smaller particles
  // corkscrew out of the plume and fade behind the rabbit as it accelerates.
  const seeds=new Float32Array(64*3)
  for(let i=0;i<64;i++){
    seeds[i*3]=i%2 ? .224 : -.224
    seeds[i*3+1]=(i*.618034)%1
    seeds[i*3+2]=i<12 ? -1-Math.floor(i/2) : (i*.414214)%1
  }
  const points=new THREE.BufferGeometry()
  points.setAttribute('position',new THREE.BufferAttribute(seeds,3))
  points.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,-1,0),3)
  const sparks=new THREE.Points(points,new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:flow+`
      varying vec4 color;
      void main(){
        float seed=position.y, id=position.z, side=sign(position.x);
        bool halo=id<0.;
        float age=fract(seed+clock*(1.65+id*.9));
        float t=halo?(-id-.85)*.128:.14+age*1.3;
        float spin=seed*40.+age*4.;
        float spread=halo?0.:(.045+age*age*.24)*(.6+id);
        vec3 pos=vec3(position.x+spread*cos(spin),0.,spread*sin(spin))+stream(t,side);
        vec4 view=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((halo?190.:11.+id*14.)*power*projectionMatrix[1][1]/max(.1,-view.z),1.,96.);
        vec3 tint=mix(vec3(.08,.47,1.),vec3(1.,.32,.04),smoothstep(.11,.4,t));
        color=vec4(tint,halo ? .26*(1.-t) : 1.-age*age);
      }`,
    fragmentShader:`
      varying vec4 color;
      void main(){
        vec2 uv=2.*gl_PointCoord-1.;
        float fade=max(0.,1.-dot(uv,uv));
        gl_FragColor=vec4(color.rgb,color.a*fade*fade*fade);
      }`
  }))
  group.add(sparks)
  return {
    group,
    update(time,power,cruise,bend){
      group.visible=power>.02
      uniforms.clock.value=time
      uniforms.power.value=power
      uniforms.cruise.value=cruise
      uniforms.bend.value=bend
    },
    dispose(){
      jets.dispose()
      jets.geometry.dispose()
      fire.dispose()
      points.dispose()
      sparks.material.dispose()
    }
  }
}
