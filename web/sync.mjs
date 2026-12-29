import {startPracticeSync} from './practice-store.mjs'
import './progress.js'
import {storage,userId} from './profile.mjs'
import {digest} from './format.mjs'

// A fingerprint of the acknowledged snapshot, never a second copy of the learner's history.
// JSON object key ordering differs between the browser and server.
const fingerprint=data=>digest(new TextEncoder().encode(JSON.stringify(data,(_,v)=>
 v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)))
const conflict=()=>{throw Object.assign(Error('Progress conflict. Export your local progress before restoring.'),{status:409})}
function validated(data,{key,c}){
 const layout=c.units.map(u=>[u.id,u.lessons.map(l=>[l.id,l.questions.map(q=>q.id)])])
 if(data?.version!==c.version||JSON.stringify(data.layout)!==JSON.stringify(layout))conflict()
 return OCProgress.unpack({format:'opencourse-progress-1',scope:key,data},key,c.id)
}
function untouched({wifi:w,journal:j}){
 return !Object.keys(w.srs||{}).length&&!j.events.length&&!j.compacted&&!w.run&&!w.runs.length&&!Object.keys(w.stats).length&&
  !w.best&&!w.readMs&&!w.game?.bonus&&!Object.keys(w.readDone||{}).length&&!Object.keys(w.gates||{}).length
}
function errorLabel(e){
 return ({401:'Sign in again',409:'Conflict',413:'Save too large',422:'Invalid save'})[e.status]||
  (e.name==='QuotaExceededError'?'Storage full':e.message==='Invalid progress backup'?'Invalid save':'Pending')
}
export function startSync({library,api,busy,reload,changed}){
 startPracticeSync(api)
 const labels=new Map()
 const status=key=>labels.get(key)||'Pending'
 let queue=Promise.resolve(),timer
 function enqueue(fn){
  const task=queue.then(fn)
  queue=task.catch(()=>{})
  return task
 }
 async function reconcile(item,index,restore=false){
  const {key}=item,saveKey='save:'+key,metaKey='sync:'+key
  const raw=storage.getItem(saveKey),mark=storage.getItem(metaKey)
  const meta=JSON.parse(mark||'null'),base=meta?.revision||0
  const local=raw&&!restore?JSON.parse(raw):null
  const data=local?validated(OCProgress.snapshot(local,local.settings),item):null
  const hash=data?await fingerprint(data):null
  const push=data&&hash!==meta?.hash&&(meta||!index.has(key)||!untouched(data))
  const reset=!!(push&&meta&&meta.epoch!==data.journal.epoch)
  // A backup import from a different epoch is not permission to erase synced progress.
  if(reset&&!data.journal.events.some(e=>e.type==='reset'))conflict()
  const unchanged=()=>storage.getItem(saveKey)===raw&&storage.getItem(metaKey)===mark&&
   library.installed.some(i=>i.key===key&&i.c.version===item.c.version)&&!busy()
  if(!unchanged())return 'Pending'
  if(!restore&&!push){
   if((index.get(key)||0)<base)conflict()
   if(!index.has(key)||data&&index.get(key)===base)return 'Synced'
  }
  const result=await api('/sync','POST',{scope:key,base,snapshot:push?data:null,reset})
  if(!result.snapshot||!Number.isSafeInteger(result.revision)||result.revision<Math.max(1,base))conflict()
  const snapshot=validated(result.snapshot,item)
  const nextHash=await fingerprint(snapshot)
  // Never replace a newer local answer with a response from an earlier request.
  if(!unchanged())return 'Pending'
  const replace=nextHash!==hash
  if(replace)storage.setItem(saveKey,JSON.stringify(snapshot))
  try{
   storage.setItem(metaKey,JSON.stringify({hash:nextHash,revision:result.revision,epoch:snapshot.journal.epoch}))
  }finally{if(replace)await reload(key)}
  return 'Synced'
 }
 const sync=()=>enqueue(async()=>{
  if(!userId||busy()||!library.installed.length)return
  let index
  try{index=new Map((await api('/sync','GET')).map(r=>[r.scope,r.revision]))}
  catch(e){for(const {key} of library.installed)labels.set(key,errorLabel(e));changed();return}
  for(const item of library.installed){
   try{labels.set(item.key,await reconcile(item,index))}
   catch(e){labels.set(item.key,errorLabel(e))}
  }
  changed()
 })
 const restore=key=>enqueue(async()=>{
  const item=library.installed.find(i=>i.key===key)
  if(!item||!userId||busy())throw Error('Close the lesson before restoring progress.')
  if(await reconcile(item,new Map(),true)!=='Synced')throw Error('Local progress changed. Try again.')
  labels.set(key,'Synced')
  changed()
 })
 if(userId){
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>sync().catch(()=>{}),1200)}
  window.addEventListener('oc-save',e=>{
   const key=e.detail?.key||storage.getItem('courseKey')
   if(key&&status(key)==='Synced'){labels.set(key,'Pending');changed()}
   schedule()
  })
  window.addEventListener('online',schedule)
  window.addEventListener('focus',schedule)
  window.setInterval(()=>{if(!document.hidden)sync().catch(()=>{})},60000)
  schedule()
 }
 return {sync,restore,status}
}
