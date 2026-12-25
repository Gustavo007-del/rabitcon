import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {counterWidth,gameTable,gangway,height,nearGameTable,smooth} from './world.js'
import {paintedParts} from './painted-parts.js'
import {createVoyage} from './archer-voyage.js'
import {buildSkiff} from './skiff.js'
import {buildMarquee} from './archer-sign.js'
import {createFishing} from './fishing.js'

const brass=0xe6a342,leather=0x632613,teal=0x075b60,ivory=0xffeabb

function addCrossbow(gear,x){
  // Upright display, with the stock resting in a brass-edged cradle.
  const steel=0x243138,walnut=0x913510,red=0xd93d13
  function block(w,h,d,color,y,z){
    gear.add(new RoundedBoxGeometry(w,h,d,1,.012),color,x,y,z)
  }
  block(.44,.06,.38,leather,.885,0)
  block(.39,.025,.34,brass,.924,0)
  block(.21,.12,.17,steel,.99,0)
  block(.17,.28,.13,walnut,1.11,0)
  block(.18,.034,.14,brass,1.035,0)
  block(.126,.69,.12,walnut,1.415,0)
  block(.096,.51,.047,steel,1.49,.071)
  block(.33,.11,.16,teal,1.69,0)
  block(.15,.077,.18,brass,1.245,0)

  for(const side of [-1,1]){
    const tip=x+side*.545
    const curve=new THREE.CubicBezierCurve3(
      new THREE.Vector3(x+side*.14,1.69,0),
      new THREE.Vector3(x+side*.34,1.72,0),
      new THREE.Vector3(x+side*.47,1.63,0),
      new THREE.Vector3(tip,1.485,0))
    gear.add(new THREE.TubeGeometry(curve,16,.043,8),red)
    gear.add(new THREE.TubeGeometry(curve,16,.01,6),brass,0,0,.04)
    gear.rod([x+side*.121,1.69,0],[x+side*.18,1.69,0],.066,brass)
    gear.rod([tip,1.47,.06],[x,1.26,.115],.011,steel)
    gear.add(new THREE.CylinderGeometry(.079,.079,.07,16).rotateX(Math.PI/2),steel,tip,1.47,0)
    gear.add(new THREE.TorusGeometry(.06,.012,6,16),brass,tip,1.47,.038)
    gear.rod([tip,1.47,.035],[tip,1.47,.055],.021,ivory)
    gear.rod([x+side*.06,1.73,0],[x+side*.09,1.855,0],.014,steel)
    gear.rod([x+side*.044,1.3,.096],[x+side*.044,1.735,.096],.009,brass)
  }
  gear.rod([x-.09,1.855,0],[x+.09,1.855,0],.014,steel)
  gear.rod([x,1.26,.12],[x,1.79,.12],.013,ivory)
  gear.add(new THREE.ConeGeometry(.042,.11,4),0xd3eff7,x,1.83,.12)
  block(.057,.115,.024,red,1.338,.123)

  // Bowfishing line reel on the side of the stock.
  gear.rod([x,1.14,0],[x+.18,1.18,0],.029,brass)
  gear.add(new THREE.CylinderGeometry(.089,.089,.11,20).rotateX(Math.PI/2),teal,x+.18,1.18,0)
  gear.add(new THREE.TorusGeometry(.079,.013,6,20),brass,x+.18,1.18,.056)
  gear.add(new THREE.TorusGeometry(.043,.012,6,20),ivory,x+.18,1.18,.06)
}

