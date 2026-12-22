// A 16-bar fairground waltz. Each row carries a bass note, a chord and
// six eighth-note slots. Zero extends the previous melody note.
const waltz=[
  [48, [60,64,67], [76,0,79,81,79,76]],
  [43, [59,62,67], [74,0,71,74,79,0]],
  [45, [60,64,69], [72,76,81,0,79,76]],
  [40, [59,64,67], [71,0,0,0,67,71]],
  [41, [60,65,69], [72,0,77,79,81,0]],
  [48, [60,64,67], [79,0,76,72,76,0]],
  [38, [57,62,65], [74,77,81,0,77,74]],
  [43, [59,62,65], [71,0,0,0,74,0]],
  [48, [60,64,67], [79,0,84,83,81,79]],
  [47, [59,62,67], [83,0,79,0,74,0]],
  [45, [60,64,69], [81,0,76,79,76,72]],
  [40, [59,64,67], [71,0,0,0,72,74]],
  [41, [60,65,69], [77,0,81,0,79,77]],
  [48, [60,64,67], [76,0,72,0,67,72]],
  [43, [59,62,65], [74,76,77,0,74,71]],
  [48, [60,64,67], [72,0,0,0,0,0]]
]

export function carnivalMusic(ctx,output){
  const bus=ctx.createGain()
  bus.gain.value=0
  bus.connect(output)
  const pipe=ctx.createPeriodicWave(new Float32Array(6),new Float32Array([0,1,.28,.18,.07,.04]))
  const eighth=30/116
  let next=0,slot=0,level=0
  function note(key,at,duration,strength,voice){
    const osc=ctx.createOscillator(),env=ctx.createGain()
    if(voice==='pipe')osc.setPeriodicWave(pipe)
    else osc.type=voice
    osc.frequency.value=440*2**((key-69)/12)
    env.gain.setValueAtTime(0,at)
    env.gain.linearRampToValueAtTime(strength,at+.022)
    env.gain.exponentialRampToValueAtTime(strength*.64,at+duration*.68)
    env.gain.exponentialRampToValueAtTime(.0001,at+duration+.048)
    osc.connect(env).connect(bus)
    osc.start(at)
    osc.stop(at+duration+.06)
  }
  return target=>{
    const now=ctx.currentTime
    if(Math.abs(level-target)>.005 || (target===0 && level)){
      bus.gain.setTargetAtTime(target,now,target>level?.38:.26)
      level=target
    }
    if(!level || ctx.state!=='running')return
    if(next<now){next=now+.02;slot=0}
    while(next<now+.24){
      const [bass,chord,melody]=waltz[Math.floor(slot/6)]
      const beat=slot%6
      if(beat===0)note(bass,next,.34,.055,'triangle')
      if(beat===2 || beat===4)for(const key of chord)note(key,next,.15,.014,'triangle')
      if(melody[beat]){
        let length=1
        while(melody[beat+length]===0)length++
        note(melody[beat],next,eighth*length*.83,.045,'pipe')
        if(!beat)note(melody[beat]+12,next,.17,.009,'sine')
      }
      slot=(slot+1)%(waltz.length*6)
      next+=eighth
    }
  }
}
