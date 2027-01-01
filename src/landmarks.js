import {counter,farm} from './carrot-rush.js'
import {cabins,gameTable} from './world.js'
import {shop} from './shop-site.js'
import {dock} from './dock.js'
import {launch,landing,cableLights} from './zipline-path.js'

// The two maps share the same symbols and world-space destinations.
const huts=cabins.map(([x,z])=>({x,z}))
export const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
export const aquaArcher={
  name:'Aqua Archer',color:'#075b60',point:gameTable,
  path:'M3 10Q12 2 21 10L12 15ZM12 21V3M9.5 5.5L12 3L14.5 5.5M9.5 21H14.5'
}
export const carrotRush={
  name:'Carrot Rush',color:'#a8451c',point:counter,
  path:'M3 21Q5 11 12 7Q17 6 18 12Q17 17 3 21ZM14 7L13 2M16 8L21 3M18 10L23 9M9 10L11 12M7 15L9 16'
}
export function drawFarmMap(ctx){
  const {x,z,halfWidth:w,halfDepth:d,gate}=farm
  ctx.save()
  ctx.translate(x,z)
  ctx.fillStyle='#af7544'
  ctx.fillRect(-w,-d,w*2,d*2)
  ctx.fillStyle='#86a045'
  for(let i=-12;i<=12;i+=3)ctx.fillRect(i-.6,-d+1,1.2,d*2-2)
  ctx.strokeStyle='#593620'
  ctx.lineWidth=.7
  ctx.beginPath()
  ctx.moveTo(-gate,d);ctx.lineTo(-w,d);ctx.lineTo(-w,-d)
  ctx.lineTo(w,-d);ctx.lineTo(w,d);ctx.lineTo(gate,d);ctx.stroke()
  ctx.restore()
}
export const landmarks=[
  {name:'Shop',color:'#225143',path:'M4 9H20L21 21H3ZM8 11V7A4 4 0 0 1 16 7V11',point:shop},
  {name:'Cabin',color:'#823f29',path:'M2 11L12 3L22 11M5 10V21H19V10M10 21V15H14V21'},
  {name:'Dock',color:'#22556b',path:'M3 5H21V11H3ZM6 11V16M18 11V16M2 19Q4 17 7 19T12 19T17 19T22 19',point:dock},
  {name:'Boat',color:'#244570',path:'M3 12L12 9L21 12L18 18H6ZM7 10V5H17V10M12 9V18M2 21Q4 19 7 21T12 21T17 21T22 21'},
  {name:'Zipline',color:'#514065',path:'M2 3L22 9M11 6L10 10M7 10H13L17 19H3ZM3 19V21H17V19',point:launch},
  aquaArcher,carrotRush
]

export function places(me,boat){
  const nearest=huts.reduce((a,b)=>distance(me,a)<=distance(me,b)?a:b)
  return landmarks.map(place=>({...place,...(place.point||(place.name==='Boat'?boat:nearest))}))
}

export function mapPoint(me,p,scale){
  const c=Math.cos(me.yaw),s=Math.sin(me.yaw),x=p.x-me.x,z=p.z-me.z
  return {x:(c*x-s*z)*scale,y:(s*x+c*z)*scale}
}

// Keep the selected destination on its exact bearing. Fan crowded pins
// along the rim, with a pointer indicating the true direction of each one.
export function rimPins(points,radius,spacing,reserved=[]){
  const pins=[...reserved]
  for(const point of points){
    const bearing=Math.atan2(point.y,point.x)
    for(let i=0;i<72;i++){
      const angle=bearing+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/36
      const x=radius*Math.cos(angle),y=radius*Math.sin(angle)
      if(pins.every(p=>Math.hypot(x-p.x,y-p.y)>=spacing)){
        pins.push({...point,x,y,bearing})
        break
      }
    }
  }
  return pins.slice(reserved.length)
}

// Mark every lit destination underneath the original map symbols. The same
// transform used to draw the terrain keeps the glow centred while rotating.
export function nightMap(ctx,{lamps,boat,skiff,players},project,x,y,size,radius){
  if(!lamps)return
  ctx.save()
  ctx.globalAlpha=lamps
  ctx.fillStyle='#0a193c77'
  ctx.fillRect(x,y,size,size)
  for(const light of cableLights){
    const p=project(light)
    ctx.fillStyle=light.amber?'#ffda83':'#a8faff'
    ctx.beginPath()
    ctx.arc(p.x,p.y,1.35,0,Math.PI*2)
    ctx.fill()
  }
  function illuminate(place,radius,water){
    const p=project(place)
    if(p.x<x-radius || p.x>x+size+radius || p.y<y-radius || p.y>y+size+radius)return
    const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius)
    glow.addColorStop(0,'#fffade')
    glow.addColorStop(.39,water?'#a8faffed':'#ffdf87ef')
    glow.addColorStop(1,water?'#61d4ff00':'#ffab3b00')
    ctx.fillStyle=glow
    ctx.fillRect(p.x-radius,p.y-radius,radius*2,radius*2)
  }
  for(const place of [...huts,shop,launch,landing,counter])illuminate(place,radius,false)
  for(const place of [dock,gameTable,boat,skiff])illuminate(place,radius,true)
  for(const player of players)illuminate(player,radius*.76,false)
  ctx.restore()
}
