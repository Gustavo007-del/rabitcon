import {asset} from './world.js'
import {sunClock} from './solar.js'
import {atCounter,capacity,durations,emptyRush,farm,lineUp,startRound,finished,finishTime,ripePlot,rushCommand,varieties} from './carrot-rush.js'
import './rush.css'

const carrot=color=>`<svg viewBox="0 0 32 32" aria-hidden="true">
  <path fill="#67a64a" d="M18 11C12 2 21 0 21 8C26-3 34 2 24 9C33 6 34 15 22 13Z"/>
  <path fill="${color}" d="M2 29Q7 11 14 9C20 7 26 14 23 19Q18 26 2 29Z"/>
  <path d="m11 13 4 3m2 3 3 2m-13-1 3 2" stroke="#71310e77"/>
</svg>`
const formatTime=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

export function createRush({controls,rabbit,send,drawFarm,camera}){
  const offline=location.protocol==='file:'
  const dialog=document.createElement('dialog')
  dialog.id='rush'
  dialog.setAttribute('aria-label','Carrot Rush')
  dialog.innerHTML=`
    <div class="rush-art"><img alt="Carrot Rush"></div>
    <section>
      <button class="rush-close" aria-label="Back to meadow">×</button>
      <div class="rush-eyebrow">North Shore Farm</div>
      <h2></h2>
      <p class="rush-intro"></p>
      <div class="rush-values">${varieties.map(v=>`<div>${carrot(v.color)}<span>${v.name}</span><b>+${v.points}</b></div>`).join('')}</div>
      <div class="rush-duration"><strong>Round time</strong>${durations.map(s=>`<button data-seconds="${s}">${s} sec</button>`).join('')}</div>
      <div class="rush-roster"><strong></strong><ol></ol></div>
      <details><summary>How to play</summary>
        <p>Your rabbit lines up during the countdown. Use WASD or the stick to steer, Shift or a full push to sprint. Run over carrots to pick them. They grow back in 7.5 seconds. Highest score wins. No jetpacks.</p>
      </details>
      <div class="rush-message" role="status"></div>
      <div class="rush-buttons"></div>
    </section>`
  document.getElementById('app').append(dialog)
  const find=selector=>dialog.querySelector(selector)
  const prompt=document.getElementById('play-rush')
  prompt.innerHTML=carrot('#ff9d45')+'<span>Play Carrot Rush</span><kbd>E</kbd>'
  const hud=document.createElement('div')
  hud.id='rush-hud'
  hud.hidden=true
  hud.innerHTML=`<div class="rush-bar">${carrot('#ff9d45')}<b></b><time></time><button>Leave</button></div>
    <div class="rush-rank"></div><div class="rush-count"></div><div class="rush-gain"></div>`
  document.getElementById('hud').append(hud)
  const clock=hud.querySelector('time'),count=hud.querySelector('.rush-count'),rank=hud.querySelector('.rush-rank')
  const gain=hud.querySelector('.rush-gain')
  const players=find('ol'),buttons=find('.rush-buttons'),note=find('.rush-message')
  const solo={id:'practice',name:'You'}
  let room=emptyRush(),practice,identity,pending=false,results,seconds=90
  let previousTick,previousScore,nextPick=0,viewKey,displayed
  const now=()=>practice?performance.now():sunClock.now()
  const myId=()=>practice?solo.id:identity
  const mine=round=>round.players.find(p=>p.id===myId())
  const sorted=round=>[...round.players].sort((a,b)=>b.score-a.score)
  const near=()=>!controls.ride && !controls.rooted && atCounter(controls.pose())
  const joined=()=>!finished(room,sunClock.now()) && room.players.some(p=>p.id===identity)

  function action(label,onclick,disabled=false){
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=onclick
    button.disabled=disabled||pending
    buttons.append(button)
  }
  function show(){
    if(!find('img').hasAttribute('src'))find('img').src=asset('/textures/carrot-rush.jpg')
    if(!dialog.open){
      controls.stop()
      dialog.showModal()
      find('details').open=false
      note.textContent=''
    }
    render()
  }
  function render(){
    const r=results || (finished(room,sunClock.now())?emptyRush():room)
    const active=!!r.start,waiting=!!r.players.length,member=mine(r),host=member && member===r.players[0]
    const locked=waiting && !host
    const practiceOnly=offline || !identity
    const scores=!!results
    find('h2').textContent=scores?'Harvest results':active?'Race underway':waiting?'Farm lobby':'Ready to race?'
    const rosterOrder=active?sorted(r):r.players
    find('.rush-intro').textContent=scores?(r.players.length===1?'You scored '+member.score+' points.':
      rosterOrder.filter(p=>p.score===rosterOrder[0].score).map(p=>p.name).join(' & ')+' finished first!'):
      active?'Join when this round finishes, or practise solo.':
      waiting?'All racers must be ready before the host can start.':
      'Race through the carrot rows and collect the most points before time runs out.'
    find('.rush-values').hidden=scores
    find('.rush-duration').hidden=scores
    for(const b of dialog.querySelectorAll('[data-seconds]')){
      const duration=+b.dataset.seconds
      b.disabled=!!locked||active||pending
      b.setAttribute('aria-pressed',String(duration===(waiting?r.seconds:seconds)))
      b.onclick=()=>{
        if(waiting)command({action:'duration',seconds:duration})
        else{seconds=duration;render()}
      }
    }
    const roster=find('.rush-roster')
    roster.hidden=!waiting
    roster.querySelector('strong').textContent=scores?'Final scores':'Rabbits  ·  '+r.players.length+' / '+capacity
    players.replaceChildren()
    for(const p of rosterOrder){
      const li=document.createElement('li'),status=document.createElement('b')
      li.textContent=p.name+(p.id===myId() && p.id!==solo.id?' (you)':'')+(!active && p===r.players[0]?' · Host':'')
      status.textContent=active?p.score+' pts':p.ready?'Ready':'Waiting'
      status.classList.toggle('ready',active||p.ready)
      li.append(status)
      players.append(li)
    }
    buttons.replaceChildren()
    if(scores){
      if(practice && Math.abs(rabbit.root.position.x-farm.x)<farm.halfWidth && Math.abs(rabbit.root.position.z-farm.z)<farm.halfDepth)action('Play again',replay)
      action('Back to meadow',close)
    }else if(member && !active){
      if(host && member.ready)action('Start race',()=>command({action:'start'}),r.players.length<2 || !r.players.every(p=>p.ready))
      action(member.ready?'Unready':'Ready up',()=>command({action:'ready'}))
      action('Leave lobby',close)
    }else{
      if(!practiceOnly && !active)action(waiting?'Join race':'Host race',()=>command({action:'join',seconds}),r.players.length>=capacity)
      action(practiceOnly?'Start solo practice':'Solo practice',startPractice)
    }
    find('details').hidden=scores
    if(!waiting && !scores)note.textContent=practiceOnly?'Solo practice  ·  Multiplayer available online':'2–8 rabbits online  ·  1 player in practice'
    else if(!scores && !active)note.textContent=waiting && r.players.length===1?'Waiting for another rabbit at the counter…':''
    else note.textContent=''
    viewKey=r.start
  }

  function command(msg){
    if(msg.action!=='pick')pending=true
    if(!send({type:'rush',...msg})){
      pending=false
      note.textContent='Reconnecting to the meadow…'
    }else if(dialog.open)for(const b of buttons.children)b.disabled=pending
  }
  function close(){
    if(!practice && (joined() || pending))command({action:'leave'})
    dialog.close()
    clearRace()
  }
  dialog.oncancel=e=>{e.preventDefault();close()}
  find('.rush-close').onclick=close
  function open(){
    if(!near() || !hud.hidden || dialog.open)return
    show()
  }
  prompt.onclick=open

  function startPractice(){
    const actor={...solo,...controls.pose()}
    if(!atCounter(actor))return
    const duration=room.players.length && !finished(room,sunClock.now())?room.seconds:seconds
    practice=startRound({...emptyRush(),seconds:duration,players:[solo]},performance.now())
    begin()
  }
  function replay(){
    practice=startRound(practice,performance.now())
    begin()
  }
  function begin(){
    results=null
    previousTick=displayed=null
    previousScore=nextPick=0
    dialog.close()
    controls.stop()
    const r=practice||room
    const pos=rabbit.root.position
    controls.face(pos.x,pos.z-1)
    controls.lineup=near() && r.start>now()?lineUp(r,myId()):null
    controls.lineupStamp=performance.now()
    controls.racing=true
    controls.counting=true
    hud.hidden=false
    prompt.hidden=true
  }
  function clearRace(){
    hud.hidden=true
    practice=results=null
    controls.racing=controls.counting=false
    controls.lineup=null
  }
  hud.querySelector('button').onclick=()=>{
    if(!practice)command({action:'leave'})
    clearRace()
  }
  function receive(r){
    const wasJoined=joined()
    if(!practice && !hud.hidden && room.start!==r.start && finished(room,now()))race(room,now())
    room=r
    pending=false
    if(practice)return
    if(results){
      if(results.start===r.start && mine(r)){results=r;render()}
      return
    }
    if(joined() && room.start){
      if(hud.hidden)begin()
    }else if(wasJoined && !joined()){
      clearRace()
      dialog.close()
    }else if(dialog.open)render()
  }
  function connect(packet){
    pending=false
    if(!packet){
      identity=null
      room=emptyRush()
      if(!practice){clearRace();dialog.close()}
      return
    }
    identity=packet.self.id
    receive(packet.rush||emptyRush())
    if(joined()&&!room.start&&!dialog.open)show()
  }
  function error(message){
    pending=false
    if(!dialog.open)return
    render()
    note.textContent=message
  }
  function race(r,t){
    const me=mine(r)
    if(!me)return clearRace()
    if(finished(r,t)){
      hud.hidden=true
      controls.racing=controls.counting=false
      results=r
      show()
      return
    }
    const remaining=Math.ceil((finishTime(r)-t)/1000)
    const tick=Math.max(-1,Math.ceil((r.start-t)/1000))
    controls.counting=tick>0
    if(!controls.counting)controls.lineup=null
    if(tick!==previousTick){
      previousTick=tick
      if(tick>=0)controls.sounds.countdown(!tick)
      count.textContent=tick<0?'':tick||'Go!'
      count.hidden=tick<0
    }
    const clockText=formatTime(Math.min(remaining,r.seconds))
    if(clock.textContent!==clockText)clock.textContent=clockText
    clock.classList.toggle('short',remaining<=10)
    if(displayed!==r){
      displayed=r
      hud.querySelector('b').textContent=me.score
      const order=sorted(r)
      rank.textContent=practice?'Solo practice':order.length>2
        ? 'Top score '+order[0].score+'  ·  You #'+(1+order.filter(p=>p.score>me.score).length)
        : order.map(p=>p.name+' '+p.score).join('   ·   ')
      if(me.score>previousScore){
        gain.textContent='+'+(me.score-previousScore)
        gain.animate([{opacity:1,translate:'0 0'},{opacity:0,translate:'0 -48px'}],{duration:700})
        controls.sounds.pickup(false)
      }
      previousScore=me.score
    }
    if(t<nextPick || tick>0)return
    const pose=controls.pose()
    const plot=ripePlot(r,pose,t)
    if(plot===-1)return
    const msg={action:'pick',plot,start:r.start}
    nextPick=t+180
    if(practice)practice=rushCommand(r,{...solo,...pose},msg,t,true).rush
    else command(msg)
  }
  function update(time){
    const t=now(),r=practice||room
    if(!hud.hidden)race(r,t)
    else if(dialog.open && !results && viewKey && finished(room,sunClock.now()))render()
    prompt.hidden=!hud.hidden || dialog.open || !near()
    drawFarm(camera,time,!hud.hidden?r:null,t,rabbit.root.position)
  }
  return {connect,receive,error,open,update,reset(){if(!hud.hidden)close()}}
}