function addArrows(gear,x){
  // Leather quiver with a flared mouth, brass bands and contrasting vanes.
  const z=-.055
  gear.add(new THREE.CylinderGeometry(.164,.123,.41,28),leather,x,1.06,z)
  for(const [y,r] of [[.884,.131],[1.19,.164],[1.249,.173]]){
    gear.add(new THREE.CylinderGeometry(r,r,.026,28),brass,x,y,z)
  }
  gear.add(new THREE.CylinderGeometry(.15,.15,.01,28),0x271510,x,1.266,z)
  gear.add(new THREE.BoxGeometry(.104,.104,.014).rotateZ(Math.PI/4),brass,x,1.043,z+.147)
  gear.add(new THREE.BoxGeometry(.064,.064,.017).rotateZ(Math.PI/4),teal,x,1.043,z+.15)
  const feather=new THREE.Shape()
  feather.moveTo(0,-.05)
  feather.lineTo(.044,-.02)
  feather.lineTo(.038,-.122)
  feather.lineTo(0,-.174)
  feather.lineTo(-.038,-.122)
  feather.lineTo(-.044,-.02)
  feather.closePath()
  const vanes=new THREE.ExtrudeGeometry(feather,{depth:.009,bevelEnabled:false})
  vanes.translate(0,0,-.0045)
  for(let i=-2;i<=2;i++){
    const lean=i*.12, length=.46-.026*Math.abs(i)
    const base=x+i*.055,depth=z+(i%2)*.045
    const tip=base+Math.sin(lean)*length
    const y=1.26+Math.cos(lean)*length
    gear.rod([base,1.26,depth],[tip,y,depth],.011,ivory)
    const color=[0xe54818,teal,0xffb225,teal,0xe54818][i+2]
    gear.add(vanes.clone().rotateZ(-lean),color,tip,y,depth)
    gear.add(vanes.clone().rotateY(Math.PI/2).rotateZ(-lean),color,tip,y,depth)
    gear.add(new THREE.CylinderGeometry(.017,.017,.032,8).rotateZ(-lean),color,tip,y,depth)
  }
  // Short spare bolts laid across the counter.
  for(const depth of [.25,.395]){
    gear.rod([x-.53,.89,depth],[x+.44,.89,depth],.014,ivory)
    gear.rod([x-.53,.89,depth],[x-.38,.89,depth],.025,teal)
    gear.rod([x+.27,.89,depth],[x+.35,.89,depth],.026,0xe54818)
    gear.add(new THREE.ConeGeometry(.034,.15,6).rotateZ(-Math.PI/2),0xc2cfd4,x+.515,.89,depth)
  }
}

function addGangway(table,plank){
  // Share the desk's planks and timber material, in the same local coordinates.
  const x=gangway.x-table.position.x
  const y=gangway.y-table.position.y
  const start=gangway.startZ-table.position.z
  const length=gangway.startZ-gangway.endZ
  const count=Math.round(length/.2)
  const step=length/count
  for(let i=0;i<count;i++){
    plank(gangway.width,.085,step-.009,x,y-.0425,start-(i+.5)*step)
  }

  const fittings=paintedParts()
  const spacing=(length-.32)/2
  for(const side of [-1,1]){
    const edge=x+side*(gangway.width/2-.065)
    fittings.add(new THREE.BoxGeometry(.12,.15,length),0x78451e,edge,y-.155,start-length/2)
    for(let i=0;i<3;i++){
      const z=start-.16-i*spacing
      plank(1.85,.125,.125,edge,y-.375,z,true)
      fittings.add(new THREE.CylinderGeometry(.097,.097,.082,12),0x145251,edge,y+.51,z)
      fittings.add(new THREE.CylinderGeometry(.1,.1,.026,12),0xe3a149,edge,y+.56,z)
      if(i===2)continue
      const rope=new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(edge,y+.445,z),
        new THREE.Vector3(edge,y+.115,z-spacing/2),
        new THREE.Vector3(edge,y+.445,z-spacing))
      fittings.add(new THREE.TubeGeometry(rope,14,.022,8),0xe6bf81)
    }
  }
  table.add(fittings.mesh())
}

export function buildGameTable(scene,timber,archerSign,uniforms,lights){
  const {x,z,width,depth}=gameTable
  const table=new THREE.Group()
  table.position.set(x,height(x,z),z)
  scene.add(table)

  // Sample strips of larch from the cabin texture, keeping the grain along each beam.
  const boards=[]
  function plank(length,thickness,breadth,px,py,pz,vertical=false){
    const board=new RoundedBoxGeometry(length,thickness,breadth,1,.012)
    const uv=board.attributes.uv
    const strip=[.007,.076,.134,.196][boards.length%4]
    for(let i=0;i<uv.count;i++){
      uv.setXY(i,uv.getX(i)*length*.42,strip+uv.getY(i)*.033)
    }
    if(vertical)board.rotateZ(Math.PI/2)
    boards.push(board.translate(px,py,pz))
  }
  const offset=(width-counterWidth)/2
  for(const side of [-1,1]){
    const cx=side*offset
    for(let i=0;i<5;i++)plank(counterWidth,.09,depth/5-.006,cx,.81,(i-2)*depth/5)
    for(const edge of [-1,1]){
      for(const end of [-1,1]){
        plank(1.1,.14,.14,cx+end*(counterWidth/2-.14),.23,.34*edge,true)
      }
      plank(counterWidth-.28,.14,.065,cx,.71,.34*edge)
    }
    plank(1.5,.14,.1,side*(width/2-.22),1.56,-.34,true)
  }
  addGangway(table,plank)
  const wood=timber.clone()
  wood.vertexColors=false
  wood.color.set(0xdcb696)
  table.add(new THREE.Mesh(mergeGeometries(boards),wood))
  const gear=paintedParts()
  addCrossbow(gear,-offset)
  addArrows(gear,offset)
  table.add(gear.mesh())
  const updateMarquee=buildMarquee(table,archerSign)
  for(const part of table.children)part.receiveShadow=part.castShadow=true
  const updateSkiff=buildSkiff(scene,uniforms,lights)
  return (time,camera,player,skiff)=>{
    updateMarquee(time,camera.position,player)
    updateSkiff(time,skiff)
  }
}

