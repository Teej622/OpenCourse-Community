import {fsrs,createEmptyCard,State} from './fsrs.mjs'
export const labels=['Again','Hard','Good','Easy']
const scheduler=fsrs({request_retention:0.9,maximum_interval:3650,enable_fuzz:false})
function toCard(state,now){
 if(!state)return createEmptyCard(new Date(now))
 // Existing interval-only reviews keep their due date. Approximate the previous
 // 90% recall interval as stability until the first FSRS rating is available.
 const days=Math.floor(state.minutes/1440)
 const {stability,difficulty,steps,lapses,state:phase}=state.fsrs??{
  stability:Math.max(0.2,Math.min(days,3650)),difficulty:5,steps:0,lapses:0,
  state:days?State.Review:State.Learning
 }
 return {due:new Date(state.due),last_review:new Date(state.at),reps:state.count,
  state:phase,stability,difficulty,lapses,learning_steps:steps,elapsed_days:0,scheduled_days:days}
}
export function intervals(state,now=Date.now()){
 const options=scheduler.repeat(toCard(state,now),new Date(now))
 return labels.map((_,i)=>(options[i+1].card.due.getTime()-now)/60000)
}
export function rate(state,grade,now=Date.now()){
 if(!Number.isInteger(grade)||!labels[grade])throw Error('Invalid rating')
 const {card}=scheduler.next(toCard(state,now),new Date(now),grade+1)
 const due=card.due.getTime()
 return {minutes:(due-now)/60000,due,count:card.reps,at:now,fsrs:{
  stability:card.stability,difficulty:card.difficulty,steps:card.learning_steps,
  lapses:card.lapses,state:card.state
 }}
}
// Use calendar day numbers in the learner's current time zone, including DST days.
function day(ms){
 const d=new Date(ms)
 return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
}
export function practiceStats(events,now=Date.now()){
 const today=day(now),active=new Set()
 let total=0,learned=0,repeats=0,recalled=0,streak=0
 for(const e of events){
  const d=day(e.at)
  if(d>today)continue
  active.add(d)
  if(d===today){total++;if(e.newCard)learned++}
  if(!e.newCard&&d>today-30){repeats++;if(e.grade>0)recalled++}
 }
 for(let d=active.has(today)?today:today-1;active.has(d);d--)streak++
 return {streak,total,learned,repeats,retention:repeats?Math.round(100*recalled/repeats):null}
}
export const defaults={total:200,learned:20}
export function limitQueue(list,today,limits){
 let slots=Math.max(0,limits.total-today.total)
 let fresh=Math.max(0,limits.learned-today.learned)
 return list.filter(({state})=>{
  if(!slots||(!state&&!fresh))return false
  if(!state)fresh--
  slots--
  return true
 })
}
export function courseDecks({c,key}){
 const out=[]
 function add(item,module,chapter){
  for(const d of item.decks||[])out.push({...d,scope:key,module,chapter})
 }
 add(c)
 c.units.forEach(u=>{
  add(u,u.id)
  u.lessons.forEach(l=>{
   add(l,u.id,l.id)
   if(!l.decks?.length&&!u.decks?.length&&!c.decks?.length){
    out.push({id:l.id,scope:key,name:l.name,module:u.id,chapter:l.id,cards:l.questions.map(q=>({id:q.id,front:q.q,back:q.o[0]+'\n\n'+q.w,image:c.images?.[q.img]}))})
   }
  })
 })
 return out
}
export function queue(decks,states,now=Date.now()){
 const cards=new Map()
 for(const d of decks)for(const c of d.cards){
  const key=(d.scope||'personal')+'/'+c.id
  const state=states[key]
  if(!cards.has(key)&&(!state||state.due<=now))cards.set(key,{key,c,d,state})
 }
 return [...cards.values()].sort((a,b)=>(a.state?.due??Infinity)-(b.state?.due??Infinity))
}
