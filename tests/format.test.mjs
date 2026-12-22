import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,manifest,summary,newer} from '../web/format.mjs'
const sample=()=>({
 format:1,id:'demo',title:'Practice',version:'1.0.0',level:'Beginner',description:'Addition',
 icon:'book',buddy:'bird',accent:'green',units:[{id:'base',name:'Add one',lessons:[{
 id:'one',name:'Next',title:'Count forward',body:'Two plus one is three.',refs:'Arithmetic',
 questions:Array.from({length:5},(_,i)=>({id:'q'+i,q:i+' + 1?',numeric:true,o:[String(i+1),'','',''],w:'Advance one.'}))
 }]}]
})
test('validate and count',()=>assert.equal(validate(sample()).questions,5))
test('malformed data cannot introduce executable content',()=>{
 for(const mutate of [
  c=>c.script='unsupported',
  c=>c.units[0].lessons[0].body='<script>test</script>',
  c=>c.images={unsafe:'https://example.org/'},
  c=>c.id='../demo',
  c=>c.units[0].lessons[0].questions[1].id='q0',
  c=>c.units[0].lessons[0].questions[0].o[0]='Infinity',
  c=>c.units[0].lessons[0].questions[0].variants=[{callback:'unsupported'}]
 ]){const c=sample();mutate(c);assert.throws(()=>validate(c))}
})
test('catalog IDs and checksum',()=>{
 const c=sample(),item={...summary(c),...validate(c),changes:'First edition',sha256:'a'.repeat(64)}
 const m={format:1,name:'Examples',courses:[item]}
 manifest(m)
 assert.throws(()=>manifest({...m,courses:[item,item]}))
 assert.throws(()=>manifest({...m,courses:[{...item,sha256:'no'}]}))
 assert(newer('1.10.0','1.9.9'));assert(!newer('1.2.0','1.2.0'))
})
