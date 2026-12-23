import {cabins,gameTable} from './world.js'
import {shop} from './shop-site.js'
import {dock} from './dock.js'
import {launch} from './zipline-path.js'

// The two maps share the same symbols and world-space destinations.
const huts=cabins.map(([x,z])=>({x,z}))
export const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
export const aquaArcher={
  name:'Aqua Archer',color:'#075b60',point:gameTable,
  path:'M3 10Q12 2 21 10L12 15ZM12 21V3M9.5 5.5L12 3L14.5 5.5M9.5 21H14.5'
}
export const landmarks=[
  {name:'Shop',color:'#225143',path:'M4 9H20L21 21H3ZM8 11V7A4 4 0 0 1 16 7V11',point:shop},
  {name:'Cabin',color:'#823f29',path:'M2 11L12 3L22 11M5 10V21H19V10M10 21V15H14V21'},
  {name:'Dock',color:'#22556b',path:'M3 5H21V11H3ZM6 11V16M18 11V16M2 19Q4 17 7 19T12 19T17 19T22 19',point:dock},
  {name:'Boat',color:'#244570',path:'M3 12L12 9L21 12L18 18H6ZM7 10V5H17V10M12 9V18M2 21Q4 19 7 21T12 21T17 21T22 21'},
  {name:'Zipline',color:'#514065',path:'M2 3L22 9M11 6L10 10M7 10H13L17 19H3ZM3 19V21H17V19',point:launch},
  aquaArcher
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
