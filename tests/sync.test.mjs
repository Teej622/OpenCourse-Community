import {test} from 'node:test'
import assert from 'node:assert/strict'

const values=new Map([['oc.user',crypto.randomUUID()]])
globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
globalThis.window=Object.assign(new EventTarget(),{setInterval(){}})
const {startSync}=await import('../web/sync.mjs')
const {storage}=await import('../web/profile.mjs')
const c={id:'topic',version:'1.0.0',units:[{id:'unit',lessons:[{id:'lesson',questions:[{id:'question'}]}]}]}
function sample(best=0){
 return {courseId:c.id,version:c.version,layout:[['unit',[['lesson',['question']]]]],
  wifi:{v:1,best,run:null,runs:[],stats:{}},settings:{quiet:false,sound:true},journal:OCProgress.journal()}
}
function setup(){
 const key='a'.repeat(64),save='save:'+key
 values.clear()
 const remote={revision:0,snapshot:null}
 let writes=0,reloads=0
 const api=async(path,method,b)=>{
  assert.equal(path,'/sync')
  if(method==='GET')return remote.revision?[{scope:key,revision:remote.revision}]:[]
  assert.equal(b.scope,key)
  if(b.snapshot){
   if(b.base!==remote.revision)throw Object.assign(Error(),{status:409})
   writes++
   remote.revision++
   remote.snapshot=b.snapshot
  }
  remote.during?.()
  return remote
 }
 const previous=globalThis.setTimeout
 globalThis.setTimeout=()=>{}
 const client=startSync({library:{installed:[{key,c}]},api,busy:()=>false,reload:()=>reloads++,changed(){}})
 globalThis.setTimeout=previous
 return {key,remote,client,writes:()=>writes,reloads:()=>reloads,put:v=>storage.setItem(save,JSON.stringify(v)),read:()=>JSON.parse(storage.getItem(save))}
}
test('upload once, skip acknowledged state, pull remote advancement and guard against late responses',async()=>{
 const {client,key,remote,writes,reloads,put,read}=setup()
 put(sample(2))
 await client.sync()
 assert.equal(client.status(key),'Synced')
 await client.sync()
 assert.equal(writes(),1)
 assert.equal(reloads(),0)
 remote.revision++
 remote.snapshot.wifi.best=4
 await client.sync()
 assert.equal(read().wifi.best,4)
 assert.equal(reloads(),1)
 remote.revision++
 remote.snapshot.wifi.best=5
 remote.during=()=>put(sample(7))
 await client.sync()
 assert.equal(client.status(key),'Pending')
 assert.equal(read().wifi.best,7)
})
test('blank device pulls existing progress, failed validation preserves local state',async()=>{
 const {client,key,remote,writes,put,read}=setup()
 put(sample())
 remote.revision=4
 remote.snapshot=sample(10)
 await client.sync()
 assert.equal(read().wifi.best,10)
 assert.equal(writes(),0)
 remote.revision++
 remote.snapshot.wifi.stats={100:{done:true}}
 await client.sync()
 assert.equal(client.status(key),'Invalid save')
 assert.deepEqual(read().wifi.stats,{})
 await assert.rejects(client.restore(key))
})
test('conflict preserves local work until explicit restore',async()=>{
 const {client,key,remote,put,read}=setup()
 put(sample(9))
 remote.revision=5
 remote.snapshot=sample(6)
 await client.sync()
 assert.equal(client.status(key),'Conflict')
 assert.equal(read().wifi.best,9)
 await client.restore(key)
 assert.equal(read().wifi.best,6)
 assert.equal(client.status(key),'Synced')
})
