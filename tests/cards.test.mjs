import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {courseDecks,queue,rate,intervals} from '../web/cards.mjs'
import {validate} from '../web/format.mjs'
test('ratings, lapses and long review intervals',()=>{
 const good=rate(null,2,100)
 assert.equal(good.due,86400100)
 assert.deepEqual(intervals(good),[1,2880,4320,5760])
 assert.deepEqual(rate(good,0,200),{due:60200,minutes:1,count:2,at:200})
 assert.throws(()=>rate(good,4))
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
