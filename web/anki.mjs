import {archive} from './archive.mjs'
import init from './sql.js.mjs'
import {Decompress} from './fzstd.mjs'

import {mediaData,mediaNames,noteCard,templateConfig} from './anki-cards.mjs'

function expand(bytes,limit=32000000){
 const chunks=[]
 let total=0
 const stream=new Decompress(chunk=>{
  total+=chunk.length
  if(total>limit)throw Error('Expanded Anki data exceeds size limit')
  chunks.push(chunk.slice())
 })
 stream.push(bytes,true)
 const result=new Uint8Array(total)
 let pos=0
 for(const c of chunks){result.set(c,pos);pos+=c.length}
 return result
}
self.onmessage=async({data:file})=>{
 let db
 try{
 const files=await archive(file,true)
 const bytes=files.has('collection.anki21b')?expand(files.get('collection.anki21b')):files.get('collection.anki21')||files.get('collection.anki2')
 if(!bytes)throw Error('Missing Anki collection')
 const SQL=await init()
 db=new SQL.Database(bytes)
 db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
 const rows=q=>db.exec(q)[0]?.values||[]
 const tables=new Set(rows("SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE 'CREATE TABLE%'").flat())
 if(!tables.has('notes')||!tables.has('cards'))throw Error('Invalid Anki database')
 const names=new Map()
 if(tables.has('decks')){
  for(const [k,v] of rows('SELECT CAST(id AS TEXT),name FROM decks LIMIT 1000'))names.set(k,v.replaceAll('\x1f',' / '))
 }else{
  for(const [k,v] of Object.entries(JSON.parse(rows('SELECT decks FROM col LIMIT 1')[0][0])))names.set(k,v.name)
 }
 const models=new Map()
 function model(id){
  if(!models.has(id))models.set(id,{names:[],templates:[]})
  return models.get(id)
 }
 const has=(table,key)=>rows("PRAGMA table_info("+table+")").some(row=>row[1]===key)
 if(tables.has('fields')&&tables.has('templates')){
  for(const [id,ord,name] of rows('SELECT CAST(ntid AS TEXT),ord,name FROM fields WHERE ord BETWEEN 0 AND 255 LIMIT 10000')){
   model(id).names[ord]=name
  }
  for(const [id,ord,config] of rows('SELECT CAST(ntid AS TEXT),ord,config FROM templates WHERE ord BETWEEN 0 AND 255 LIMIT 10000')){
   model(id).templates[ord]=templateConfig(config)
  }
 }else if(tables.has('col')&&has('col','models')){
  const raw=rows('SELECT models FROM col LIMIT 1')[0]?.[0]
  if(raw)for(const [id,m] of Object.entries(JSON.parse(raw))){
   if(!Array.isArray(m.flds)||!Array.isArray(m.tmpls)||m.flds.length>256||m.tmpls.length>256)continue
   model(id).names=m.flds.map(f=>f.name)
   model(id).templates=m.tmpls.map(t=>[t.qfmt||'',t.afmt||''])
  }
 }
 const modern=files.has('collection.anki21b'),manifest=files.get('media')
 const media=mediaNames(modern&&manifest?expand(manifest,4000000):manifest,modern)
 const cached=new Map(),missing=new Set()
 let remaining=12000000,stored=0
 function resolve(name,image){
  const id=media.get(name)
  if(id===undefined||!files.has(id)){missing.add(name);return}
  if(!cached.has(id)){
   const data=files.get(id)
   let src=null
   if(remaining>0&&data.length<=2100000){
    try{
     const raw=modern?expand(data,Math.min(remaining,2000000)):data
     if(raw.length<=remaining){remaining-=raw.length;src=mediaData(raw)}
    }catch{/* A corrupt or oversized attachment does not discard the deck. */}
   }
   cached.set(id,src)
  }
  if(cached.get(id)?.startsWith(image?'data:image/':'data:audio/'))return id
  missing.add(name)
 }
 const decks=new Map()
 let skipped=0,n=0,total=0
 const mid=has('notes','mid')?'CAST(n.mid AS TEXT)':'NULL'
 const stmt=db.prepare('SELECT CAST(c.did AS TEXT),n.flds,c.ord,'+mid+' FROM cards c JOIN notes n ON n.id=c.nid ORDER BY c.id LIMIT 10001')
 while(stmt.step()){
  if(++n>10000)throw Error('Limit of 10,000 cards per import')
  const [k,text,ord,modelId]=stmt.get()
  const card=noteCard(text,ord,models.get(modelId),resolve)
  if(!card){skipped++;continue}
  total+=card.front.length+card.back.length
  if(total>6000000)throw Error('Too much card text')
  if(!decks.has(k))decks.set(k,{name:(names.get(k)||file.name).slice(0,100),cards:[]})
  const deck=decks.get(k)
  for(const id of [...card.frontMedia||[],...card.backMedia||[]]){
   deck.media??={}
   if(!Object.hasOwn(deck.media,id)){
    stored+=cached.get(id).length
    if(stored>16100000)throw Error('Attached media exceeds 12 MB. Import smaller decks separately.')
    deck.media[id]=cached.get(id)
   }
  }
  deck.cards.push(card)
 }
 stmt.free()
 if(!decks.size)throw Error('No supported cards found')
 postMessage({decks:[...decks.values()],skipped,missingMedia:missing.size})
 }catch(e){postMessage({error:e.message||'Cannot read Anki package'})}
 finally{db?.close()}
}
