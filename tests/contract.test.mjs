import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {validate,manifest,summary,digest,newer} from '../web/format.mjs'
const file=path=>readFileSync(new URL(path,import.meta.url))
const sample=()=>({
 format:1,id:'count',title:'Count',description:'Counting',version:'1.0.0',
 level:'Beginner',icon:'book',accent:'green',buddy:'cat',
 units:[{id:'unit',name:'Unit',lessons:[{
  id:'lesson',name:'Look',title:'Count objects',body:'Count one by one.',refs:'Example',
  questions:Array.from({length:5},(_,i)=>({id:'item-'+i,q:'What is '+i+' plus one?',numeric:true,o:[String(i+1),'','',''],w:'Increment the input.'}))
 }]}]
})
const first=c=>c.units[0].lessons[0].questions[0]
test('schemas mirror the public envelope and metadata',async()=>{
 const c=sample()
 const item={...summary(c),...validate(c),sha256:await digest(new TextEncoder().encode(JSON.stringify(c))),changes:'Initial'}
 const m=manifest({format:1,name:'Example',courses:[item]})
 const course=JSON.parse(file('../spec/course.schema.json')),catalog=JSON.parse(file('../spec/repository.schema.json'))
 for(const [schema,doc] of [[course,c],[catalog,m],[catalog.$defs.entry,item]]){
  assert.deepEqual(schema.required.slice().sort(),Object.keys(doc).sort())
  assert.equal(schema.additionalProperties,false)
 }
 assert.deepEqual(validate(c),{questions:5,minutes:22})
 assert(newer('1.10.0','1.9.99'))
})
test('IDs remain stable across reordering, and variants inherit answer type',()=>{
 const c=sample()
 first(c).variants=[{q:'Next after 17?',w:'Add one.',o:['18','','','']}]
 const expected=validate(c)
 c.units[0].lessons[0].questions.reverse()
 assert.deepEqual(validate(c),expected)
})
test('reject ambiguous, unsafe and malformed packages',()=>{
 for(const mutate of [
  c=>c.id='repository',c=>c.id='signature',c=>c.version='01.0.0',
  c=>c.title='bad\ud800',c=>c.images=null,c=>first(c).variants=null,
  c=>first(c).variants=[{q:'Other?',w:'Test',o:['1','2','3','4']}],
  c=>first(c).id='lesson',c=>first(c).q='What is 1 plus one?',
  c=>first(c).img='missing',c=>c.units[0].lessons[0].body='<img src=x>',
  c=>c.units[0].lessons[0].questions.pop(),
  c=>c.units[0].lessons[0].refs='a'.repeat(701)
 ]){
  const c=sample();mutate(c);assert.throws(()=>validate(c))
 }
})
test('embedded diagrams require a complete PNG envelope and bounded dimensions',()=>{
 const bytes=file('../web/icon.png'),c=sample()
 first(c).img='chart'
 c.images={chart:'data:image/png;base64,'+bytes.toString('base64')}
 validate(c)
 for(const b of [bytes.subarray(0,33),Buffer.from(bytes).fill(0,16,20),Buffer.from(bytes).fill(255,16,20)]){
  c.images.chart='data:image/png;base64,'+b.toString('base64')
  assert.throws(()=>validate(c))
 }
})
