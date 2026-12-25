import test from 'node:test'
import assert from 'node:assert/strict'
import {solarPosition,solarEvents,regionPoint,horizon,createSunClock} from '../src/solar.js'
import {lightLevels} from '../src/daylight.js'
import {regions} from '../src/regions.js'

test('daylight follows the device offline and resynchronizes with the host on reconnect',t=>{
  const noon=Date.UTC(2026,5,21,12)
  t.mock.method(Date,'now',()=>noon)
  const clock=createSunClock()
  clock.sync(NaN)
  assert.equal(clock.now(),noon)
  const night=noon+12*3600000
  clock.sync(night)
  clock.sync(undefined)
  assert.ok(Math.abs(clock.now()-night)<1000)
  assert.equal(lightLevels(solarPosition(clock.now(),[0,0]).elevation).lamps,1)
  assert.equal(lightLevels(solarPosition(clock.now(),[0,180]).elevation).lamps,0)
  clock.sync(noon)
  assert.ok(Math.abs(clock.now()-noon)<1000)
})

test('the sun tracks east to west with north along negative Z',()=>{
  const sun=hour=>solarPosition(Date.UTC(2026,2,20,hour),[40,0])
  assert.ok(sun(6).x>.99)
  assert.ok(sun(18).x<-.99)
  assert.ok(sun(12).z>0 && Math.abs(sun(12).elevation-50)<1)
  assert.ok(sun(0).y<0)
  for(let hour=0;hour<24;hour++){
    const {x,y,z}=sun(hour)
    assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-8)
  }
})

test('Indian standard time, local daylight estimates and half-hour offsets',()=>{
  const point=regionPoint('Asia/Calcutta',-330)
  assert.deepEqual(point,regionPoint('Asia/Kolkata',-330))
  assert.deepEqual(regionPoint('Unknown',-330),[0,82.5])
  for(const [lat,lon] of Object.values(regions))assert.ok(Math.abs(lat)<=90 && Math.abs(lon)<=180)
  // The local date in solarEvents is the browser's date. Simulate that
  // zone even when the test runner lives on another continent.
  const zone=process.env.TZ
  try{
    process.env.TZ='Asia/Kolkata'
    const ms=Date.parse('2026-06-21T00:05:00+05:30')
    const {sunrise,sunset}=solarEvents(ms,point)
    assert.ok(Math.abs(sunrise-Date.parse('2026-06-21T04:52:00+05:30'))<3*60000)
    assert.ok(Math.abs(sunset-Date.parse('2026-06-21T18:23:00+05:30'))<3*60000)
    for(const t of [sunrise,sunset])assert.ok(Math.abs(solarPosition(t,point).elevation-horizon)<.005)
    assert.ok(solarEvents(ms,[12.97,77.59]).sunrise>sunrise+3600000)
    process.env.TZ='America/New_York'
    const dst=solarEvents(Date.parse('2026-03-08T00:05:00-05:00'),regions['America/New_York'])
    assert.equal(new Date(dst.sunrise).getHours(),7)
    assert.equal(new Date(dst.sunset).getHours(),18)
  }finally{
    if(zone===undefined)delete process.env.TZ
    else process.env.TZ=zone
  }
})

test('polar regions can have an entire day or night without a crossing',()=>{
  for(const [month,up] of [[5,true],[11,false]]){
    const now=Date.UTC(2026,month,21,12)
    assert.deepEqual(solarEvents(now,[78,16]),{sunrise:null,sunset:null,up})
    assert.deepEqual(solarEvents(now,[-78,16]),{sunrise:null,sunset:null,up:!up})
  }
})

test('lights fade through twilight, preserving the golden-hour palette',()=>{
  assert.deepEqual(lightLevels(-18),{day:0,dusk:0,noon:0,lamps:1})
  assert.deepEqual(lightLevels(18),{day:1,dusk:0,noon:0,lamps:0})
  assert.deepEqual(lightLevels(70),{day:1,dusk:0,noon:1,lamps:0})
  assert.equal(lightLevels(horizon).dusk,1)
  let prior=lightLevels(-90)
  for(let i=-899;i<=900;i++){
    const levels=lightLevels(i/10)
    assert.ok(levels.day>=prior.day && levels.lamps<=prior.lamps)
    for(const key of Object.keys(levels))assert.ok(Math.abs(levels[key]-prior[key])<.02)
    prior=levels
  }
})
