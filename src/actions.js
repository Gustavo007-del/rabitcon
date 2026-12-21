import {Vector3} from 'three'
import './actions.css'

export function createActions({players,rabbit,camera,send,getMe}){
  const button=document.getElementById('actions-button'),menu=document.getElementById('actions-menu')
  const nearby=menu.querySelector('.actions-nearby'),point=new Vector3()
  let next=0,effects=[]
  function close(){menu.hidden=true;button.setAttribute('aria-expanded','false')}
  function open(){
    if(menu.hidden){refresh();menu.hidden=false;button.setAttribute('aria-expanded','true')}
    else close()
  }
  button.onclick=open
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&e.target!==button)close()})
  for(const child of menu.querySelectorAll('[data-action]'))child.onclick=()=>{
    const action=child.dataset.action
    if(getMe())send({type:'action',action})
    else rabbit.act(action,performance.now()+1700)
    close()
  }
  function refresh(){
    const origin=rabbit.root.position
    const near=[...players.values()].filter(p=>!p.self&&!p.ride&&!p.aboard&&Math.hypot(p.x-origin.x,p.z-origin.z)<3.2)
    nearby.replaceChildren(...near.map(p=>{
      const item=document.createElement('button')
      item.textContent='♡ Kiss '+p.name
      item.onclick=()=>{if(getMe())send({type:'action',action:'kiss',target:p.id});close()}
      return item
    }))
  }
  function receive(packet){
    const until=performance.now()+1700
    if(packet.id===getMe()?.id)rabbit.act(packet.action,until)
    if(packet.action==='kiss'){
      const other=players.get(packet.target)
      if(other?.self)rabbit.act('kiss',until)
      const el=document.createElement('div')
      el.className='action-heart';el.textContent='♥'
      document.getElementById('nameplates').append(el)
      effects.push({el,a:packet.id,b:packet.target,until})
    }
  }
  function update(now){
    if(!menu.hidden&&now>next){next=now+250;refresh()}
    effects=effects.filter(effect=>{
      if(now>effect.until){effect.el.remove();return false}
      const a=players.get(effect.a),b=players.get(effect.b)
      if(!a||!b){effect.el.remove();return false}
      point.set((a.x+b.x)/2,(rabbit.root.position.y+.9),(a.z+b.z)/2).project(camera)
      effect.el.style.left=((point.x+1)*innerWidth/2)+'px'
      effect.el.style.top=((1-point.y)*innerHeight/2)+'px'
      return true
    })
  }
  function clear(){close();for(const effect of effects)effect.el.remove();effects=[]}
  return {receive,update,clear,close}
}
