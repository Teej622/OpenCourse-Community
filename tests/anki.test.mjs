import test from 'node:test'
import assert from 'node:assert/strict'
import {noteCard,mediaNames,mediaData,templateConfig,appendMedia} from '../web/anki-cards.mjs'

const bytes=s=>new TextEncoder().encode(s)
const blob=(id,s)=>[id*8+2,s.length,...s]
test('named fields, conditional sections, reversed and cloze cards',()=>{
 const templates=[['{{Word}}','{{FrontSide}}<hr>{{Reading}}<br>{{#Hint}}{{Hint}}{{/Hint}}{{^Hint}}No hint{{/Hint}}'],
  ['{{Reading}}','{{Word}}'],['{{Hint}}','{{Reading}}']]
 const model={templates,names:['Word','Reading','Hint']}
 const note='花\x1fはな\x1fflower'
 assert.deepEqual(noteCard(note,0,model),{front:'花',back:'はな\nflower'})
 assert.deepEqual(noteCard(note,1,model),{front:'はな',back:'花'})
 assert.deepEqual(noteCard(note,2,model),{front:'flower',back:'はな'})
 assert.equal(noteCard('花\x1fはな\x1f',0,model).back,'はな\nNo hint')
 const cloze={templates:[['{{cloze:Text}}','{{cloze:Text}}<br>{{Extra}}']],names:['Text','Extra']}
 assert.deepEqual(noteCard('{{c1::a}} {{c2::b::hint}}\x1fextra',1,cloze),{front:'a [hint]',back:'a b\nextra'})
 assert.deepEqual(noteCard('a\x1fb',1),{front:'b',back:'a'})
})
test('legacy and protobuf metadata with invalid data rejected',()=>{
 assert.equal(mediaNames(bytes('{"2":"cat.png"}'),false).get('cat.png'),'2')
 assert.equal(mediaNames(bytes('{"2":"../cat.png"}'),false).size,0)
 assert.equal(mediaNames(new Uint8Array(blob(1,blob(1,bytes('a.mp3')))),true).get('a.mp3'),'0')
 assert.deepEqual(templateConfig(new Uint8Array([...blob(1,bytes('{{A}}')),...blob(2,bytes('{{B}}')),64,128,1])),['{{A}}','{{B}}'])
 assert.throws(()=>mediaNames(new Uint8Array([10,150]),true))
 assert.throws(()=>mediaNames(bytes('{"0":[] }'),false))
})
test('media references are parsed into bounded side-specific IDs',()=>{
 const text='<script>bad()</script>始め<img src="my%20image.png" onerror="bad()">\x1fstart[sound:play.wav]<style>p{}</style>'
 assert.deepEqual(noteCard(text,0,null,(name,image)=>image&&name==='my image.png'?'0':name==='play.wav'?'1':undefined),{
  front:'始め',back:'start',frontMedia:['0'],backMedia:['1']
 })
 assert.equal(noteCard('<img src="https://bad.invalid">\x1fanswer',0),null)
 assert.deepEqual(noteCard('[sound:1.wav]\x1fanswer',0,null,()=>'0'),{front:'[Media]',frontMedia:['0'],back:'answer'})
 assert.equal(mediaData(bytes('<svg onload=bad()>')),null)
 assert.equal(mediaData(bytes('RIFF0000WAVE1234')).startsWith('data:audio/wav;base64,'),true)
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+c2l4AAAAASUVORK5CYII=','base64')
 assert.match(mediaData(image),/^data:image\/png;/)
 image.writeUInt32BE(100000,16)
 assert.equal(mediaData(image),null)
 const media={0:'https://bad.invalid',1:'data:image/svg+xml;base64,AAAA',2:'data:image/png;base64,AAAA'}
 appendMedia(null,{media},{frontMedia:['0','1','2']},'front')
})
