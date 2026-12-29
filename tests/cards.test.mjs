import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {courseDecks,queue,rate,intervals,practiceStats,limitQueue} from '../web/cards.mjs'
import {validate} from '../web/format.mjs'
test('FSRS learning, graduation, lapse and legacy schedule migration',()=>{
 const good=rate(null,2,100)
 assert.equal(good.due,600100)
 assert.deepEqual(intervals(good,good.due),[1,6,2880,5760])
 const graduated=rate(good,2,good.due)
 assert.equal(graduated.fsrs.state,2)
 assert.equal(graduated.minutes,2880)
 const lapse=rate(graduated,0,graduated.due)
 assert.equal(lapse.minutes,10)
 assert.equal(lapse.fsrs.lapses,1)
 assert.equal(lapse.fsrs.state,3)
 assert.ok(lapse.fsrs.stability<graduated.fsrs.stability)
 assert.equal(lapse.count,3)
 assert.throws(()=>rate(good,4))
 const legacy={at:100,due:86400100,count:5,minutes:1440}
 const next=rate(legacy,2,legacy.due)
 assert.equal(next.count,6)
 assert.ok(next.fsrs.stability>0)
})
test('preview and rating use the same scheduler and preserve prior card data',()=>{
 let card=null,now=1741453200000
 for(let i=0;i<10;i++){
  const old=structuredClone(card)
  const options=intervals(card,now)
  const next=options.map((_,grade)=>rate(card,grade,now))
  assert.deepEqual(next.map(c=>c.minutes),options)
  assert.deepEqual(card,old)
  card=next[[1,2,2,3,0][i%5]]
  now=card.due
 }
})
test('streak uses local calendar dates and 30-day retention excludes new cards',()=>{
 const date=n=>new Date(2026,2,9+n,12).getTime()
 const events=[{at:date(-30),grade:0},{at:date(-29),grade:2},
  {at:date(-2),grade:3},{at:date(-1),grade:0},{at:date(-1),grade:1}]
 assert.deepEqual(practiceStats(events,date(0)),{total:0,learned:0,streak:2,repeats:4,retention:75})
 events.push({at:date(0),grade:0,newCard:true})
 assert.deepEqual(practiceStats(events,date(0)),{total:1,learned:1,streak:3,repeats:4,retention:75})
 assert.equal(practiceStats(events,date(2)).streak,0)
 assert.equal(practiceStats([],date(1)).retention,null)
})
test('daily limits count new ratings toward both quotas and permit review-only mode',()=>{
 const cards=[{state:{}},{},{}]
 assert.deepEqual(limitQueue(cards,{total:2,learned:1},{total:4,learned:3}),cards.slice(0,2))
 assert.deepEqual(limitQueue(cards,{total:0,learned:0},{total:4,learned:0}),cards.slice(0,1))
 assert.deepEqual(limitQueue(cards,{total:4,learned:1},{total:4,learned:3}),[])
})
test('legacy chapters and shared cards across three scopes',()=>{
 const c=JSON.parse(readFileSync(new URL('../web/blank.json',import.meta.url)))
 const decks=()=>courseDecks({c,key:'course'})
 assert.equal(queue(decks(),{}).length,5)
 const u=c.units[0],l=u.lessons[0]
 for(const [i,x] of [c,u,l].entries())x.decks=[{id:'deck'+i,name:'Deck',cards:[{id:'kana',front:'あ',back:'a'}]}]
 validate(c)
 assert.equal(decks()[2].chapter,l.id)
 assert.equal(queue(decks(),{}).length,1)
 const states={'course/kana':rate(null,0,0)}
 assert.equal(queue(decks(),states,59999).length,0)
 c.decks[0].cards.unshift({id:'new',front:'い',back:'i'})
 assert.equal(queue(decks(),states,60000)[0].c.id,'kana')
 l.decks[0].cards[0].front='different'
 assert.throws(()=>validate(c),/Shared card/)
})
