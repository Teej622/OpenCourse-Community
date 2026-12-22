import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {archive} from '../web/archive.mjs'
import {digest,summary,validate} from '../web/format.mjs'
const c={format:1,id:'sample',title:'One',description:'Practice',level:'Intro',version:'1.0.0',icon:'book',accent:'blue',buddy:'bird',
 units:[{id:'u',name:'Addition',lessons:[{id:'l',name:'Add',title:'Add one',body:'Increment',refs:'Counting',questions:Array.from({length:5},(_,i)=>({id:'q'+i,q:i+' plus 1?',o:[String(i+1),'20','30','40'],w:'Increment'}))}]}]}
const raw=JSON.stringify(c),sha256=await digest(new TextEncoder().encode(raw))
const {questions,minutes}=validate(c)
const catalog=JSON.stringify({format:1,name:'Test',courses:[{...summary(c),questions,minutes,sha256,changes:'New'}]})
function zip(...items){
 const out=spawnSync('python3',['-c',`
import json,sys,zipfile
with zipfile.ZipFile(sys.stdout.buffer,'w',zipfile.ZIP_DEFLATED) as z:
 for name,content in json.load(sys.stdin):
  z.writestr(name,content)
`],{input:JSON.stringify(items)})
 assert.equal(out.status,0)
 return new Blob([out.stdout])
}
test('ZIP accepts one folder and checks manifest, paths, duplicates and checksums',{skip:process.platform==='win32'},async()=>{
 const m=['collection/repository.json',catalog],f=['collection/sample.json',raw]
 assert.deepEqual(await archive(zip(m,f)),{name:'Test',entries:[{c,sha256}]})
 for(const bad of [zip(m),zip(m,f,f),zip(m,f,['../extra.json','{}']),zip(m,[f[0],raw+' ']),zip(m,f,['collection/executable.js',''])]){
  await assert.rejects(archive(bad))
 }
})