export function createGameCenter(controls,rabbit,renderer,models,gate,store){
  const button=document.getElementById('play-game')
  const menu=document.getElementById('game-center')
  const boating=document.getElementById('boating')
  const voyage=document.getElementById('archer-voyage')
  const start=document.getElementById('start-game')
  const result=document.getElementById('archer-result')
  const setup=createFishing(menu,controls.sounds,renderer,()=>leave(true),models)
  const status=document.getElementById('archer-start-status')
  const solo=location.protocol==='file:'
  let origin,fishing,roundId,paying
  async function account(action,data={}){
    const response=await fetch('/api/account',{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,...data})
    })
    const payload=await response.json()
    if(!response.ok)throw new Error(payload.error)
    return payload
  }
  function scoreText(prefix,round){
    return prefix+' · '+round.count+' caught · '+round.points+' pts'
  }
  async function pay(round,prefix,id){
    const text=scoreText(prefix,round)
    if(solo){
      store.awardSolo(round.cash)
      result.textContent=text+' · +'+round.cash+' cash'
      return
    }
    result.textContent=text+' · Saving cash…'
    for(let attempt=0;attempt<2;attempt++){
      try {
        const reward=await account('archer-finish',{roundId:id,shots:round.shots,end:round.end})
        gate.setProfile(reward.player)
        store.sync()
        result.textContent=scoreText(prefix,reward)+' · +'+reward.cash+' cash'
        return
      } catch {
        if(attempt===0)await new Promise(resolve=>setTimeout(resolve,550))
      }
    }
    result.textContent=text+' · Cash could not be saved'
  }
  function update(){
    // Build one piece per frame on the first crossing, before the menu opens.
    if(origin && !fishing)fishing=setup.next().value
    const {x,z}=rabbit.root.position
    const distance=Math.hypot(x-gameTable.x,z-gameTable.z)
    const musicLevel=origin ? (controls.ride?.fishing ? .22 : .52) : 1-smooth(3,17,distance)
    controls.sounds.carnival(musicLevel)
    const hidden=!nearGameTable(x,z) || !!controls.ride || controls.rooted || !boating.hidden ||
      controls.pose().air>0 || !controls.clear(x,z,controls.doors)
    if(button.hidden!==hidden)button.hidden=hidden
  }
  function open(){
    update()
    if(button.hidden || origin || document.querySelector('dialog[open]'))return
    // Keep the last grounded network pose at the launch point for this private ride.
    controls.stop()
    origin=controls.pose()
    result.hidden=true
    status.textContent=''
    controls.ride=createVoyage(origin,rabbit,()=>{
      voyage.close()
      menu.showModal()
    },end)
    button.hidden=true
    voyage.showModal()
  }
  function leave(expired=false){
    if(!menu.open)return
    if(controls.ride.fishing){
      const round=fishing.stop()
      paying=pay(round,expired?'Time’s up':'Round ended',roundId).finally(()=>{paying=null})
      result.hidden=false
    }
    controls.ride.fishing=null
    menu.close()
    controls.ride.returnHome()
    voyage.showModal()
  }
  function end(){
    if(!origin)return
    controls.ride?.fishing?.stop()
    result.hidden=true
    voyage.close()
    menu.close()
    controls.stop()
    controls.ride=null
    controls.place(origin)
    origin=null
    update()
  }
  button.onclick=open
  start.onclick=async()=>{
    const ride=controls.ride
    start.disabled=true
    status.textContent=''
    try{
      if(paying)await paying
      if(!menu.open || ride!==controls.ride)return
      roundId=solo ? null : (await account('archer-start')).roundId
      if(!menu.open || ride!==controls.ride)return
      fishing.start()
      ride.fishing=fishing
    }catch{
      status.textContent='Could not start the round. Tap Start Game to retry.'
    }finally{start.disabled=false}
  }
  voyage.oncancel=e=>e.preventDefault()
  menu.oncancel=e=>{e.preventDefault();leave()}
  const endButton=document.getElementById('end-game')
  endButton.onclick=()=>leave()
  // Browsers can suppress clicks from a second finger while aiming or drawing.
  endButton.onpointerup=e=>{
    if(e.pointerType==='touch' && !e.isPrimary && document.elementFromPoint(e.clientX,e.clientY)===endButton)leave()
  }
  return {open,update,end}
}
