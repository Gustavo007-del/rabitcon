// Shared world coordinates, collision bounds and round rules for browser,
// standalone practice and the authoritative meadow servers.
export const farm={x:57,z:-261,y:8.7,halfWidth:14,halfDepth:11,gate:2}
export const counter={x:farm.x-4.5,z:farm.z+farm.halfDepth}
export const capacity=8
export const durations=[45,90]
export function farmDistance(x,z){
  return Math.max(Math.abs(x-farm.x)-farm.halfWidth,Math.abs(z-farm.z)-farm.halfDepth)
}
export function farmBarrier(x,z){
  if(Math.abs(x-counter.x)<2.52 && Math.abs(z-counter.z)<.98)return 3.45
  if(Math.abs(farmDistance(x,z))<.36 &&
    (z<farm.z || Math.abs(x-farm.x)>farm.gate-.36))return 1.32
  return 0
}
export function atCounter({x,z,air}){
  return !air && Math.abs(x-counter.x)<=2.85 && z>=counter.z+.98 && z<=counter.z+3.85
}

export const plots=Array.from({length:54},(_,i)=>({
  x:farm.x+3*(i%9-4),z:farm.z+3*(Math.floor(i/9)-2.5)
}))
export const varieties=[
  {name:'Carrot',color:'#ff812e',points:1},
  {name:'Golden',color:'#ffce24',points:5},
  {name:'Crystal',color:'#74edff',points:10}
]
export function crop(round,i){
  const key=(i*17+round.seed+round.harvests[i]*29)%54
  return key<2?2:key<10?1:0
}
export function lineUp(round,id){
  const index=round.players.findIndex(p=>p.id===id)
  const edge=farm.z+farm.halfDepth
  // Spread racers over distinct rows, leaving the middle free for even groups.
  const lane=index-(round.players.length-1)/2
  const column=4+Math.sign(lane)*Math.ceil(Math.abs(lane))
  return [{x:farm.x,z:edge+1.55},{x:farm.x,z:edge-1.5},{x:plots[column].x,z:edge-1.5}]
}

export function startRound(round,now){
  return {...round,start:now+3000,seed:Math.floor(Math.random()*plots.length),
    players:round.players.map(p=>({...p,score:0})),harvests:plots.map(()=>0),readyAt:plots.map(()=>0)}
}
export const emptyRush=(rev=0)=>({rev,players:[],start:0,seconds:90})
export const finishTime=r=>r.start+r.seconds*1000
export const finished=(r,now)=>!!r.start && now>=finishTime(r)
export function ripePlot(round,player,now){
  if(player.air>.45 || !round.start || now<round.start || finished(round,now))return -1
  return plots.findIndex((p,i)=>now>=round.readyAt[i] && Math.hypot(player.x-p.x,player.z-p.z)<1.05)
}

// A round is a single versioned snapshot. Only successful commands replace it.
// No timers or writes are needed when a server is idle.
export function rushCommand(state,actor,command,now){
  const {action}=command
  const fail=error=>({error})
  const next=patch=>({type:'rush',rush:{...state,...patch,rev:state.rev+1}})
  const players=state.players
  const index=players.findIndex(p=>p.id===actor.id)
  const idle=finished(state,now)
  if(action==='leave'){
    if(index<0 || idle)return fail('Already left the field.')
    const rest=players.filter(p=>p.id!==actor.id)
    return next(rest.length?{players:rest}:emptyRush())
  }
  if(actor.aboard || actor.ride?.until>now || actor.vine?.until>now || actor.boosting)
    return fail('Return to the ground first.')
  if(action==='pick'){
    const i=command.plot
    if(index<0 || !Number.isInteger(i) || !plots[i] || command.start!==state.start ||
       ripePlot(state,actor,now)!==i)return fail('Missed that carrot.')
    const points=varieties[crop(state,i)].points
    const readyAt=state.readyAt.slice(),harvests=state.harvests.slice()
    readyAt[i]=now+7500
    harvests[i]++
    return next({readyAt,harvests,players:players.map((p,k)=>k===index?{...p,score:p.score+points}:p)})
  }
  if(!atCounter(actor))return fail('Stand in front of the farm counter.')
  if(action==='join'){
    if(state.start && !idle)return fail('A race is underway.')
    const lobby=idle?emptyRush():state
    if(!idle && index>=0)return fail('Already on the roster.')
    if(lobby.players.length>=capacity)return fail('The field is full.')
    const seconds=!lobby.players.length && durations.includes(command.seconds)?command.seconds:lobby.seconds
    return next({...lobby,seconds,players:[...lobby.players,{id:actor.id,name:actor.name,score:0,ready:false}]})
  }
  if(state.start || index<0)return fail('Join a lobby first.')
  if(action==='ready')return next({players:players.map((p,k)=>k===index?{...p,ready:!p.ready}:p)})
  if(index!==0)return fail('Only the host can do that.')
  if(action==='duration' && durations.includes(command.seconds))
    return next({seconds:command.seconds,players:players.map(p=>({...p,ready:false}))})
  if(action!=='start')return fail('Unknown game action.')
  if(players.length<2)return fail('Waiting for another rabbit.')
  if(!players.every(p=>p.ready))return fail('Wait for everyone to be ready.')
  return next(startRound(state,now))
}
