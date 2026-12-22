import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {catalog,download} from '../web/sources.mjs'
import {verifyCatalog,message} from '../web/signing.mjs'
const run=(script,...args)=>execFileSync(process.execPath,[script+'.mjs',...args],{cwd:join(import.meta.dirname,'../tools'),encoding:'utf8',stdio:'pipe'}).trim()

test('publisher and browser agree on signed catalog bytes and revision history',async t=>{
 const root=mkdtempSync(join(tmpdir(),'oc-sign-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const key=join(root,'ephemeral.pem'), dir=join(root,'courses')
 mkdirSync(dir)
 const pin=run('sign','keygen',key)
 assert.throws(()=>run('sign','keygen',key))
 assert.throws(()=>run('sign','sign',key,root))
 const course={format:1,id:'sample',title:'One',description:'Practice',level:'Intro',version:'1.0.0',icon:'book',accent:'blue',buddy:'bird',
  units:[{id:'u',name:'Addition',lessons:[{id:'l',name:'Add',title:'Add one',body:'Increment',refs:'Counting',questions:Array.from({length:5},(_,i)=>({id:'q'+i,q:i+' plus 1?',numeric:true,o:[String(i+1),'','',''],w:'Increment'}))}]}]}
 const path=join(dir,'sample.json')
 writeFileSync(path,JSON.stringify(course))
 run('publish',dir)
 run('sign','sign',key,dir)
 const source='https://example.org/demo'
 const files=new Map()
 function refresh(){
  for(const name of ['repository.json','signature.json','sample.json'])files.set(source+'/'+name,readFileSync(join(dir,name)))
 }
 refresh()
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(opts.credentials,'omit')
  assert.equal(opts.redirect,'error')
  return files.has(url)?new Response(files.get(url)):new Response(null,{status:404})
 })
 const first=await catalog(source,pin)
 assert.equal(first.revision,1)
 assert.deepEqual(await download(source,first.data.courses[0]),course)
 assert.deepEqual(await catalog(source,pin,1,first.hash),first)
 assert.equal((await catalog(source)).revision,0)
 await assert.rejects(catalog(source,'',1,first.hash),/publisher key/)
 await assert.rejects(catalog(source,pin,2,first.hash),/stale/)
 await assert.rejects(catalog(source,pin,1,'a'.repeat(64)),/conflicting/)
 const other=run('sign','keygen',join(root,'other.pem'))
 await assert.rejects(catalog(source,other),/signature mismatch/)
 files.set(source+'/repository.json','{}')
 await assert.rejects(catalog(source,pin),/signature mismatch/)
 refresh()
 files.delete(source+'/signature.json')
 await assert.rejects(catalog(source,pin),/404/)
 files.set(source+'/sample.json','{}')
 await assert.rejects(download(source,first.data.courses[0]),/Checksum/)
 course.version='1.0.1'
 writeFileSync(path,JSON.stringify(course))
 assert.throws(()=>run('sign','sign',key,dir))
 run('publish',dir)
 run('sign','sign',key,dir)
 refresh()
 const second=await catalog(source,pin,1,first.hash)
 assert.equal(second.revision,2)
 assert.notEqual(first.hash,second.hash)
})
test('reject malformed proofs before accepting catalog data',async()=>{
 for(const revision of [0,-1,1.5,'2',Number.MAX_SAFE_INTEGER+1])assert.throws(()=>message(revision,'a'.repeat(64)))
 await assert.rejects(verifyCatalog(new Uint8Array(),{revision:2,signature:'',other:1},''),/signature file/)
 await assert.rejects(verifyCatalog(new Uint8Array(),{revision:2,signature:''},'wrong'),/publisher key/)
})
