import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {archive} from '../web/archive.mjs'
import {repository,zip} from '../web/export.mjs'
import {validate} from '../web/format.mjs'
import '../web/lesson.js'
const sample=()=>JSON.parse(readFileSync(new URL('../web/blank.json',import.meta.url)))
test('creator export round trips through the library reader with exact IDs',async()=>{
 const c=sample()
 c.units[0].lessons[0].body='## Read\n**あ**\n```\na\n```'
 c.units[0].decks=[{name:'Characters',id:'kana',cards:[{id:'vowel',front:'あ',back:'a'}]}]
 const result=await archive(zip(await repository(c,'New deck')))
 assert.deepEqual(result.entries[0].c,c)
 assert.match(lessonHTML(c.units[0].lessons[0].body,c),/<strong>あ<\/strong>.*<pre><code>a/)
})
test('lesson rendering escapes markup, refuses URL embeds and checks clip signatures',()=>{
 const c=sample()
 const input='<script>run()</script>\n![x](https://example.org)'
 assert.doesNotMatch(lessonHTML(input,c),/<script|src=/)
 c.videos={clip:'data:video/mp4;base64,'+Buffer.from('0000ftypisom0000').toString('base64')}
 validate(c)
 assert.match(lessonHTML('![Local clip](clip)',c),/<video controls/)
 c.videos.clip='data:video/mp4;base64,YQ=='
 assert.throws(()=>validate(c))
 c.videos.clip='https://example.org/clip'
 assert.throws(()=>validate(c))
})
