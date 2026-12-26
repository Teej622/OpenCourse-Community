import {archive} from './archive.mjs'
import init from './sql.js.mjs'
import {Decompress} from './fzstd.mjs'

function expand(bytes){
 const chunks=[]
 let total=0
 const stream=new Decompress(chunk=>{
  total+=chunk.length
  if(total>32000000)throw Error('Expanded collection exceeds 32 MB')
  chunks.push(chunk.slice())
 })
 stream.push(bytes,true)
 const result=new Uint8Array(total)
 let pos=0
 for(const c of chunks){result.set(c,pos);pos+=c.length}
 return result
}
const plain=s=>s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<br\s*\/?>|<\/div>/gi,'\n').replace(/<[^>]*>|\[sound:[^\]]*\]/gi,'').replace(/&(amp|nbsp|quot|lt|gt|#39);/g,(_,k)=>({amp:'&',nbsp:' ',quot:'"',lt:'<',gt:'>','#39':"'"}[k])).trim()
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
 const decks=new Map()
 let skipped=0,n=0,total=0
 const stmt=db.prepare('SELECT CAST(c.did AS TEXT),n.flds,c.ord FROM cards c JOIN notes n ON n.id=c.nid ORDER BY c.id LIMIT 10001')
 while(stmt.step()){
  if(++n>10000)throw Error('Limit of 10,000 cards per import')
  const [k,text,ord]=stmt.get()
  let [front,back='']=text.split('\x1f').map(plain)
  if(/\{\{c\d+::/.test(front)){
   const fill=hide=>front.replace(/\{\{c(\d+)::(.*?)(?:::(.*?))?\}\}/gs,(_,i,a,h)=>hide&&+i===ord+1?'['+(h||'…')+']':a)
   back=fill(false)+'\n'+back;front=fill(true)
  }else if(ord===1)[front,back]=[back,front]
  else if(ord!==0){skipped++;continue}
  if(!front||!back||front.length+back.length>12000){skipped++;continue}
  total+=front.length+back.length
  if(total>6000000)throw Error('Too much card text')
  if(!decks.has(k))decks.set(k,{name:(names.get(k)||file.name).slice(0,100),cards:[]})
  decks.get(k).cards.push({front,back})
 }
 stmt.free()
 if(!decks.size)throw Error('No supported text cards found')
 postMessage({decks:[...decks.values()],skipped})
 }catch(e){postMessage({error:e.message||'Cannot read Anki package'})}
 finally{db?.close()}
}
