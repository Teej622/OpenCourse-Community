import test from 'node:test'
import assert from 'node:assert/strict'
import {createLibrary,officialKey,restoreSources} from '../web/library.mjs'
import {files} from '../web/shell.mjs'
import {existsSync} from 'node:fs'
const official='https://example.org'
function setup(){
 const storage={getItem(){return null}}
 const map=new Map()
 const packages=async(op,v,k)=>op==='put'?map.set(k,v):op==='delete'?map.delete(v):[...map.values()]
 const course={id:'test',version:'1.0.0',title:'Sample',format:1,description:'Demo',accent:'green',level:'Intermediate',buddy:'cat',icon:'wifi',units:[{name:'Basics',id:'one',lessons:[{id:'lesson',name:'Practice',body:'Body',title:'Title',refs:'Notes',questions:Array.from({length:5},(_,i)=>({id:'q'+i,q:'Question '+i,w:'Reason',o:['a','b','c','d']}))}]}]}
 const state={course,sha256:'a',revision:1}
 const catalog=async(url,pin)=>{
  assert.equal(pin,officialKey)
  return {data:{courses:[{...course,sha256:state.sha256}]},revision:state.revision,hash:state.sha256}
 }
 const lib=createLibrary({storage,packages,official,catalog,download:async()=>structuredClone(course)})
 return {lib,storage,state,s:lib.sources[0]}
}
test('unsigned default cache cannot be relabeled verified',()=>{
 const sourcesV1=JSON.stringify([{url:official,data:{name:'legacy'},seen:['test']}])
 const [s]=restoreSources({sourcesV1},official)
 assert.equal(s.data,undefined);assert.equal(s.pin,officialKey)
 assert.deepEqual(restoreSources({sourcesV1:'[]'},official),[])
})
test('immutable versions, active rounds and deferred installation',async()=>{
 const {lib,s,state,storage}=setup()
 await lib.sync(s)
 await lib.install(s,s.data.courses[0])
 state.sha256='b'
 await lib.sync(s)
 assert.match(s.error,/version/);assert.equal(s.hash,'a')
 state.course.version='1.1.0'
 await lib.sync(s)
 assert.equal(lib.updates().length,1)
 storage.getItem=()=>'{"wifi":{"run":{}}}'
 await assert.rejects(lib.install(s,s.data.courses[0]),/active round/)
 assert.equal(lib.installed[0].c.version,'1.0.0')
 storage.getItem=()=>null
 await lib.install(s,s.data.courses[0])
 assert.equal(lib.updates().length,0)
 state.course.version='1.0.0'
 await lib.sync(s)
 assert.match(s.error,/rollback/)
 assert.equal(lib.installed[0].c.version,'1.1.0')
})
test('offline shell exposes only shipped browser assets',()=>{
 for(const file of files)assert(existsSync(new URL('../web/'+file,import.meta.url)),file)
 for(const f of ['server.mjs','sign.mjs','publish.mjs','publisher.pem'])assert(!files.includes(f))
})
