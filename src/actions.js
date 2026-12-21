import {Vector3} from 'three'
import {$} from './play.js'
import {floorHeight} from './world.js'
import './actions.css'

export function createActions({players,rabbit,camera,send,controls,getMe,avatarFor}){
  const button=$('actions-button'),menu=$('actions-menu'),options=$('kiss-options')
  const nearby=menu.querySelector('.actions-nearby'),prompt=$('kiss-prompt')
  const point=new Vector3(),nose=new Vector3(),effects=new Set()
  let next=0,invite,until=0,roster=''
  const local=id=>id===getMe()?.id ? rabbit : avatarFor(id)
  const free=()=>{
    const {x,z,air}=controls.pose()
    return !controls.rooted&&!controls.ride&&!air&&floorHeight(x,z)>.044
  }
  function close(){
    menu.hidden=options.hidden=true
    button.setAttribute('aria-expanded','false')
  }
  function notice(message,duration=2200,request){
    if(invite&&!request)return
    invite=request
    until=performance.now()+duration
    prompt.hidden=false
    prompt.firstElementChild.textContent=message
    $('kiss-accept').hidden=$('kiss-decline').hidden=!request
  }
  function dismiss(){invite=null;prompt.hidden=true}
  function reply(accept){
    if(!invite)return
    if(accept)controls.stop()
    send({type:'kiss-reply',token:invite.token,accept})
    dismiss()
  }
  $('kiss-accept').onclick=()=>reply(true)
  $('kiss-decline').onclick=()=>reply(false)
  button.onclick=()=>{
    if(!menu.hidden)return close()
    if(!free())return notice('Land on free ground to use actions.')
    controls.stop()
    menu.hidden=false
    button.setAttribute('aria-expanded','true')
  }
  document.addEventListener('pointerdown',e=>{
    if(!menu.hidden&&!menu.contains(e.target)&&!button.contains(e.target))close()
  })
  window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||menu.hidden)return
    e.stopPropagation()
    close()
    button.focus()
  },true)
  function perform(action,target){
    close()
    if(!free())return
    if(getMe()){
      if(send({type:'action',action,target})&&target)notice('Kiss request sent',2600)
    }else receive({action})
  }
  menu.onclick=e=>{
    const kind=e.target.closest('button')?.dataset.action
    if(!kind)return
    if(kind==='kiss'){
      refresh()
      if(!nearby.childElementCount)return perform('kiss')
      options.hidden=!options.hidden
    }else perform(kind==='blow'?'kiss':kind)
  }
  function refresh(){
    const origin=rabbit.root.position
    const near=[...players.values()].filter(p=>!p.self&&!p.trip&&!p.air&&!(p.vine?.until>Date.now())&&
      Math.hypot(p.x-origin.x,p.z-origin.z)<=3.2&&floorHeight(p.x,p.z)>.044)
    const ids=near.map(p=>p.id).join(',')
    if(ids===roster)return
    roster=ids
    nearby.replaceChildren(...near.map(p=>{
      const item=document.createElement('button')
      item.textContent='Kiss '+p.name
      item.onclick=()=>perform('kiss',p.id)
      return item
    }))
  }
  function receive(packet){
    const {action,id,target}=packet
    const a=local(id),b=target&&local(target)
    if(!a || (target&&!b))return
    if(packet.type==='kiss-declined')return notice('Kiss declined')
    if(packet.type==='kiss-invite'){
      close()
      return notice(players.get(id).name+' would like a kiss',packet.ttl,packet)
    }
    const start=performance.now()
    a.act(action,start,b)
    if(!b && action!=='kiss')return
    if(b){
      b.act(action,start,a,true)
      if(a===rabbit || b===rabbit)dismiss()
    }
    const el=document.createElement('div')
    el.className='action-heart'
    el.setAttribute('aria-hidden','true')
    el.innerHTML='<i>♥</i><i>♥</i><i>♥</i>'
    $('nameplates').append(el)
    effects.add({el,a,b,start})
  }
  function update(now){
    if(!menu.hidden&&now>next){
      next=now+250
      if(!free()||document.querySelector('dialog[open]'))close()
      else if(!options.hidden)refresh()
    }
    if(!prompt.hidden&&(now>=until || (invite&&!players.has(invite.id))))dismiss()
    for(const fx of effects){
      const {a,b,el,start}=fx
      if(now-start>1900||!a.kissing(start)||(b&&!b.kissing(start))){
        el.remove()
        effects.delete(fx)
        continue
      }
      a.nose.getWorldPosition(point)
      if(b)point.lerp(b.nose.getWorldPosition(nose),.5)
      point.y+=.14
      const far=point.distanceToSquared(camera.position)>42**2
      point.project(camera)
      el.hidden=far||Math.abs(point.z)>1||Math.abs(point.x)>1||Math.abs(point.y)>1
      if(!el.hidden)el.style.transform='translate3d('+((point.x+1)*innerWidth/2)+'px,'+((1-point.y)*innerHeight/2)+'px,0)'
    }
  }
  function clear(){
    dismiss()
    close()
    roster=''
    nearby.replaceChildren()
    for(const {el} of effects)el.remove()
    effects.clear()
  }
  return {receive,update,clear}
}
