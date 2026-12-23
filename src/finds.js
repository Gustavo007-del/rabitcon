import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {asset,height} from './world.js'
import {jetpackModel} from './rabbit.js'
import {available,items,sites} from './collectibles.js'

// Keep one mesh per finish, independent of how many copies are on the map.
// The short list of nearby instances is refreshed alongside pickup checks.
export function createFinds(scene,camera){
  const group=new THREE.Group()
  group.name='Meadow finds'
  scene.add(group)
  const models=new Map(),batches=[],nearby=[]
  const transform=new THREE.Object3D(),matrix=new THREE.Matrix4()
  const colors=new Map(Object.entries(items).map(([k,v])=>[k,new THREE.Color(v.color)]))
  const points=sites.map(site=>({...site,y:height(site.x,site.z),phase:site.x*3.1+site.z}))
  function instances(geo,material,count){
    const mesh=new THREE.InstancedMesh(geo,material,count)
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.count=0
    group.add(mesh)
    batches.push(mesh)
    return mesh
  }
  function register(model,pack=false){
    model.updateMatrixWorld(true)
    const center=pack?new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()):null
    model.traverse(part=>{
      if(!part.isMesh)return
      const kind=pack?'jetpack':part.name
      const material=part.material.clone()
      const offset=part.matrixWorld.clone()
      if(pack){
        offset.premultiply(new THREE.Matrix4().makeTranslation(-center.x,-center.y,-center.z))
      }else if(kind!=='briar'){
        material.emissive.copy(colors.get(kind))
        material.emissiveIntensity=.21
      }
      const mesh=instances(part.geometry,material,sites.filter(p=>p.kind===kind).length)
      mesh.receiveShadow=true
      if(!models.has(kind))models.set(kind,[])
      models.get(kind).push({offset,mesh})
    })
  }
  new GLTFLoader().load(asset('/models/collectibles.glb'),gltf=>register(gltf.scene),undefined,
    ()=>console.warn('Meadow finds could not load'))
  let loadingPack=false
  const star=new THREE.Shape()
  star.moveTo(0,1)
  for(const [x,y] of [[.18,.2],[.83,0],[.18,-.2],[0,-1],[-.18,-.2],[-.83,0],[-.18,.2],[0,1]])star.lineTo(x,y)
  const sparkle=instances(new THREE.ShapeGeometry(star),new THREE.MeshBasicMaterial({
    color:0xffefbf,transparent:true,opacity:.9,depthWrite:false,toneMapped:false
  }),sites.length*3+12)
  const halo=instances(new THREE.RingGeometry(.32,.345,36).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,opacity:.78,depthWrite:false}),sites.length)
  function glint(x,y,z,size){
    transform.position.set(x,y,z)
    transform.quaternion.copy(camera.quaternion)
    transform.scale.setScalar(size)
    transform.updateMatrix()
    sparkle.setMatrixAt(sparkle.count++,transform.matrix)
  }
  let burst
  function refresh(position,state,now){
    nearby.length=0
    for(const p of points){
      if((p.x-position.x)**2+(p.z-position.z)**2>36**2||!available(state,p,now))continue
      if(p.kind==='jetpack'&&!loadingPack){
        loadingPack=true
        jetpackModel().then(model=>register(model,true)).catch(()=>setTimeout(()=>{loadingPack=false},15000))
      }
      if(models.has(p.kind))nearby.push(p)
    }
    return nearby
  }
  function draw(position,time){
    group.visible=!!position
    if(!group.visible)return
    for(const batch of batches)batch.count=0
    for(const p of nearby){
      const {x,z,kind,phase}=p,thorns=kind==='briar'
      const fade=THREE.MathUtils.smoothstep(36-Math.hypot(x-position.x,z-position.z),0,8)
      if(!fade)continue
      const t=time+phase
      const y=p.y+(thorns?0:.74+.074*Math.sin(t*2.4))
      transform.position.set(x,y,z)
      const angle=kind==='heart' ? .46*Math.sin(t)+Math.atan2(camera.position.x-x,camera.position.z-z) : t*1.27
      transform.rotation.set(0,thorns?phase:angle,0)
      transform.scale.setScalar(fade*(kind==='jetpack'?1.12:1))
      transform.updateMatrix()
      for(const {mesh,offset} of models.get(kind)){
        mesh.setMatrixAt(mesh.count++,matrix.multiplyMatrices(transform.matrix,offset))
      }
      if(thorns)continue
      halo.setMatrixAt(halo.count,matrix.makeScale(fade,1,fade).setPosition(x,y-.41,z))
      halo.setColorAt(halo.count++,colors.get(kind))
      for(let i=0;i<3;i++){
        const a=t+i*2.094
        glint(x+Math.cos(a)*.43,y+.31*Math.sin(a*2.3),z+Math.sin(a)*.43,fade*(.036+.028*Math.sin(4*a)))
      }
    }
    if(burst){
      const k=(performance.now()-burst.start)/510
      if(k>=1)burst=null
      else for(let i=0;i<12;i++){
        const r=.18+k*(.42+.15*(i%3))
        glint(burst.x+r*Math.cos(i*2.4),burst.y+.4+k*(i%4)*.41,burst.z+r*Math.sin(i*2.4),.107*(1-k))
      }
    }
    for(const batch of batches){
      batch.visible=batch.count>0
      if(batch.visible)batch.instanceMatrix.needsUpdate=true
    }
    if(halo.count)halo.instanceColor.needsUpdate=true
  }
  function collect(id){
    const point=nearby.find(p=>p.id===id)
    if(point&&point.kind!=='briar')burst={...point,start:performance.now()}
    if(point)nearby.splice(nearby.indexOf(point),1)
  }
  return {refresh,draw,collect}
}
