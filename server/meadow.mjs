import { randomBytes, randomInt } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { walkable, canMove, spawn, prepareTerrain } from './terrain.mjs'
import { setVoice, signal, sameCall, voiceEvent } from './voice.mjs'
import { sharedRoom } from './cluster.mjs'
import { castVine, bindVine } from './vines.mjs'
import {changeDoor,crossesWall} from './doors.mjs'
import {farm,atCounter,emptyRush,finished,rushCommand} from '../src/carrot-rush.js'
import {inReach} from '../src/collectibles.js'
import {board,reserve,interruptRide} from './zipline.mjs'
import {abandonBoat,boatCommand,moored,overHull} from '../src/boat-motion.js'
import {cabins,nearDoor,cabinAt,floorHeight,swimFloor,swimSpeed} from '../src/world.js'
import {clearance,cruiseSpeed,landingSpot,lift} from '../src/flight.js'

const colors = ['#f9d187', '#b1dece', '#f9bba5', '#adcfef', '#eee2a2', '#d8b8df', '#cee19f', '#efb8c8']
const maxPlayers = 64
const sessionLifetime = 90000
const startPose = { yaw: -1.18, speed: 0, air: 0 }

function makePlayer(online, {id,name,username,gender,unlockedItems=[]}) {
  const inUse = new Set([...online.values()].map(peer => peer.player.color))
  const unused = colors.filter(color => !inUse.has(color))
  const palette = unused.length ? unused : colors
  const color = gender==='female' ? '#f6bdd5' : palette[randomInt(palette.length)]
  return { id, name, username, gender, color, jetpack:unlockedItems.includes('jetpack'), ...spawn(online), ...startPose, voice: false }
}

function pose({ player: { id, x, z, yaw, speed, air, jetpack, boosting, deploy } }) {
  // Millimetre precision keeps movement batches small without quantizing the
  // coordinates used for server-side terrain checks and reconnects.
  const round = value => Math.round(value * 1000) / 1000
  return { id, x: round(x), z: round(z), yaw: round(yaw), speed: round(speed), air: round(air),
    ...(jetpack && {boosting:!!boosting && air>0,deploy:deploy||0}) }
}

function bucket(capacity, perSecond) {
  let last = performance.now(), balance = capacity
  return (amount = 1) => {
    const now = performance.now()
    balance = Math.min(capacity, balance + (now - last) * perSecond / 1000)
    last = now
    if (amount > balance) return false
    balance -= amount
    return true
  }
}

function send(socket, data) {
  if (socket.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 256 * 1024) return socket.terminate()
  socket.send(JSON.stringify(data))
}

function sameOrigin({ headers }) {
  if (headers.origin === undefined) return true // Native WebSocket clients
  try {
    const origin = new URL(headers.origin)
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === headers.host?.toLowerCase()
  } catch {
    return false
  }
}

function cleanText(value) {
  if (typeof value !== 'string') return ''
  const text = value.toWellFormed().replace(/\r\n?/g,'\n').replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]/gu, c=>c==='\n'?c:' ').trim()
  return text.length <= 180 && /[^\s\p{Cf}]/u.test(text) ? text : ''
}

