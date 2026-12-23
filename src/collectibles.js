// Coordinates and rewards are shared by the meadow server and offline play.
// Saves use coordinate keys, so adding sites never renumbers older pickups.
export const items={
  heart:{name:'Ruby heart',heal:25,color:'#ff8290'},
  carrot:{name:'Wild carrot',heal:10,color:'#ffb56a'},
  crystal:{name:'Glacier crystal',value:20,color:'#7de9ef'},
  coin:{name:'Meadow coin',value:5,color:'#ffdb79'},
  jetpack:{name:'Jetpack',color:'#b5e3ce'},
  briar:{name:'Thorn patch',color:'#d194fa'}
}
const spots={
  heart:[[-1.12,-4.1],[15,41],[-55,-48],[5,-76],[83,-27],[66,-239],[-64,-235],[122,54],[-96,84],[-14,135],[17,195],[-117,-78],[-177,110],[198,-108],[178,171]],
  carrot:[[7,5],[-17,-24],[7,-45],[95,4],[46,78],[-46,138],[-108,45],[-16,-235],[130,-192],[-173,5],[130,148],[193,57],[-95,177],[-135,-157]],
  coin:[[-7,6],[22,-22],[37,-62],[9,39],[-41,-82],[-65,71],[98,91],[120,-15],[49,-230],[-109,-156],[-166,113],[52,165],[-137,261],[221,6],[192,-188],[-213,-10]],
  crystal:[[-24,20],[-33,-64],[8,-80],[83,-64],[73,95],[-72,-202],[79,-228],[-130,55],[165,175],[-74,191],[202,-43],[-148,-138]],
  jetpack:[[99,-7],[-75,26],[31,-234],[82,168],[-138,-121],[186,92]],
  briar:[[-22,16],[-34,-60],[77,-62],[72,91],[-64,-199],[-134,51],[-78,186],[-138,-134]]
}
export const sites=Object.entries(spots).flatMap(([kind,points])=>
  points.map(([x,z])=>({id:kind+'@'+x+','+z,kind,x,z,radius:kind==='briar' ? .62 : 1.35})))
const siteById=new Map(sites.map(site=>[site.id,site]))
export const maxHealth=100
export function bagState(profile){
  const bag=profile?.progression?.bag
  return {health:bag?.health??maxHealth,counts:{...bag?.counts},ready:{...bag?.ready},
    jetpack:!!profile?.unlockedItems?.includes('jetpack')}
}
export function available(state,site,now){
  return !(site.kind==='jetpack'&&state.jetpack) && !(state.ready[site.id]>now)
}
export function inReach(id,pose,margin=0){
  const site=siteById.get(id)
  return !!site && !pose.air && (pose.x-site.x)**2+(pose.z-site.z)**2 <= (site.radius+margin)**2
}
export function changeBag(profile,action,id,now){
  const {health,counts,ready,jetpack}=bagState(profile)
  const bag={health,counts,ready}
  const player={...profile,progression:{...profile.progression,bag}}
  let message,kind
  if(action==='collect'){
    const site=siteById.get(id)
    if(!site||!available({jetpack,ready},site,now))return {error:'Already collected'}
    kind=site.kind
    const item=items[kind]
    for(const key in ready)if(ready[key]<=now)delete ready[key]
    if(kind!=='jetpack')ready[id]=now+(kind==='briar'?60:300)*1000
    if(kind==='jetpack'){
      player.unlockedItems=[...profile.unlockedItems,'jetpack']
      message='Jetpack unlocked · Hold jump to fly'
    }else if(kind==='coin'){
      player.balance+=item.value
      message='+'+item.value+' Meadow coins'
    }else if(kind==='briar'){
      bag.health=Math.max(1,health-15)
      message='Thorns · −'+(health-bag.health)+' HP'
    }else if(kind==='heart'&&health<maxHealth){
      bag.health=Math.min(maxHealth,health+item.heal)
      message='Ruby heart · +'+(bag.health-health)+' HP'
    }else{
      counts[kind]=(counts[kind]||0)+1
      message=item.name+' added to bag'
    }
  }else if(action==='use' && ['heart','carrot','crystal'].includes(id)){
    kind=id
    const item=items[kind]
    if(!counts[kind])return {error:'Find one in the meadow first'}
    if(item.heal){
      if(health>=maxHealth)return {error:'Already at full health'}
      bag.health=Math.min(maxHealth,health+item.heal)
      message='Restored '+(bag.health-health)+' HP'
    }else{
      player.balance+=item.value
      message='Exchanged for '+item.value+' Meadow coins'
    }
    counts[kind]--
  }else return {error:'Unknown item'}
  return {player,message,kind}
}
