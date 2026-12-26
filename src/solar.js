import {regions} from './regions.js'

const rad=Math.PI/180, day=86400000
const {sin,cos}=Math
export const horizon=-.833

// Use the host's UTC clock independently of the computer's wall clock.
// Offline play never receives a sample and follows the device directly.
export function createSunClock(){
  let epoch
  return {
    sync(ms){
      if(Number.isFinite(ms) && ms>0)epoch=ms-performance.now()
    },
    now(){return epoch===undefined ? Date.now() : epoch+performance.now()}
  }
}
export const sunClock=createSunClock()

// UTC plus east longitude gives local solar time without applying a civil
// offset twice, including on days when daylight saving time changes.
// NOAA https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function solarPosition(ms,[latitude,longitude]){
  const year=new Date(ms).getUTCFullYear()
  const start=Date.UTC(year,0,1)
  const g=2*Math.PI*(ms-start-day/2)/(Date.UTC(year+1,0,1)-start)
  const correction=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
  const decl=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)
    -.002697*cos(3*g)+.00148*sin(3*g)
  const hour=(ms%day/day*360-180+longitude+correction/4)*rad
  const lat=latitude*rad, meridian=cos(decl)*cos(hour)
  // +X is east, -Z is map north.
  const x=-cos(decl)*sin(hour)
  const y=sin(lat)*sin(decl)+cos(lat)*meridian
  const z=sin(lat)*meridian-cos(lat)*sin(decl)
  return {x,y,z,elevation:Math.asin(Math.max(-1,Math.min(1,y)))/rad}
}

// Find crossings on the actual local calendar day (which can be 23 or 25
// hours). A polar day, polar night or single crossing needs no special clock.
export function solarEvents(ms,coords){
  const start=new Date(ms)
  start.setHours(0,0,0,0)
  const end=new Date(start)
  end.setDate(end.getDate()+1)
  const above=t=>solarPosition(t,coords).elevation>=horizon
  let up=above(+start)
  const events={sunrise:null,sunset:null,up}
  for(let t=+start;t<end;t+=600000){
    let low=t,high=Math.min(+end,t+600000)
    if(above(high)===up)continue
    while(high-low>1000){
      const mid=(low+high)/2
      if(above(mid)===up)low=mid
      else high=mid
    }
    events[up?'sunset':'sunrise']=high
    up=!up
  }
  return events
}

export function regionPoint(zone,offset){
  return regions[zone] || [0,-offset/4]
}

export function regionalSun(){
  const locate=document.getElementById('local-sun')
  const info=document.getElementById('sun-info')
  const status=document.getElementById('sun-status')
  const time=document.getElementById('sun-time')
  let nearby,region,zone,date,position,clockFormat,last=-Infinity,minute
  function refresh(ms){
    zone=Intl.DateTimeFormat().resolvedOptions().timeZone
    date=new Date(ms).toDateString()
    region=nearby || regionPoint(zone,new Date(ms).getTimezoneOffset())
    const {sunrise,sunset,up}=solarEvents(ms,region)
    const options={hour:'numeric',minute:'2-digit'}
    const format=new Intl.DateTimeFormat(undefined,options)
    clockFormat=new Intl.DateTimeFormat(undefined,{...options,timeZoneName:'short'})
    const times=[]
    if(sunrise)times.push('Sunrise '+format.format(sunrise))
    if(sunset)times.push('Sunset '+format.format(sunset))
    const city=zone==='Asia/Calcutta'?'Kolkata':zone?.split('/').pop().replaceAll('_',' ')
    const source=nearby?'Current location':regions[zone]?city:'Time zone estimate'
    info.textContent=source+' · '+(times.join(' · ')||(up?'Midnight sun':'Polar night'))
    time.textContent=clockFormat.format(ms)
    last=-Infinity
  }
  locate.hidden=!navigator.geolocation
  locate.onclick=()=>{
    if(nearby){
      nearby=null
      locate.textContent='Use my location'
      status.textContent=''
      refresh(sunClock.now())
      return
    }
    locate.disabled=true
    status.textContent='Finding local sunrise and sunset…'
    navigator.geolocation.getCurrentPosition(({coords})=>{
      nearby=[coords.latitude,coords.longitude]
      locate.disabled=false
      locate.textContent='Use time zone'
      status.textContent='Location used only for this session.'
      refresh(sunClock.now())
    },()=>{
      locate.disabled=false
      status.textContent='Location unavailable. Using your time zone.'
    },{timeout:10000,maximumAge:300000})
  }
  // The settings dialog pauses rendering. Keep the local date fresh there too.
  const tick=()=>{
    const now=sunClock.now()
    if(minute===Math.floor(now/60000))return
    minute=Math.floor(now/60000)
    if(new Date(now).toDateString()!==date || Intl.DateTimeFormat().resolvedOptions().timeZone!==zone)refresh(now)
    else time.textContent=clockFormat.format(now)
  }
  tick()
  setInterval(tick,1000)
  return ()=>{
    const now=sunClock.now()
    if(Math.abs(now-last)>=1000){
      if(new Date(now).toDateString()!==date)refresh(now)
      position=solarPosition(now,region)
      last=now
    }
    return position
  }
}
