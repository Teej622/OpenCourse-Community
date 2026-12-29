// Local snapshot and replication primitives. No network access or timers.
globalThis.OCProgress=(()=>{
 'use strict'
 const bad=()=>{throw Error('Invalid progress backup')}
 const ok=x=>{if(!x)bad()}
 const number=n=>ok(Number.isSafeInteger(n)&&n>=0)
 const bool=b=>ok(typeof b==='boolean')
 const uuid=v=>ok(typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v))
 const slug=v=>ok(typeof v==='string'&&/^[a-z][a-z0-9-]{0,62}$/.test(v))
 const obj=v=>ok(v&&Object.getPrototypeOf(v)===Object.prototype)
 function fields(o,keys,b='',n=''){
  obj(o)
  for(const k of Object.keys(o)){
   if(b.split(' ').includes(k)&&k)bool(o[k])
   else if(n.split(' ').includes(k)&&k)number(o[k])
   else ok(k&&keys.split(' ').includes(k))
  }
 }
 function list(a,max,fn){ok(Array.isArray(a)&&a.length<=max);a.forEach(fn)}
 function map(o,re,fn){if(o===undefined)return;obj(o);for(const [k,v] of Object.entries(o)){ok(re.test(k));fn(v,k)}}
 function stats(a){fields(a,'','done earned mastered guess reviewed','firstTurn firstTime last due need miss attempts')}
 function checkRun(r,n,sets){
  fields(r,'items badges k','timed paidOut passed partial','date version i end level extra streak')
  bool(r.timed);number(r.i);number(r.streak);number(r.end)
  ok(typeof r.k==='string'&&sets.has(r.k))
  if(r.badges!==undefined)list(r.badges,32,slug)
  list(r.items,2*n,x=>{
   fields(x,'o value p eventId','g revenge retained helped guessed','id extra chain points levelUp seed')
   number(x.id);ok(x.id<n)
   if(x.eventId!==undefined)uuid(x.eventId)
   ok([null,0,1,2,3].includes(x.p))
   ok(Array.isArray(x.o)&&x.o.length===4&&[0,1,2,3].every(k=>x.o.includes(k)))
   if(x.value!==undefined)ok(typeof x.value==='string'&&x.value.length<=32&&!/[<>&"']/.test(x.value))
  })
  ok(r.i<r.items.length)
 }
 function validateState(w,n,sets){
  fields(w,'srs stats runs run focus game gates readBy readDone','finalDone mockDone','v best turn skin activeMs readMs')
  ok(w.v===1);number(w.best);obj(w.stats)
  const idx=/^(0|[1-9][0-9]{0,3})$/
  map(w.srs,/^[a-z][a-z0-9-]{0,62}$/,v=>{
   fields(v,'fsrs','','minutes due count at')
   if(v.fsrs!==undefined){
    const f=v.fsrs
    fields(f,'stability difficulty','','state steps lapses')
    for(const key of ['state','steps','lapses'])number(f[key])
    ok(f.state>=1&&f.state<=3&&f.steps<=2)
    ok(Number.isFinite(f.stability)&&f.stability>0&&f.stability<=36500)
    ok(Number.isFinite(f.difficulty)&&f.difficulty>=1&&f.difficulty<=10)
   }
   for(const key of ['minutes','due','count','at'])number(v[key])
  })
  map(w.stats,idx,(v,i)=>{ok(+i<n);stats(v)})
  map(w.gates,/^gate\d$/,bool)
  map(w.readBy,/^unit\dq[0-4]$/,number)
  map(w.readDone,/^unit\dq[0-4]$/,bool)
  if(w.focus!==undefined)fields(w.focus,'','','left end')
  if(w.game!==undefined){
   const g=w.game
   fields(g,'owned equip badges paid','','bonus')
   for(const k of ['owned','badges'])map(g[k],/^[a-z]{1,30}$/,bool)
   map(g.paid,idx,bool)
   map(g.equip,/^(buddy|theme|gear)$/,slug)
  }
  list(w.runs,30,r=>checkRun(r,n,sets))
  if(w.run!==null)checkRun(w.run,n,sets)
 }
 function validateSnapshot(data,courseId){
  fields(data,'courseId version layout wifi journal settings','', 'v best')
  ok(data.courseId===courseId&&typeof data.version==='string'&&/^\d+\.\d+\.\d+$/.test(data.version))
  const ids=new Set(),sets=new Set('quick all weak concept numbers practice mixed sprint lightning final revenge retention'.split(' '))
  const unique=id=>{slug(id);ok(!ids.has(id));ids.add(id)}
  let n=0
  list(data.layout,10,(u,i)=>{
   ok(Array.isArray(u)&&u.length===2);unique(u[0]);sets.add('gate'+i);sets.add(String(i+1))
   list(u[1],5,(l,j)=>{
    ok(Array.isArray(l)&&l.length===2);unique(l[0]);sets.add('unit'+i+'q'+j)
    list(l[1],60,q=>{unique(q);n++})
   })
  })
  ok(n>0&&n<=1000)
  validateState(data.wifi,n,sets)
  fields(data.settings,'','quiet sound');bool(data.settings.quiet);bool(data.settings.sound)
  const j=data.journal
  fields(j,'events epoch','','compacted')
  uuid(j.epoch);number(j.compacted)
  const uniqueEvents=new Set()
  list(j.events,1024,e=>{
   fields(e,'id device type target result','flagged assisted','at xp')
   uuid(e.id);uuid(e.device);number(e.at)
   ok(!uniqueEvents.has(e.id));uniqueEvents.add(e.id)
   ok(['answer','lesson','finish','shop','reset'].includes(e.type))
   slug(e.target)
   if(e.type==='answer'){ok([null,0,1,2,3].includes(e.result));number(e.xp)}
   else ok(e.result===undefined)
  })
  return data
 }
 function newUUID(){
  if(crypto.randomUUID)return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]&15)|64
  bytes[8]=(bytes[8]&63)|128
  return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('')
 }
 function journal(){return {epoch:newUUID(),compacted:0,events:[]}}
 function append(j,event){
  const previous=j.events.find(e=>e.id===event.id)
  if(previous){
   if(JSON.stringify(previous)!==JSON.stringify(event))throw Error('Event ID conflict')
   return false
  }
  j.events.push(event)
  if(j.events.length>1024){j.events.shift();j.compacted++}
  return true
 }
 function snapshot(master,settings){
  master.settings=settings
  master.journal??=journal()
  return Object.fromEntries(['courseId','version','layout','wifi','settings','journal'].map(k=>[k,master[k]]))
 }
 function pack(master,scope,settings){
  const data=snapshot(master,settings)
  validateSnapshot(data,data.courseId)
  return {format:'opencourse-progress-1',scope,data}
 }
 function unpack(input,scope,id){
  fields(input,'format scope data')
  ok(input.format==='opencourse-progress-1'&&input.scope===scope)
  return validateSnapshot(input.data,id)
 }
 return Object.freeze({uuid:newUUID,pack,unpack,append,journal,snapshot})
})()
