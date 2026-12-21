import {height,clamp} from './world.js'
import {shop} from './shop-site.js'
import {dock} from './dock.js'
import {cabins} from './world.js'
import './minimap.css'

export function createMinimap({trees,getPlayers,getBoat,open}){
  const button=document.getElementById('minimap')
  const canvas=button.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false})
  const size=144,range=78,scale=size/range
  canvas.width=canvas.height=size
  button.onclick=open
  let last=0
  function dot(x,z,me,color,r=3){
    const px=size/2+(x-me.x)*scale,py=size/2+(z-me.z)*scale
    if(px<2||py<2||px>size-2||py>size-2)return
    ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2)
    ctx.fillStyle=color;ctx.fill()
    ctx.strokeStyle='#18352b';ctx.lineWidth=1.3;ctx.stroke()
  }
  function update(now){
    if(now-last<250)return
    last=now
    const players=getPlayers(),me=players[0]
    if(!me)return
    const image=ctx.createImageData(size,size)
    for(let j=0,n=0;j<size;j++)for(let i=0;i<size;i++,n++){
      const x=me.x+(i-size/2)/scale,z=me.z+(j-size/2)/scale
      const h=height(x,z),shade=clamp((height(x+.7,z+.7)-h)*11,-18,18)
      const water=h<0
      image.data[n*4]=water?68:clamp(106+shade,0,255)
      image.data[n*4+1]=water?135:clamp(128+shade,0,255)
      image.data[n*4+2]=water?151:clamp(77+shade,0,255)
      image.data[n*4+3]=255
    }
    ctx.putImageData(image,0,0)
    ctx.fillStyle='#17382a88'
    for(const t of trees){
      if(Math.abs(t.x-me.x)>range/2||Math.abs(t.z-me.z)>range/2)continue
      ctx.beginPath();ctx.arc(size/2+(t.x-me.x)*scale,size/2+(t.z-me.z)*scale,Math.max(1,t.h*.35),0,Math.PI*2);ctx.fill()
    }
    for(const [x,z] of cabins)dot(x,z,me,'#e8c790',2.6)
    dot(shop.x,shop.z,me,'#f7dc9c',3.5)
    dot(dock.x,dock.z,me,'#ffe9b0',2.5)
    const boat=getBoat();dot(boat.x,boat.z,me,'#f3d28a',2.8)
    for(const p of players.slice(1))dot(p.x,p.z,me,p.color,3.8)
    ctx.save();ctx.translate(size/2,size/2);ctx.rotate(-me.yaw)
    ctx.fillStyle='#fff6db';ctx.strokeStyle='#355047';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(6,7);ctx.lineTo(0,4);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore()
  }
  return {update}
}
