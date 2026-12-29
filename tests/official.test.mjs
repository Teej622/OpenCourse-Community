import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {official,liveRoot,catalog,download,normalize} from '../web/sources.mjs'
import {manifest,compatible} from '../web/format.mjs'
import {officialKey,restoreSources,legacyOfficial,identity} from '../web/library.mjs'
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url))
test('legacy progress scopes, pin and catalog history follow public repository',()=>{
 const old={url:legacyOfficial,pin:officialKey,seen:['blank'],revision:3}
 const [source]=restoreSources({sourcesV1:JSON.stringify([old])},official)
 assert.deepEqual(source,{...old,url:official})
 assert.equal(identity(official,official),old.url)
 for(const url of [legacyOfficial,'Teej622/OpenCourse-Courses',liveRoot+'/repository.json'])assert.equal(normalize(url),official)
})
test('live signed catalog, offline bootstrap and rejection of a damaged response',async t=>{
 const requests=[]
 let mode='online'
 t.mock.method(globalThis,'fetch',async url=>{
  requests.push(url)
  if(url.startsWith('https:')){
   assert.ok(url.startsWith(liveRoot+'/'))
   if(mode==='offline')throw new Error('network')
   if(mode==='corrupt'&&url.endsWith('repository.json'))return new Response('{}')
  }
  return new Response(read(url.split('/').pop()))
 })
 const live=await catalog(official)
 assert.ok(live.revision>=4)
 const featured=live.data.courses.find(x=>x.id===live.data.featured)
 assert.equal((await download(official,featured)).id,featured.id)
 assert.ok(requests.every(r=>r.startsWith(liveRoot+'/')))
 mode='offline'
 const offline=await catalog(official)
 assert.equal(offline.offline,true)
 assert.deepEqual(offline.data,live.data)
 await assert.rejects(catalog(official,officialKey,live.revision,live.hash),/reach repository/)
 mode='corrupt'
 await assert.rejects(catalog(official),/signature mismatch/)
})
test('catalog compatibility is per course, with stable versions after beta and rc',async()=>{
 const data=JSON.parse(read('repository.json'))
 assert.equal(compatible({}),true)
 for(const minClient of ['0.0.3-beta.1','0.0.3-beta.2','0.0.2'])assert.ok(compatible({minClient},'0.0.3-beta.2'))
 for(const minClient of ['0.0.3','0.0.3-rc.1','0.0.3-beta.10','0.1.0'])assert.equal(compatible({minClient},'0.0.3-beta.2'),false)
 data.courses[0].minClient='9.9.9'
 manifest(data)
 await assert.rejects(download(official,data.courses[0]),/Requires OpenCourse/)
 data.courses[0].minClient='1.2'
 assert.throws(()=>manifest(data),/minimum/)
 assert.throws(()=>manifest({...JSON.parse(read('repository.json')),featured:'not-there'}),/Featured/)
})
