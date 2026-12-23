import './bag.css'
import {$} from './play.js'
import {asset} from './world.js'
import {createFinds} from './finds.js'
import {available,bagState,changeBag,inReach,items,maxHealth,sites} from './collectibles.js'

const icons={
  heart:'<path fill="url(#ruby)" stroke="#ffdeaf" stroke-width="1.6" d="M32 56C24 50 5 36 5 22a14.5 14.5 0 0 1 27-7 14.5 14.5 0 0 1 27 7c0 14-19 28-27 34Z"/><path fill="#ffbac0" d="M10 24Q15 2 29 17Q18 13 10 24"/><path fill="white" d="M13 20q1-7 7-7l-3 5Z"/><path fill="#990e36" opacity=".45" d="M12 36Q33 58 56 31L32 54Z"/>',
  carrot:'<path fill="#9cdb65" d="M38 25C33 7 44 1 45 5Q50 10 42 23C51 4 64 8 59 15L46 24Q65 16 60 28Q54 34 39 29Z"/><path fill="#448e51" d="M37 25L44 13L41 24L56 13L45 25L58 24L42 29Z"/><path fill="#ff963d" d="M5 57Q13 33 28 20C38 12 55 29 46 38Q28 53 8 59Z"/><path fill="#e5561a" d="M44 24Q42 39 6 58Q31 54 47 37Q51 31 44 24ZM24 25l8 6-5-9ZM15 38l6 4-4-7Z"/><path fill="#ffd982" d="M9 51Q16 28 34 20Q22 30 9 51"/>',
  coin:'<circle cx="32" cy="32" r="27" fill="#df8524" stroke="#ffec9f" stroke-width="2"/><circle cx="30" cy="30" r="24" fill="#ffdb6b"/><circle cx="30" cy="30" r="19" fill="#ffb732" stroke="#dc8717" stroke-width="2"/><path fill="#fffaad" d="M30 13L36 25L46 30L35 35L30 47L25 35L14 30L25 25Z"/>',
  crystal:'<path fill="#42d1ea" d="M31 3L52 20L54 35L31 61L10 35L12 20Z"/><path fill="#c5fdfc" d="M31 3L24 20H12ZM24 20H41L31 3Z"/><path fill="#2294c3" d="M10 35H54L31 61ZM41 20H52L54 35L41 33Z"/><path fill="#88ffff" d="M24 20L41 20L39 35L31 61L25 35Z"/><path fill="#fec968" d="M9 30L32 34L55 30V36L31 39L9 36Z"/><path fill="#fff7c2" d="M31 28L37 36L31 44L25 36Z"/>'
}
function artwork(kind){
  if(kind==='jetpack')return '<img alt="" src="'+asset('/jetpack.svg')+'">'
  return '<svg aria-hidden="true" viewBox="0 0 64 64">'+icons[kind]+'</svg>'
}
const compass='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 3-6.7 18-3.1-8.2L3 9.7Z"/></svg>'

