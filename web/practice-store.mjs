// Progress survives offline edits. Store each value and a small outbox marker
// together; an acknowledgement can only clear the exact edit it sent.
import {prefix,userId} from './profile.mjs'
import './progress.js'
let db,ready,api,timer,running,again
let label=userId?'Practice sync pending':''
export const practiceStatus=()=>label
function status(next){
 if(next===label)return
 label=next
 window.dispatchEvent(new Event('oc-practice-status'))
}
const range=k=>IDBKeyRange.bound(k,k+'\uffff')
const request=req=>new Promise((ok,fail)=>{
 req.onsuccess=()=>ok(req.result)
 req.onerror=()=>fail(req.error)
})
async function transact(write,fn){
 db??=new Promise((ok,fail)=>{
  const req=indexedDB.open('OpenCourseCards'+prefix,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('practice')
  req.onsuccess=()=>ok(req.result)
  req.onerror=()=>fail(req.error)
 })
 const tx=(await db).transaction('practice',write?'readwrite':'readonly')
 return new Promise((ok,fail)=>{
  let result
  tx.onabort=()=>fail(tx.error)
  tx.oncomplete=()=>ok(result)
  Promise.resolve().then(()=>fn(tx.objectStore('practice'))).then(value=>result=value,e=>{
   fail(e)
   try{tx.abort()}catch{}
  })
 })
}
function mark(s,key,at){
 if(userId)s.put({key,at,token:OCProgress.uuid()},'out:'+key)
}
function write(s,key,value,at){
 if(value===null)s.delete(key)
 else s.put(value,key)
 mark(s,key,at)
}
function initialize(){
 return ready??=transact(true,async s=>{
  if(await request(s.get('migrated')))return
  for(const d of await request(s.get('decks'))||[])write(s,'deck:'+d.id,d,0)
  s.delete('decks')
  if(userId){
   for(const key of await request(s.getAllKeys(range('rating:')))){
    const rating=await request(s.get(key))
    mark(s,key,rating.at)
   }
  }
  s.put(true,'migrated')
 })
}
export async function loadPractice(){
 await initialize()
 // Never block local practice on a slow or disconnected server.
 if(api&&!running)sync()
}
let opened=new Map()
export async function store(key,decks){
 if(key!=='decks')throw Error('Unknown practice store')
 await initialize()
 if(!decks){
  decks=await transact(false,s=>request(s.getAll(range('deck:'))))
 }else{
  const missing=new Set(opened.keys()),now=Date.now()
  await transact(true,s=>{
   for(const d of decks){
    missing.delete(d.id)
    // A background pull may have added or refreshed other decks during editing.
    if(opened.get(d.id)!==d)write(s,'deck:'+d.id,d,now)
   }
   for(const id of missing)write(s,'deck:'+id,null,now)
  })
  schedule()
 }
 opened=new Map(decks.map(d=>[d.id,d]))
 return decks
}
export async function allRatings(){
 await initialize()
 return transact(false,async s=>{
  const [keys,values]=await Promise.all([request(s.getAllKeys(range('rating:'))),request(s.getAll(range('rating:')))])
  return Object.fromEntries(keys.map((key,i)=>[key.slice(7),values[i]]))
 })
}
export async function allReviews(){
 await initialize()
 return transact(false,s=>request(s.getAll(range('review:'))))
}
export async function storeRating(key,next,event){
 await initialize()
 await transact(true,s=>{
  if(next)write(s,'rating:'+key,next,next.at)
  write(s,'review:'+event.id,event,event.at)
 })
 schedule()
}
function schedule(){
 if(!api)return
 status('Practice sync pending')
 clearTimeout(timer)
 timer=setTimeout(sync,500)
}
async function pending(){
 return transact(false,async s=>{
  const base=await request(s.get('revision'))||0
  const batch=[]
  let size=0
  for(const marker of await request(s.getAll(range('out:'),256))){
   const value=await request(s.get(marker.key))??null
   const change={key:marker.key,at:marker.at,value}
   size+=new TextEncoder().encode(JSON.stringify(change)).length
   if(batch.length&&size>33_000_000)break
   batch.push({change,token:marker.token})
  }
  return {base,batch}
 })
}
async function exchange(){
 const {base,batch}=await pending()
 const {revision,changes}=await api('/practice','POST',{base,changes:batch.map(b=>b.change)})
 if(!Number.isSafeInteger(revision)||revision<base||!Array.isArray(changes))throw Error('Invalid practice revision')
 let updated=false
 const more=await transact(true,async s=>{
  if((await request(s.get('revision'))||0)!==base)return true // Another tab already synced.
  const sent=new Map(batch.map(({change,token})=>[change.key,token]))
  for(const {key,value,at} of changes){
   if(!/^(deck:|review:|rating:personal\/)[a-z0-9-]+$/.test(key))throw Error('Invalid practice key')
   const marker=await request(s.get('out:'+key))
   if(marker&&marker.token!==sent.get(key))continue // Local write during the request.
   if(value===null)s.delete(key)
   else s.put(value,key)
   if(!sent.has(key)||marker?.at!==at)updated=true
  }
  for(const [key,token] of sent){
   if((await request(s.get('out:'+key)))?.token===token)s.delete('out:'+key)
  }
  s.put(revision,'revision')
  return await request(s.count(range('out:')))>0
 })
 if(updated)window.dispatchEvent(new Event('oc-practice-update'))
 return more
}
async function sync(){
 if(!api)return
 if(running){again=true;return}
 running=true
 try{
  await initialize()
  do{again=false}while(await exchange()||again)
  status('Practice synced')
 }catch(e){
  const reason=({401:'sign in again',409:'revision conflict',413:'storage limit reached',422:'invalid data'})[e.status]
  status(reason?'Practice sync paused · '+reason:'Practice sync pending')
 }finally{running=false}
}
export function startPracticeSync(send){
 if(!userId||!globalThis.indexedDB||api)return
 api=send
 window.addEventListener('online',sync)
 window.addEventListener('focus',sync)
 window.setInterval(()=>{if(!document.hidden)sync()},60000)
 sync()
}
