import * as THREE from 'three'
import {gameTable} from './world.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Work in pixels of the front artwork so both the moulding and the raised
// lenses line up with their painted counterparts at any viewing angle.
function metalCase(){
  const outline=new THREE.Shape()
  outline.moveTo(-945,232)
  outline.lineTo(945,232)
  outline.quadraticCurveTo(1000,232,1006,158)
  outline.quadraticCurveTo(1070,143,1070,54)
  outline.lineTo(1070,-54)
  outline.quadraticCurveTo(1070,-143,1006,-158)
  outline.quadraticCurveTo(1000,-232,945,-232)
  outline.lineTo(-945,-232)
  outline.quadraticCurveTo(-1000,-232,-1006,-158)
  outline.quadraticCurveTo(-1070,-143,-1070,-54)
  outline.lineTo(-1070,54)
  outline.quadraticCurveTo(-1070,143,-1006,158)
  outline.quadraticCurveTo(-1000,232,-945,232)
  const frame=new THREE.ExtrudeGeometry(outline,{depth:64,bevelThickness:6,bevelSize:6,bevelSegments:2})
  frame.translate(0,0,-32)
  const metal=new THREE.MeshStandardMaterial({color:0x984122,metalness:.45,roughness:.54})
  return new THREE.Mesh(frame,metal)
}

function bulbCenters(){
  // Trace a continuous clockwise circuit in the artwork's pixel coordinates.
  const top=[],bottom=[]
  for(let i=0;i<29;i++){
    top.push([168+i*65.66,165,i%3])
    bottom.push([176+i*65.32,556,i%3])
  }
  const left=[[113,223,0],[61,272,1],[53,342,2],[56,413,0],[86,471,1],[120,527,0]]
  const right=left.map(([x,y,color])=>[2172-x,y,color])
  return [...top,...right,...bottom.reverse(),...left.reverse()]
}

function marqueeFace(map,bulbs){
  const {width,height}=map.image
  const shapes=[new THREE.PlaneGeometry(width,height)]
  // Project each cap's portion of the texture onto a small faceted dome.
  const lens=new THREE.SphereGeometry(26,10,5,0,Math.PI*2,0,Math.PI/2)
  lens.rotateX(Math.PI/2).scale(1,1,.82)
  for(const [x,y] of bulbs){
    const cap=lens.clone().translate(x-width/2,height/2-y,0)
    const {position,uv}=cap.attributes
    for(let i=0;i<uv.count;i++){
      uv.setXY(i,.5+position.getX(i)/width,.5+position.getY(i)/height)
    }
    shapes.push(cap)
  }
  const geometry=mergeGeometries(shapes)
  const colors=new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3)
  geometry.setAttribute('color',colors.setUsage(THREE.DynamicDrawUsage))
  const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map,alphaTest:.35,vertexColors:true}))
  // Leave the flat lettering untouched. Only the raised lenses change brightness.
  const first=shapes[0].attributes.position.count*3
  const stride=lens.attributes.position.count*3
  function illuminate(i,brightness){
    const start=first+i*stride
    colors.array.fill(.04+brightness*1.5,start,start+stride)
  }
  return {face,illuminate}
}

function bulbGlow(map,bulbs){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')
  const halo=ctx.createRadialGradient(32,32,0,32,32,32)
  halo.addColorStop(0,'#ffffff')
  halo.addColorStop(.3,'#ffffff65')
  halo.addColorStop(1,'#ffffff00')
  ctx.fillStyle=halo
  ctx.fillRect(0,0,64,64)
  const points=[]
  const palette=[0xff4120,0x80ff49,0x26aaff].map(c=>new THREE.Color(c))
  for(const [x,y] of bulbs)points.push(x-map.image.width/2,map.image.height/2-y,24)
  const colors=new THREE.BufferAttribute(new Float32Array(points.length),3)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('color',colors.setUsage(THREE.DynamicDrawUsage))
  const material=new THREE.PointsMaterial({map:new THREE.CanvasTexture(canvas),vertexColors:true,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,size:.32})
  function illuminate(i,brightness){
    const tint=palette[bulbs[i][2]]
    colors.setXYZ(i,tint.r*brightness,tint.g*brightness,tint.b*brightness)
  }
  return {points:new THREE.Points(geometry,material),illuminate}
}

export function buildMarquee(table,map){
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=8
  map.image.alt='Aqua Archer'
  document.getElementById('game-title').replaceChildren(map.image)

  const bulbs=bulbCenters()
  const frame=metalCase()
  frame.scale.setScalar((gameTable.width+.24)/map.image.width)
  frame.position.set(0,2.45,-.34)
  const lenses=marqueeFace(map,bulbs)
  const glow=bulbGlow(map,bulbs)
  const front=lenses.face
  front.add(glow.points)
  front.position.z=40
  const back=front.clone()
  back.position.z=-40
  back.rotation.y=Math.PI
  frame.add(front,back)
  table.add(frame)
  // Hide the overhead sign only when it blocks the camera's view down the gangway.
  table.updateMatrixWorld()
  const bounds=new THREE.Box3().setFromObject(frame).expandByScalar(.3)
  const sight=new THREE.Ray(),hit=new THREE.Vector3()
  // Seven travelling groups of ten bulbs. Both faces share the color buffers.
  const chase=[1,1,1,.84,.47,.15,0,0,0,0]
  let lastStep=-1
  return (time,eye,player)=>{
    const distance=eye.distanceTo(table.position)
    sight.origin.copy(player)
    sight.origin.y+=.8
    sight.direction.subVectors(eye,sight.origin).normalize()
    frame.visible=!sight.intersectBox(bounds,hit) ||
      sight.origin.distanceToSquared(hit)>sight.origin.distanceToSquared(eye)
    if(!frame.visible)return
    glow.points.material.size=.56+Math.min(.7,distance*.012)
    const step=Math.floor(time/.125)
    if(step===lastStep)return
    lastStep=step
    for(let i=0;i<bulbs.length;i++){
      const brightness=chase[(step+bulbs.length-i)%chase.length]
      lenses.illuminate(i,brightness)
      glow.illuminate(i,brightness)
    }
    front.geometry.attributes.color.needsUpdate=true
    glow.points.geometry.attributes.color.needsUpdate=true
  }
}
