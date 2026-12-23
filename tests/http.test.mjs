import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {verifyCatalog} from '../web/signing.mjs'
import {officialKey} from '../web/library.mjs'
import '../web/progress.js'

test('HTTP without subtle or randomUUID verifies signed courses and rejects edits',async t=>{
 const original=globalThis.crypto
 const property=Object.getOwnPropertyDescriptor(globalThis,'crypto')
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:original.getRandomValues.bind(original)}})
 t.after(()=>Object.defineProperty(globalThis,'crypto',property))
 const read=f=>readFileSync(new URL('../web/'+f,import.meta.url))
 const bytes=read('repository.json'),proof=JSON.parse(read('signature.json'))
 assert.equal((await verifyCatalog(bytes,proof,officialKey)).revision,proof.revision)
 await assert.rejects(verifyCatalog(Buffer.concat([bytes,Buffer.from(' ')]),proof,officialKey),/signature mismatch/)
 const epoch=OCProgress.journal().epoch
 assert.match(epoch,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
 assert.notEqual(OCProgress.uuid(),epoch)
})
