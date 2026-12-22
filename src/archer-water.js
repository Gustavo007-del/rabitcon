import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {random,clamp} from './world.js'

// Tileable cell edges focus light on the lake bed. Bake the distance field
// once, then refract and overlap two scrolling samples on the GPU.
function ripples(){
  const size=256,cells=9,rand=random(62)
  const data=new Uint8Array(size*size*4)
  const centers=Array.from({length:cells*cells},()=>[rand()*.78+.11,rand()*.78+.11])
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i*cells/size,y=j*cells/size
    let first=4,second=4
    for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++){
      for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++){
        const [a,b]=centers[(u+cells)%cells+(v+cells)%cells*cells]
        const d=(x-u-a)**2+(y-v-b)**2
        if(d<first){second=first;first=d}
        else if(d<second)second=d
      }
    }
    const k=(j*size+i)*4
    data[k]=255*Math.exp(-11*(Math.sqrt(second)-Math.sqrt(first)))
    data[k+1]=255*clamp(1-Math.sqrt(first))
    data[k+2]=rand()*255
    data[k+3]=255
  }
  const texture=new THREE.DataTexture(data,size,size)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return texture
}

const vertex=`
  varying vec3 world;
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`
const water=`
  varying vec3 world;
  uniform sampler2D waves;
  uniform float clock;
  uniform vec3 impact;
  vec2 distort(vec2 p,float t){
    return .014*vec2(sin(6.*p.y+t)+sin(3.*p.x+t*.5),cos(4.*p.x-t)+sin(7.*p.y+t*.72));
  }
  float caustic(vec2 p){
    vec2 uv=p*.103+distort(p,clock);
    float a=texture2D(waves,uv+clock*.008).r;
    float b=texture2D(waves,uv.yx*1.31-clock*.011).r;
    return .54*(a+b)+a*b;
  }`