export function createBag({scene,camera,rabbit,controls,gate,store,send,map}){
  const solo=location.protocol==='file:',dialog=$('bag'),health=$('health'),button=$('open-bag')
  const wallet=dialog.querySelector('.bag-wallet'),notice=$('find-notice'),note=$('bag-note')
  const finds=createFinds(scene,camera)
  const cards=new Map()
  let state=bagState(store.profile()),linked=solo,pending,offset=0,next=0,retry=0,hide,lastThorns
  const now=()=>Date.now()+offset
  const distance=p=>Math.hypot(rabbit.root.position.x-p.x,rabbit.root.position.z-p.z)
  function nearest(kind){
    const time=now()
    return sites.filter(p=>p.kind===kind&&available(state,p,time)).sort((a,b)=>distance(a)-distance(b))[0]
  }
  function tell(message,kind){
    if(dialog.open){note.textContent=message;return}
    clearTimeout(hide)
    notice.style.setProperty('--accent',items[kind]?.color??'#ffe4af')
    notice.textContent=message
    notice.hidden=false
    hide=setTimeout(()=>notice.hidden=true,2400)
  }
  function track(kind){
    if(map.destination()?.kind===kind){
      map.track(null)
      return render()
    }
    const site=nearest(kind)
    if(!site)return render()
    map.track({...site,name:items[kind].name})
    dialog.close()
  }
  wallet.innerHTML=artwork('coin')+'<b></b>'
  for(const kind of ['heart','carrot','crystal','coin','jetpack']){
    const item=items[kind],card=document.createElement('section')
    card.className='bag-item '+kind
    card.style.setProperty('--accent',item.color)
    card.innerHTML='<div class="bag-art">'+artwork(kind)+'</div><div class="bag-copy"><b>'+item.name+
      '</b><small></small></div><strong></strong><div class="bag-actions"><button class="track">'+compass+
      '<span></span></button><button class="use"></button></div>'
    $('bag-items').append(card)
    const use=card.querySelector('.use'),find=card.querySelector('.track')
    use.onclick=()=>request('use',kind)
    find.onclick=()=>track(kind)
    cards.set(kind,{use,find,amount:card.querySelector('strong'),detail:card.querySelector('small')})
  }
  function render(){
    const profile=store.profile()
    state=bagState(profile)
    const guide=map.destination()
    if(guide?.kind&&!available(state,guide,now()))map.track(null)
    health.setAttribute('aria-valuenow',state.health)
    health.querySelector('strong').textContent=state.health
    health.style.setProperty('--hp',state.health+'%')
    health.classList.toggle('low',state.health<=30)
    if(!dialog.open)return
    wallet.lastElementChild.textContent=profile?.balance??0
    dialog.querySelector('.bag-info strong').textContent=state.health+' / '+maxHealth+' HP'
    for(const [kind,{use,find,amount,detail}] of cards){
      const item=items[kind],count=state.counts[kind]||0,owned=kind==='jetpack'&&state.jetpack
      const tracking=map.destination()?.kind===kind,site=nearest(kind)
      const full=item.heal&&state.health===maxHealth
      amount.textContent=owned?'Owned':['jetpack','coin'].includes(kind)?'':'×'+count
      detail.textContent=item.heal?'+'+item.heal+' HP':kind==='coin'?'+'+item.value+' to wallet':
        kind==='crystal'?item.value+' coins each':owned?'Hold jump to fly':'Permanent flight gear'
      use.hidden=!count
      use.disabled=!!pending||!!full
      use.textContent=full?'Full HP':item.heal?'Use':'Trade'
      use.ariaLabel=use.textContent+' · '+item.name
      find.hidden=owned
      find.disabled=!site
      find.setAttribute('aria-pressed',String(tracking))
      find.querySelector('span').textContent=tracking?'Stop':site?'Find · '+Math.round(distance(site))+' m':'Refilling'
      find.ariaLabel=(tracking?'Stop tracking ':'Find ')+item.name
    }
  }
  function receive({player,error,message,kind,now:clock}){
    if(clock)offset=clock-Date.now()
    const request=pending
    pending=null
    if(player){
      if(solo)store.saveSolo(player)
      else gate.setProfile(player)
      if(kind==='jetpack'||state.jetpack!==player.unlockedItems.includes('jetpack'))store.sync()
    }
    if(error)retry=performance.now()+1200
    else{
      if(request?.action==='collect'){
        finds.collect(request.id)
        if(kind==='briar')lastThorns=request.id
        if(kind!=='briar'&&!dialog.open)button.querySelector('i').hidden=false
      }
      controls.sounds.pickup(kind==='briar')
    }
    next=0
    render()
    if(error!=='Move closer to collect')tell(error||message,kind)
  }
  function request(action,id){
    if(!linked||pending)return
    pending={action,id}
    if(solo)return receive(changeBag(store.profile(),action,id,now()))
    if(!send({type:'bag',action,id})){
      pending=null
      return tell('Reconnecting to the meadow')
    }
    if(dialog.open)render()
  }
  function toggle(){
    if(dialog.open)return dialog.close()
    if(document.querySelector('dialog[open]'))return
    if(!linked)return tell('Bag available when reconnected')
    controls.stop()
    button.querySelector('i').hidden=notice.hidden=true
    note.textContent='Tap Find to mark the minimap. Pink thorns cost 15 HP.'
    dialog.showModal()
    render()
  }
  button.onclick=toggle
  dialog.querySelector('.circle').onclick=()=>dialog.close()
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
  })
  function connect(packet){
    if(!packet&&dialog.open)dialog.close()
    linked=solo||!!packet
    pending=null
    if(packet?.now)offset=packet.now-Date.now()
    if(packet?.profile)gate.setProfile(packet.profile)
    next=retry=0
    render()
  }
  function update(time,resetting){
    const pos=rabbit.root.position,stamp=performance.now()
    if(linked&&stamp>=next){
      next=stamp+85
      const near=finds.refresh(pos,state,now())
      // Never drain an idle rabbit when a patch grows back under it.
      if(lastThorns&&!inReach(lastThorns,pos,.4))lastThorns=null
      if(near.length&&!pending&&!resetting&&stamp>retry&&!controls.rooted&&!controls.ride&&!document.querySelector('dialog[open]')){
        const site=near.find(p=>p.id!==lastThorns&&inReach(p.id,pos))
        if(site&&!controls.pose().air)request('collect',site.id)
      }
    }
    finds.draw(linked?pos:null,time)
  }
  return {toggle,dialog,connect,receive,update,refresh:render}
}
