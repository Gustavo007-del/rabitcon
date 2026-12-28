import {height,clamp,cabins} from './world.js'
import {dock} from './dock.js'
import {launch,landing} from './zipline-path.js'
import {drawFarmMap,nightMap,distance,landmarks,places,mapPoint,rimPins} from './landmarks.js'
import './minimap.css'

const scale=1.65, radius=80, rim=61
const circle=(ctx,x,y,r,fill,stroke,width=1)=>{
  ctx.beginPath()
  ctx.arc(x,y,r,0,2*Math.PI)
  ctx.fillStyle=fill
  ctx.fill()
  if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}
}

// Cache a patch wider than the radar. Panning and turning only transform
// the cached artwork, including the trees, cabin footprints and cable.
function terrainPatch(trees){
  const tile=document.createElement('canvas'),size=tile.width=tile.height=256
  const ink=tile.getContext('2d'),image=ink.createImageData(size,size)
  const woods=trees.filter(t=>Math.abs(t.x)<360&&Math.abs(t.z)<360)
  let cx=Infinity,cz=Infinity
  function paint(){
    for(let j=0,n=0;j<size;j++)for(let i=0;i<size;i++,n+=4){
      const x=cx+(i-size/2)/scale,z=cz+(j-size/2)/scale
      const h=height(x,z),shade=clamp((height(x+.65,z+.65)-h)*56,-24,26)
      const water=h<0,light=water?Math.max(0,1+h*.22)*50:shade+Math.max(0,1-h*.7)*46
      image.data[n]=(water?46:146)+light
      image.data[n+1]=(water?116:158)+light
      image.data[n+2]=(water?137:105)+light
      image.data[n+3]=255
    }
    ink.putImageData(image,0,0)
    ink.save()
    ink.translate(size/2-cx*scale,size/2-cz*scale)
    ink.scale(scale,scale)
    for(const t of woods){
      if(Math.abs(t.x-cx)>82||Math.abs(t.z-cz)>82)continue
      const r=Math.max(.9,t.h*.22)
      circle(ink,t.x+.6,t.z+.6,r,'#253f3599')
      circle(ink,t.x,t.z,r,'#416449da','#648358',.45)
    }
    for(const [x,z,angle,s] of cabins){
      ink.save()
      ink.translate(x,z);ink.rotate(-angle)
      ink.fillStyle='#794737';ink.fillRect(-2.6*s,-3.2*s,5.2*s,6.4*s)
      ink.fillStyle='#c48d67';ink.fillRect(-2.6*s,-3.2*s,2.6*s,6.4*s)
      ink.restore()
    }
    drawFarmMap(ink)
    ink.fillStyle='#805936'
    ink.fillRect(dock.x-1.5,dock.z-dock.length,3,dock.length)
    ink.strokeStyle='#fff1bc';ink.lineWidth=.9;ink.setLineDash([2,2])
    ink.beginPath();ink.moveTo(launch.x,launch.z);ink.lineTo(landing.x,landing.z);ink.stroke()
    ink.restore()
  }
  return (ctx,me)=>{
    if(Math.max(Math.abs(cx-me.x),Math.abs(cz-me.z))>26){
      cx=me.x;cz=me.z;paint()
    }
    ctx.save()
    ctx.rotate(me.yaw)
    ctx.drawImage(tile,(cx-me.x)*scale-size/2,(cz-me.z)*scale-size/2)
    ctx.restore()
  }
}

export function createMinimap({trees,lamps,getPlayers,getBoat,getSkiff,open,destination}){
  const button=document.getElementById('minimap'),caption=button.querySelector('span')
  const canvas=button.querySelector('canvas'),ctx=canvas.getContext('2d')
  const drawTerrain=terrainPatch(trees)
  const shapes=new Map(landmarks.map(p=>[p.name,new Path2D(p.path)]))
  const find=new Path2D('M12 1L15 9L23 12L15 15L12 23L9 15L1 12L9 9Z')
  canvas.width=canvas.height=radius*4
  ctx.setTransform(2,0,0,2,radius*2,radius*2)
  ctx.lineJoin=ctx.lineCap='round'
  button.onclick=open
  let last=-Infinity,lastView=''
  function icon(pin){
    const {x,y,place,selected,bearing}=pin
    ctx.save()
    ctx.translate(x,y)
    if(bearing!==undefined){
      ctx.save()
      ctx.rotate(bearing)
      ctx.fillStyle=selected?'#ffdb81':'#fff6dc'
      ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(8,4);ctx.lineTo(8,-4);ctx.fill()
      ctx.restore()
    }
    circle(ctx,0,0,10,selected?'#ffdf93':place.color,selected?'#23362d':'#f8f2dc',1.45)
    ctx.scale(.62,.62)
    ctx.translate(-12,-12)
    ctx.strokeStyle=selected?'#243a31':'#fff9e7'
    ctx.lineWidth=2.45
    ctx.stroke(shapes.get(place.name)??find)
    ctx.restore()
  }
  function update(now){
    if(now-last<65||document.hidden||document.body.classList.contains('hide'))return
    last=now
    const players=getPlayers(),me=players[0],boat=getBoat(),guide=destination()
    const skiff=getSkiff()
    const view=[lamps.value,me.yaw,boat.x,boat.z,skiff.x,skiff.z,guide?.name,...players.map(p=>p.id+','+p.x+','+p.z)].join('|')
    if(view===lastView)return
    lastView=view
    const label=guide?guide.name+' · '+Math.round(distance(me,guide))+' m':''
    if(caption.textContent!==label)caption.textContent=label
    ctx.save()
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.clip()
    drawTerrain(ctx,me)
    nightMap(ctx,{lamps:lamps.value,boat,skiff,players},p=>mapPoint(me,p,scale),-radius,-radius,2*radius,19)
    circle(ctx,0,0,75,'#192e251c','#172d29a6',10)
    const pins=[],outer=[]
    const markers=places(me,boat)
    if(guide?.kind)markers.push(guide)
    for(const p of markers){
      const selected=guide?.name===p.name
      const place=selected?guide:p
      if(!selected && place.name===(guide?.name==='Boat'?'Dock':'Boat') && distance(dock,boat)<12)continue
      const point=mapPoint(me,place,scale)
      const pin={...point,place,selected}
      const d=Math.hypot(pin.x,pin.y)
      if(selected&&d>19){
        ctx.save()
        ctx.strokeStyle='#ffe39a';ctx.lineWidth=2.2
        ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(0,0)
        ctx.lineTo(pin.x,pin.y);ctx.stroke();ctx.restore()
      }
      if(d>rim){
        if(selected)outer.unshift(pin)
        else outer.push(pin)
      }else pins.push(pin)
    }
    for(const p of players){
      if(p.self)continue
      const {x,y}=mapPoint(me,p,scale)
      if(Math.hypot(x,y)<70)circle(ctx,x,y,4.1,p.color,'#182e26',1.55)
    }
    for(const pin of [...pins,...rimPins(outer,rim,21,pins)])icon(pin)
    const north=mapPoint(me,{x:me.x,z:me.z-1},72)
    circle(ctx,north.x,north.y,6.6,'#182e2a')
    ctx.fillStyle='#fff7de';ctx.textAlign='center';ctx.font='bold 9px Arial'
    ctx.fillText('N',north.x,north.y+3)
    ctx.fillStyle='#fff9e9';ctx.strokeStyle='#19352c';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(6.8,7);ctx.lineTo(0,4);ctx.lineTo(-6.8,7);ctx.closePath()
    ctx.fill();ctx.stroke();ctx.restore()
  }
  return {update}
}
