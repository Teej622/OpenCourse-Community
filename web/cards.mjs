// Intervals in minutes. A lapse returns to learning while preserving the review count.
export const labels=['Again','Hard','Good','Easy']
export function intervals(state){
 const days=(state?.minutes||0)/1440
 if(days<1)return [1,6,1440,5760]
 return [1,...[1.2,2.5,3.5].map(f=>1440*Math.min(3650,Math.ceil(days*f)))]
}
export function rate(state,grade,now=Date.now()){
 if(!Number.isInteger(grade)||!labels[grade])throw Error('Invalid rating')
 const minutes=intervals(state)[grade]
 return {minutes,due:now+minutes*60000,count:(state?.count||0)+1,at:now}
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