function* lakeBanks(scene){
  const rand=random(388),rocks=[],leaves=[]
  const stones=[new THREE.DodecahedronGeometry(1,0),new THREE.DodecahedronGeometry(1,1)]
  const reed=new THREE.PlaneGeometry(1,1,1,6)
  function paint(geometry,color){
    const p=geometry.attributes.position
    const rgb=new THREE.Color(color)
    const colors=new THREE.BufferAttribute(new Float32Array(p.count*3),3)
    for(let i=0;i<p.count;i++){
      const k=.68+.32*clamp((p.getZ(i)+3)*2)
      colors.setXYZ(i,rgb.r*k,rgb.g*k,rgb.b*k)
    }
    geometry.setAttribute('color',colors)
    geometry.deleteAttribute('uv')
    return geometry
  }
  for(let i=0;i<650;i++){
    if(i%65===0)yield
    const a=rand()*Math.PI*2
    const r=rand()**.55
    const x=12*r*Math.cos(a),y=8*r*Math.sin(a)
    const bank=clamp((Math.abs(x)+Math.abs(y)*.58-4)/4)
    const size=.04+rand()**3*(.06+bank*.91)
    const g=stones[size>.33?1:0].clone()
    g.scale(size*1.24,size*(.66+rand()*.35),size*(.42+rand()*.41)).rotateZ(a*3).translate(x,y,-2.98)
    rocks.push(paint(g,[0x4a817b,0x54918d,0x35616c,0x66978b,0x9ba581][i%5]))
    if(size<.18 || rand()<.48)continue
    for(let k=0;k<16;k++){
      const blade=reed.clone().scale(.06+rand()*.1,1,1)
      const points=blade.attributes.position
      const curve=rand()*.35,len=.31+rand()*1.35
      for(let j=0;j<points.count;j++){
        const t=points.getY(j)+.5
        points.setXYZ(j,points.getX(j)*(1-t*t)+curve*t*t,t*len*.62,Math.sin(t*2.1)*len*.65)
      }
      blade.rotateZ(rand()*6.28).translate(x+size*.94,y,-2.93)
      blade.computeVertexNormals()
      leaves.push(paint(blade.toNonIndexed(),[0x328656,0x4f9d50,0x77b752,0x167457][k%4]))
    }
  }
  yield
  scene.add(new THREE.Mesh(mergeGeometries(rocks),new THREE.MeshStandardMaterial({vertexColors:true})))
  const kelp=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide})
  const sway={value:0}
  kelp.onBeforeCompile=shader=>{
    shader.uniforms.sway=sway
    shader.vertexShader='uniform float sway;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      transformed.x+=.13*sin(position.y*2.+sway)*(position.z+2.93);
    `)
  }
  scene.add(new THREE.Mesh(mergeGeometries(leaves),kelp))
  return sway
}

export const waterLevel=3.5
export function* createWater(scene){
  const light=new THREE.DirectionalLight(0xffefcc,2.55)
  light.position.set(-3,5,8)
  scene.add(light,new THREE.HemisphereLight(0xe7ffff,0x4297a5,1.48))
  const uniforms={waves:{value:ripples()},clock:{value:0},impact:{value:new THREE.Vector3(0,0,20)}}
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.ShaderMaterial({
    vertexShader:vertex,uniforms,fragmentShader:water+`
    void main(){
      vec2 p=world.xy;
      vec3 n=texture2D(waves,p*.073).rgb;
      float grit=texture2D(waves,p*.41).b;
      float sand=sin(p.y*29.+3.*sin(p.x*1.45)+2.*cos(3.*p.y)+n.g*4.);
      float light=.37+.27*sin(.3*p.x+.5*p.y)+.27*n.g+.06*grit+.028*sand;
      vec3 bed=mix(vec3(.008,.19,.25),vec3(.22,.78,.69),light);
      bed+=vec3(.38,.6,.41)*caustic(p)*(.29+.41*light);
      bed*=.87+.13*grit;
      bed=mix(bed,vec3(.008,.135,.22),smoothstep(3.,17.,length(p))*.8);
      gl_FragColor=vec4(bed,1.);
    }`
  }))
  floor.position.z=-3
  scene.add(floor)
  const sway=yield* lakeBanks(scene)
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(90,90),new THREE.ShaderMaterial({
    uniforms,vertexShader:vertex,transparent:true,depthWrite:false,fragmentShader:water+`
    void main(){
      vec2 p=world.xy;
      vec2 uv=p*vec2(.17,.48)+distort(p*2.,clock);
      float facets=texture2D(waves,uv+.023*clock).g+texture2D(waves,uv.yx*.72-.018*clock).g;
      float sun=exp(-.86*abs(p.x+1.58-p.y*.52))*.92+.08;
      float glint=smoothstep(1.37,1.75,facets)*sun*.66;
      float d=length(p-impact.xy);
      float ring=pow(.5+.5*cos(36.*(d-impact.z*1.45)),5.)*exp(-11.*pow(abs(d-impact.z*1.4),2.))*max(0.,1.-impact.z);
      float light=glint+ring+.13*caustic(p);
      vec3 c=mix(vec3(.18,.83,.9),vec3(1.,1.,.86),smoothstep(.08,.45,light));
      gl_FragColor=vec4(c,(.065+.055*facets+light*.88)*smoothstep(0.,1.25,cameraPosition.z-world.z));
    }`
  }))
  surface.position.z=waterLevel
  surface.renderOrder=3
  scene.add(surface)
  const rand=random(812),particles=[]
  for(let i=0;i<410;i++)particles.push((rand()-.5)*20,(rand()-.5)*12,rand()*6-2.6)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(particles,3))
  const specks=new THREE.Points(geometry,new THREE.PointsMaterial({
    size:.019,transparent:true,opacity:.46,color:0xe7ffdd,blending:THREE.AdditiveBlending,depthWrite:false}))
  scene.add(specks)
  return {
    splash(p){uniforms.impact.value.set(p.x,p.y,0)},
    update(dt){
      const time=uniforms.clock.value+=dt
      uniforms.impact.value.z+=dt
      sway.value=time
      specks.position.set(.4*Math.sin(time*.46),.3*Math.sin(time*.39),.15*Math.sin(time))
    }
  }
}
