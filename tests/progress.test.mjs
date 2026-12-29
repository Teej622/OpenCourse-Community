import '../web/progress.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const {pack,unpack,journal,append}=globalThis.OCProgress
const scope='a'.repeat(64)
function example(){
 const first={id:0,o:[2,1,3,0],p:0,g:false,seed:65,points:20}
 const run={k:'unit0q0',version:2,timed:false,i:0,items:[first],streak:1,end:Date.now()+10000}
 const data={courseId:'course',version:'1.0.0',layout:[['u',[['l',['q']]]]],
  wifi:{v:1,best:1,run,runs:[structuredClone(run)],stats:{0:{done:true,earned:true,firstTime:120}},game:{badges:{first:true},bonus:10},readDone:{unit0q0:true},focus:{left:5}}}
 return pack(data,scope,{quiet:true,sound:false})
}
test('lossless per-course round trip, including active item and rewards',()=>{
 const backup=example()
 assert.deepEqual(unpack(JSON.parse(JSON.stringify(backup)),scope,'course'),backup.data)
 assert.throws(()=>unpack(backup,'other','course'))
 assert.throws(()=>unpack(backup,scope,'different'))
})
test('malformed state cannot be restored',()=>{
 for(const mutate of [
  w=>w.run.i=2,w=>w.run.k='constructor',w=>w.run.items[0].o=[0,1,1,2],
  w=>w.run.items[0].id=12,w=>w.best='123',w=>w.runs[0].badges=['<img>'],
  w=>w.game.badges=JSON.parse('{"__proto__":true}'),w=>w.stats[0].done=1,
  w=>w.focus.left=-2,w=>w.script='bad'
 ]){
  const backup=example();mutate(backup.data.wifi)
  assert.throws(()=>unpack(backup,scope,'course'))
 }
})
test('event identity survives retry and rejects conflicting data',()=>{
 const j=journal(),event={id:crypto.randomUUID(),device:crypto.randomUUID(),at:1,type:'answer',target:'q',result:0,xp:20}
 assert(append(j,event))
 assert(!append(j,structuredClone(event)))
 assert.throws(()=>append(j,{...event,xp:100}))
 assert.equal(j.events.length,1)
 for(let i=0;i<1024;i++)append(j,{...event,id:crypto.randomUUID()})
 assert.equal(j.compacted,1)
 assert.equal(j.events.length,1024)
})
test('publisher schedules preserve legacy intervals and reject invalid FSRS data',()=>{
 const backup=example()
 const state={minutes:1,due:60001,count:1,at:1}
 backup.data.wifi.srs={q:state}
 assert.deepEqual(unpack(backup,scope,'course').wifi.srs.q,state)
 state.fsrs={stability:0.5,difficulty:5.1,state:1,steps:1,lapses:0}
 assert.deepEqual(unpack(backup,scope,'course').wifi.srs.q,state)
 for(const invalid of [{lapses:-1},{difficulty:11},{steps:3},{stability:0},{state:0},{extra:1}]){
  const copy=structuredClone(backup)
  Object.assign(copy.data.wifi.srs.q.fsrs,invalid)
  assert.throws(()=>unpack(copy,scope,'course'))
 }
})