export function attachMeadow(httpServer, { heartbeatMs = 7000, resumeMs = sessionLifetime, databaseUrl, authenticate, updateBag, room='meadow' } = {}) {
  prepareTerrain()
  const wss = new WebSocketServer({
    noServer: true, perMessageDeflate: false, maxPayload: 24 * 1024, maxFragments: 128, closeTimeout: 2000
  })
  const online = new Map(), sessions = new Map(), changes = new Set()
  const remote = new Map()
  const invitations = new Map()
  const guest = id => (online.get(id)||remote.get(id))?.player
  function forgetInvitations(id){
    invitations.delete(id)
    for(const [to,invite] of invitations)if(invite.id===id)invitations.delete(to)
  }
  function available(p){
    return p && !p.air && !p.aboard && !(p.ride?.until>Date.now() || p.vine?.until>Date.now()) && walkable(p.x,p.z,doors)
  }
  function together(a,b){
    if(!available(a)||!available(b)||a.id===b.id||Math.hypot(b.x-a.x,b.z-a.z)>3.2)return false
    if(crossesWall(a,b.x,b.z,doors))return false
    for(let i=1;i<8;i++)if(!walkable(a.x+(b.x-a.x)*i/8,a.z+(b.z-a.z)*i/8,doors))return false
    return true
  }
  function actionEvent(event){
    if(shared)shared.publish(event)
    receive(event)
  }
  const doors=[]
  let boat=moored(),rush=emptyRush()
  function race(peer,msg){
    const reply=event=>{
      if(event.error){
        if(peer.socket && msg.action!=='leave')send(peer.socket,{type:'rush-error',message:event.error})
      }else if(!shared)receive(event)
    }
    if(shared)shared.rushAction(peer,msg).then(reply,()=>peer.socket?.close(1012))
    else reply(rushCommand(rush,peer.player,msg,Date.now()))
  }
  const shared = databaseUrl && sharedRoom({databaseUrl,room,receive,failed(){
    remote.clear()
    for(const socket of wss.clients) socket.close(1012,'Rejoining meadow')
  }})

  function receive(event) {
    if(event.type==='rush'){
      if(event.rush.rev<=rush.rev)return
      rush=event.rush
      return broadcast(event)
    }
    if(event.type==='kiss-invite'){
      const to=online.get(event.target)
      if(!to || !together(guest(event.id),to.player))return
      const pending=invitations.get(event.target)
      if(pending?.until>Date.now())return
      invitations.set(event.target,event)
      return send(to.socket,{...event,ttl:event.until-Date.now()})
    }
    if(event.type==='kiss-declined'){
      const to=online.get(event.target)
      if(to)send(to.socket,event)
      return
    }
    if(event.type==='action' && event.action==='kiss' && event.target){
      forgetInvitations(event.id)
      forgetInvitations(event.target)
    }
    if(event.type==='boat'){
      if(event.boat.rev<=boat.rev)return
      boat=event.boat
      const peer=online.get(event.id)||remote.get(event.id)
      if(peer && event.action!=='steer' && event.action!=='call'){
        changes.delete(peer)
        if(event.exit)delete peer.player.aboard
        else peer.player.aboard=true
        Object.assign(peer.player,{speed:0,air:0},event.exit)
      }
      return broadcast({...event,now:Date.now()})
    }
    if(event.type==='zipline'){
      const peer=online.get(event.id)||remote.get(event.id)
      if(!peer)return
      changes.delete(peer)
      reserve(peer.player,event.ride)
      return broadcast({...event,now:Date.now()})
    }
    if(event.type==='door'){
      if(doors[event.cabin]?.at>=event.at)return
      doors[event.cabin]=event
      return broadcast(event)
    }
    if(event.type==='jetpack'){
      const peer=online.get(event.id)||remote.get(event.id)
      if(peer)peer.player.jetpack=event.owned
      return broadcast(event)
    }
    if(event.type==='vine'){
      const target=online.get(event.id) || remote.get(event.id)
      const actor=online.get(event.vine.by) || remote.get(event.vine.by)
      if(actor)actor.player.vineReady=event.ready
      if(!target)return
      changes.delete(target)
      bindVine(target.player,event.vine)
      return broadcast({...event,now:Date.now()})
    }
    if(event.type === 'claim') {
      const {player,rotated,replacing} = event
      const old = online.get(player.id)
      if(old) {
        changes.delete(old)
        online.delete(player.id)
        const previous = old.socket
        old.socket = null
        // Allow the replacement welcome to reach the browser before closing.
        setTimeout(()=>previous.close(4001,'Reconnected'),rotated ? 2000 : 0).unref()
      }
      remote.set(player.id,{player})
      if(rotated) return
      if(replacing) broadcast({type:'leave',id:player.id})
      return broadcast({type:'join',player})
    }
    if(event.type === 'signal') {
      const {to,scope,...packet}=event
      const target=online.get(to)
      if(sameCall(target?.player.voice,scope)) send(target.socket,packet)
      return
    }
    if(event.type === 'leave'){
      forgetInvitations(event.id)
      remote.delete(event.id)
    }
    if(event.type === 'moves') for(const pose of event.players) {
      const p=remote.get(pose.id)
      if(p) Object.assign(p.player,pose)
    }
    broadcast(event)
  }
  function upgrade(request, socket, head) {
    const path = request.url.split('?')[0]
    if (path !== '/meadow' && path !== '/api/meadow') return
    if (!sameOrigin(request)) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    if (wss.clients.size >= maxPlayers + 16) return socket.end('HTTP/1.1 503 Busy\r\nConnection: close\r\n\r\n')
    wss.handleUpgrade(request, socket, head, ws => wss.emit('connection', ws, authenticate(request)))
  }
  httpServer.on('upgrade', upgrade)

  function broadcast(event, except) {
    for (const peer of online.values()) {
      if(peer===except || (event.members && !event.members.includes(peer.player.id))) continue
      send(peer.socket,event)
    }
  }

  // Private audiences are fixed sets of authenticated players. An invalid or
  // offline recipient must never turn a private send into a public message.
  function audience(members,id) {
    if(members===undefined)return true
    if(!Array.isArray(members)||members.length<2||members.length>8||
       !members.includes(id)||new Set(members).size!==members.length||
       members.some(key=>!online.has(key)&&!remote.has(key)))return null
    return members.slice().sort()
  }
  function roster(players,id) {
    return players.map(p=>Array.isArray(p.voice)&&!p.voice.includes(id)?{...p,voice:false}:p)
  }

  function remove(peer) {
    if (!peer?.socket) return
    const { id } = peer.player
    peer.socket = null
    peer.expires = Date.now() + resumeMs
    interruptRide(peer.player)
    Object.assign(peer.player, { speed: 0, air: 0, voice: false })
    delete peer.player.boosting
    delete peer.player.deploy
    changes.delete(peer)
    online.delete(id)
    forgetInvitations(id)
    broadcast({ type: 'leave', id })
    if(shared) {
      shared.leave(peer)
      if(!online.size) {
        shared.pause()
        remote.clear()
      }
      return
    }
    if(rush.players.some(p=>p.id===id))race(peer,{action:'leave'})
    const released=abandonBoat(boat,[id])
    if(released)receive(released)
    delete peer.player.aboard
    // Keep a bounded set of resumable identities in disconnection order.
    sessions.delete(peer.token)
    sessions.set(peer.token, peer)
    if (sessions.size > 512) {
      for (const [token, saved] of sessions) {
        if (!saved.socket) {
          sessions.delete(token)
          break
        }
      }
    }
  }

  wss.on('connection', (socket,session) => {
    let identity,check,expires
    async function authorize(){
      const account=await session()
      if(socket.readyState!==WebSocket.OPEN)return false
      if(!account || (identity && identity.id!==account.profile.id)) {
        socket.close(4401,'Sign in again')
        return false
      }
      identity=account.profile
      expires=account.expires
      clearTimeout(check)
      check=setTimeout(()=>authorize().catch(()=>socket.close(1012)),Math.max(1,Math.min(expires-Date.now(),30000)))
      check.unref()
      return true
    }
    let peer, joining = false, renew
    const frames = bucket(240, 75), invalid = bucket(6, .5), allowVine=bucket(2,1),allowAction=bucket(2,.7)
    let casting=false
    const allowDoor=bucket(2,1.6)
    const allowRide=bucket(2,.5),allowEquip=bucket(2,.5)
    const allowRush=bucket(12,8)
    const allowBag=bucket(5,2)
    let savingBag=false
    const allowBoat=bucket(4,1.5),allowSteer=bucket(4,9)
    let steering=false
    let boarding=false
    const reply = event => send(socket, event)
    const error = message => reply({ type: 'error', message })
    const helloTimeout = setTimeout(() => socket.close(1008, 'Hello required'), 10000)
    socket.alive = true
    socket.on('pong', () => { socket.alive = true })
    function leave() {
      clearTimeout(helloTimeout)
      clearTimeout(renew)
      clearTimeout(check)
      if (peer?.socket === socket) remove(peer)
    }
    socket.on('close', leave)
    socket.on('error', leave)

    async function joinShared(token, rotate) {
      joining = true
      const result = await shared.join(token,rotate,makePlayer,maxPlayers,identity)
      if(result.occupied) {
        if(!online.size) shared.pause()
        return socket.close(4409,"Already playing")
      }
      clearTimeout(helloTimeout)
      if(result.full || result.rejected) {
        if(!online.size) shared.pause()
        if(result.full) error('The meadow is full. Try again shortly.')
        return socket.close(result.full ? 1013 : 4002, result.full ? 'Meadow full' : 'Session expired')
      }
      const {player,owner,claim,resumed,rotated,players}=result
      if(!rotated){
        delete player.boosting
        delete player.deploy
      }
      const ownsJetpack=identity.unlockedItems?.includes('jetpack')||false
      const updateJetpack=player.jetpack!==ownsJetpack
      player.jetpack=ownsJetpack
      receive(claim)
      remote.clear()
      for(const p of players) if(!online.has(p.id)) remote.set(p.id,{player:p})
      peer = {
        player,owner,socket,distance:bucket(4,9.5),lastMove:performance.now(),
        allowChat:bucket(5,1),allowVoice:bucket(6,1),allowSignal:bucket(180,45),allowReset:bucket(3,1)
      }
      if(rotated&&player.jetpack&&player.air>0)peer.flightLevel=floorHeight(player.x,player.z)+Math.max(lift,player.air)
      online.set(player.id,peer)
      if(updateJetpack)shared.jetpack(peer,ownsJetpack).then(event=>{if(event)receive(event)},()=>socket.close(1012,'Rejoining meadow'))
      if(socket.readyState !== WebSocket.OPEN) return leave()
      for(const state of result.doors)if(!(doors[state.cabin]?.at>state.at))doors[state.cabin]=state
      if(result.rush.rev>rush.rev)rush=result.rush
      if(result.boat.rev>boat.rev)boat=result.boat
      reply({type:'welcome',self:player,profile:identity,rush,players:roster(players,player.id),boat,doors:doors.filter(Boolean),token:result.token,resumed,rotated,now:Date.now()})
      renew=setTimeout(()=>reply({type:'rotate'}),270000)
      renew.unref()
    }

    function hello(token) {
      clearTimeout(helloTimeout)
      const current=online.get(identity.id)
      if(current && current.token!==token) return socket.close(4409,'Already playing')
      const saved = [...sessions.values()].find(p=>p.player.id===identity.id)
      if(saved && saved.token!==token) {
        sessions.delete(saved.token)
        saved.token=randomBytes(24).toString('base64url')
      }
      const resumed = Boolean(saved && (saved.socket || saved.expires > Date.now()))
      if (saved?.socket) {
        // A reconnect can arrive before a dead connection has timed out.
        saved.socket.close(4001, 'Reconnected')
        remove(saved)
      }
      if (online.size >= maxPlayers) {
        error('The meadow is full. Try again shortly.')
        return socket.close(1013, 'Meadow full')
      }
      const player = resumed ? saved.player : makePlayer(online, identity)
      player.jetpack=identity.unlockedItems?.includes('jetpack')||false
      delete player.vine
      delete player.ride
      if (resumed) Object.assign(player, spawn(online, player))
      const players = [...online.values()].map(p => p.player)
      peer = resumed ? saved : {
        player, token: randomBytes(24).toString('base64url'),
        allowChat: bucket(5, 1), allowVoice: bucket(6, 1), allowSignal: bucket(180, 45), allowReset: bucket(3, 1)
      }
      peer.socket = socket
      peer.distance = bucket(4, 9.5)
      peer.flightLevel=null
      peer.lastMove = performance.now()
      sessions.set(peer.token, peer)
      online.set(player.id, peer)
      reply({ type: 'welcome', self: player, profile:identity, rush, players:roster(players,player.id), boat,doors:doors.filter(Boolean), token: peer.token, resumed, now:Date.now() })
      broadcast({ type: 'join', player }, peer)
    }

    function malformed() {
      if (!invalid()) return socket.close(1008, 'Invalid messages')
      error('Invalid message.')
    }

    socket.on('message', (raw, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (!frames()) return socket.close(1008, 'Too many messages')
      if (binary) return socket.close(1003, 'Text messages only')
      let msg
      try { msg = JSON.parse(raw.toString()) } catch { return malformed() }
      if (!msg || typeof msg.type !== 'string') return malformed()
      if (!peer) {
        if(joining || msg.type !== 'hello') return malformed()
        joining=true
        return authorize().then(ok=>{
          if(!ok || socket.readyState!==WebSocket.OPEN) return
          if(shared) return joinShared(msg.token,msg.rotate === true)
          hello(msg.token)
        }).catch(()=>socket.close(1012,'Please reconnect'))
      }
      if (peer.socket !== socket) return
      if(Date.now()>=expires) return socket.close(4401,"Sign in again")
      const { player } = peer
      if((boarding||player.aboard||player.ride?.until>Date.now()) &&
        ['move','reset','door','vine','zipline'].includes(msg.type))return
      switch (msg.type) {
        case 'leave':
          leave()
          return socket.close(1000, 'Left meadow')
        case 'rush':
          if(!allowRush())return reply({type:'rush-error',message:'Slow down for a moment.'})
          return race(peer,msg)
        case 'ping': return reply({ type: 'pong', now:Date.now() })
        case 'boat': {
          const helm=msg.action==='steer'
          const reject=message=>reply({type:'boat-error',message})
          if(boarding)return
          if(helm){
            if(boat.seats[0]!==player.id)return reject('Only the driver can steer')
            if(steering || !allowSteer())return
          }else if(!allowBoat())return reject('Wait a moment')
          const request={action:msg.action,gas:msg.gas,steer:msg.steer}
          const done=event=>{
            if(helm)steering=false
            else boarding=false
            if(!event)return
            if(event.error)return reject(event.error)
            receive(event)
          }
          const local=boatCommand(boat,player,request,Date.now(),walkable)
          if(!shared || local.error)return done(local)
          if(helm)steering=true
          else boarding=true
          const result=helm?shared.steer(peer,boat,request):shared.boatAction(peer,request)
          result.then(done,()=>socket.close(1012,'Rejoining meadow'))
          return
        }
        case 'zipline': {
          const done=event=>{
            boarding=false
            if(event.error)return reply({type:'zipline-error',message:event.error})
            receive(event)
          }
          if(!allowRide())return done({error:'Wait a moment before boarding'})
          const local=board(player,[...online.values()].map(p=>p.player))
          if(local.error || !shared)return done(local)
          boarding=true
          shared.zipline(peer).then(done,()=>socket.close(1012,'Rejoining meadow'))
          return
        }
        case 'door': {
          const {cabin,open}=msg
          if(!allowDoor())return
          const done=event=>event.error ? reply({type:'door-error',message:event.error}) : receive(event)
          if(peer.flightLevel!=null||!Number.isInteger(cabin)||!cabins[cabin]||typeof open!=='boolean'||!nearDoor(cabin,player.x,player.z))
            return done({error:'Move closer to the door'})
          if(shared){
            shared.door(peer,cabin,open).then(done,()=>socket.close(1012,'Rejoining meadow'))
            return
          }
          return done(changeDoor(player,[...online.values()].map(p=>p.player),cabin,open,doors[cabin]))
        }
        case 'vine': {
          if(casting || !allowVine())return
          const reject=message=>reply({type:'vine-error',message})
          if(msg.target===player.id||(!online.has(msg.target)&&!remote.has(msg.target)))
            return reject('Choose another rabbit nearby.')
          if(player.vineReady>Date.now() || player.vine?.until>Date.now())return reject('Your vines are resting.')
          if(!shared){
            const event=castVine(player,online.get(msg.target)?.player,doors)
            return event.error ? reject(event.error) : receive(event)
          }
          casting=true
          shared.vine(peer,msg.target,doors).then(event=>{
            casting=false
            if(event.error)return reject(event.error)
            receive(event)
          },()=>socket.close(1012,'Rejoining meadow'))
          return
        }
        case 'kiss-reply': {
          const invite=invitations.get(player.id)
          if(!invite || invite.token!==msg.token)return
          invitations.delete(player.id)
          const other=guest(invite.id)
          if(invite.until<=Date.now() || !other)return
          if(msg.accept!==true)return actionEvent({type:'kiss-declined',target:other.id,id:player.id})
          if(boarding || !together(other,player))return error('Stand together on open ground to kiss.')
          return actionEvent({type:'action',action:'kiss',id:other.id,target:player.id,at:Date.now()})
        }
        case 'action': {
          if(!allowAction() || boarding || !available(player))return
          if(!['wave','bow','kiss'].includes(msg.action))return malformed()
          if(msg.action==='kiss' && msg.target!==undefined){
            const target=guest(msg.target)
            if(!together(player,target))return error('Stand together on open ground to kiss.')
            return actionEvent({type:'kiss-invite',id:player.id,target:target.id,
              token:randomBytes(12).toString('hex'),until:Date.now()+10000})
          }
          return actionEvent({type:'action',id:player.id,action:msg.action,at:Date.now()})
        }
        case 'move': {
          if(player.vine?.until>Date.now())return
          const { x, z, yaw, speed, air } = msg
          const boosting=msg.boosting===true
          const correct=()=>reply({type:'position',player})
          const flying=player.jetpack && (boosting||peer.flightLevel!=null)
          if (![x, z, yaw, speed, air].every(Number.isFinite) ||
            (boosting && (!player.jetpack||air<=0)) || Math.abs(x)>=282 || Math.abs(z)>=282 ||
            speed<0 || air<0)return correct()
          // Use the existing pose and movement budget. A shoreline crossing
          // can still include a running start or the end of a jump.
          const racing=rush.players.some(p=>p.id===player.id) && !finished(rush,Date.now())
          if(racing && flying)return correct()
          // The countdown walk can only reach the start strip, never a row.
          if(racing && rush.start && Date.now()<rush.start &&
             (air>0 || z<farm.z+farm.halfDepth-1.8 || z>farm.z+farm.halfDepth+4 || Math.abs(x-farm.x)>7.5))return correct()
          const swimming=!flying && !air && !player.air && floorHeight(x,z)===swimFloor &&
            floorHeight(player.x,player.z)===swimFloor
          const maxSpeed=flying?cruiseSpeed:swimming?swimSpeed:9
          if(speed>maxSpeed+.01)return correct()
          const elapsed=performance.now()-peer.lastMove
          let ceiling=null
          if(flying&&air>0){
            const base=floorHeight(player.x,player.z),floor=floorHeight(x,z),y=floor+air
            if(peer.flightLevel==null && cabinAt(player.x,player.z)>=0)return correct()
            // Enforce actual climb rate, not the change in distance to the
            // ground. Flying over a cliff or the lake bed increases air.
            ceiling=Math.max(peer.flightLevel??(base+lift),floor+lift)
            if(y>ceiling+.05 || y-base-player.air>Math.max(1.7,elapsed*.013) ||
              (!canMove(x,z) && y<clearance(x,z)-.02))return correct()
          }else if(air>1.1 || air-player.air>Math.max(.8,elapsed*.012) || !canMove(x,z,doors) ||
            (!flying&&crossesWall(player,x,z,doors)))return correct()
          if(!peer.distance(Math.hypot(x-player.x,z-player.z)*9/maxSpeed))return correct()
          if(racing && !rush.start && !atCounter({x,z,air}))race(peer,{action:'leave'})
          peer.flightLevel=ceiling
          Object.assign(player, { x, z, yaw: yaw % (2 * Math.PI), speed, air })
          if(player.jetpack){
            player.boosting=boosting
            // Visual progress only. Flight still requires an owned pack
            // and a valid powered movement above the surface.
            player.deploy=boosting?1:Number.isFinite(msg.deploy)?Math.min(1,Math.max(0,msg.deploy)):0
          }
          peer.lastMove = performance.now()
          changes.add(peer)
          return
        }
        case 'bag': {
          const respond=result=>reply({type:'bag',now:Date.now(),...result})
          if(!updateBag||savingBag||!allowBag())return respond({error:'Bag busy. Try again shortly.'})
          if(msg.action==='collect'){
            // One movement tick of tolerance. Ignore client coordinates and rewards.
            if(boarding||player.aboard||player.ride?.until>Date.now()||player.vine?.until>Date.now()||
              !inReach(msg.id,player,.6))return respond({error:'Move closer to collect'})
          }else if(msg.action!=='use'||!['heart','carrot','crystal'].includes(msg.id))return respond({error:'Unknown item'})
          savingBag=true
          updateBag(player.id,msg.action,msg.id).then(result=>{
            if(peer.socket!==socket)return
            if(result.player)identity=result.player
            respond(result)
          }).catch(()=>respond({error:'Could not save your bag'})).finally(()=>{savingBag=false})
          return
        }
        case 'jetpack': {
          if(player.jetpack||!allowEquip())return
          authorize().then(ok=>{
            if(!ok||peer.socket!==socket)return
            const owned=!!identity.unlockedItems?.includes('jetpack')
            if(player.jetpack===owned)return
            player.jetpack=owned
            const event={type:'jetpack',id:player.id,owned}
            if(shared)shared.jetpack(peer,owned).then(result=>{if(result)receive(result)},()=>socket.close(1012,'Please reconnect'))
            else receive(event)
          }).catch(()=>socket.close(1012,'Please reconnect'))
          return
        }
        case 'reset':
          if (!(player.vine?.until>Date.now()) && peer.allowReset()) {
            if(rush.players.some(p=>p.id===player.id))race(peer,{action:'leave'})
            const peers=shared ? new Map([...remote,...online]) : online
            Object.assign(player, spawn(peers, { x: 0, z: 0 }, player), startPose)
            peer.flightLevel=null
            delete player.boosting
            delete player.deploy
            changes.add(peer)
          }
          return reply({ type: 'position', player })
        case 'chat': {
          if (!peer.allowChat()) return error('Please wait a moment before chatting again.')
          const text = cleanText(msg.text)
          if (!text) return error('Use 1 to 180 characters for your message.')
          const { id, name, color } = player
          const event = { type: 'chat', id, name, color, text, at: Date.now() }
          const scope=audience(msg.members,id)
          if(!scope)return error('Someone is offline. Choose the recipients again.')
          if(scope!==true)event.members=scope
          if(shared) shared.publish(event)
          return broadcast(event)
        }
        case 'voice': {
          if (typeof msg.enabled !== 'boolean') return malformed()
          const enabled=msg.enabled
          const previous=peer.requestedVoice ?? player.voice
          const scope=enabled ? audience(msg.members,player.id) : previous || true
          if(!scope)return error('Private voice needs everyone online to start.')
          if(enabled && previous && !sameCall(previous,scope))return error('Leave your current voice call first.')
          if(shared) {
            if(enabled && !peer.allowVoice()) return error('Wait a moment before rejoining voice.')
            peer.requestedVoice=enabled && scope
            shared.voice(peer,enabled,scope).then(allowed=>{
              if(peer.socket !== socket) return
              if(!allowed) {
                peer.requestedVoice=false
                reply({type:'voice',id:player.id,enabled:false})
                return error('Voice is full. Up to 8 rabbits can talk at once.')
              }
              player.voice = enabled && scope
              broadcast(voiceEvent(player.id,enabled,scope))
            }).catch(()=>socket.close(1012))
            return
          }
          return setVoice(peer, enabled, online, broadcast, reply,scope)
        }
        case 'signal': return signal(peer, msg, online, send, shared?.publish)
        default: return malformed()
      }
    })
  })

  // Batch all changed poses into one update per observer. Stop stale animations
  // when a tab is suspended while running or jumping.
  const canLand=(x,z)=>canMove(x,z)&&!overHull(boat,x,z)
  const movement = setInterval(() => {
    const now = performance.now()
    for (const peer of online.values()) {
      const p = peer.player
      if ((p.speed || p.air || p.deploy) && now - peer.lastMove > 1000) {
        const airborne=peer.flightLevel!=null
        if(airborne&&!canLand(p.x,p.z))Object.assign(p,landingSpot(p.x,p.z,canLand))
        peer.flightLevel=null
        p.speed = p.air = 0
        delete p.boosting
        delete p.deploy
        if(airborne)send(peer.socket,{type:'position',player:p})
        changes.add(peer)
      }
    }
    if (!changes.size) return
    const poses = [...changes].map(pose)
    if(shared) shared.move([...changes].map((peer,i)=>({owner:peer.owner,pose:poses[i]})))
    for (const peer of online.values()) {
      const players = changes.has(peer) ? poses.filter(p => p.id !== peer.player.id) : poses
      if (players.length) send(peer.socket, { type: 'moves', players })
    }
    changes.clear()
  }, 50)

  const heartbeat = setInterval(() => {
    if(shared && online.size) shared.heartbeat([...online.values()])
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) {
        ws.alive = false
        ws.ping()
      }
    }
    for (const [token, peer] of sessions) {
      if (!peer.socket && peer.expires <= Date.now()) sessions.delete(token)
    }
  }, heartbeatMs)

  let closed = false
  function close() {
    if(closed) return
    closed = true
    clearInterval(movement)
    clearInterval(heartbeat)
    httpServer.off('upgrade', upgrade)
    httpServer.off('close', close)
    if(shared) for(const peer of online.values()) remove(peer)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
    return shared?.close()
  }
  httpServer.once('close', close)
  return { close }
}
