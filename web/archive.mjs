import {compatible,check,manifest,summary,validate,digest} from './format.mjs'

// Read only bounded, single-disk ZIP32 collections. Never extract filesystem paths.
const limit=32_000_000
const decoder=new TextDecoder('utf-8',{fatal:true})
const crcTable=Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)
 return n
})
async function unpack(data,method,size,crc){
 const result=new Uint8Array(size)
 let offset=0,sum=-1
 let stream=new Blob([data]).stream()
 if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
 const reader=stream.getReader()
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   check(offset+value.length<=size,'ZIP expands beyond declared size')
   result.set(value,offset);offset+=value.length
   for(const b of value)sum=(sum>>>8)^crcTable[(sum^b)&255]
  }
 }finally{await reader.cancel()}
 check(offset===size&&((sum^-1)>>>0)===crc,'Damaged ZIP entry')
 return result
}
export async function archive(file,anki=false){
 check(file.size>=22&&file.size<=limit,'Choose a ZIP up to 32 MB.')
 const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer)
 const u=i=>view.getUint16(i,true),v=i=>view.getUint32(i,true)
 const valid=ok=>check(ok,anki?'Unsupported or damaged Anki package.':'Unsupported or damaged ZIP. Include only repository.json and course JSON files.')
 let end=bytes.length-22
 while(end>=Math.max(0,bytes.length-65557)&&v(end)!==0x06054b50)end--
 valid(end>=0&&v(end)===0x06054b50&&end+22+u(end+20)===bytes.length&&!v(end+4))
 const count=u(end+10),start=v(end+16)
 valid(count===u(end+8)&&count<=(anki?20000:103)&&start+v(end+12)===end)
 let pos=start,total=0,folder
 const files=new Map()
 for(let i=0;i<count;i++){
  valid(v(pos)===0x02014b50)
  const n=u(pos+28),path=decoder.decode(bytes.slice(pos+46,pos+46+n))
  const method=u(pos+10),packed=v(pos+20),size=v(pos+24),local=v(pos+42),crc=v(pos+16)
  valid(!(u(pos+8)&1)&&[0,8].includes(method)&&v(local)===0x04034b50&&method===u(local+8)&&!(u(local+6)&1))
  valid(!path.includes('..')&&!/[\\:\u0000-\u001f]/.test(path)&&!path.startsWith('/')&&path.split('/').length<=2)
  const name=path.split('/').pop(),root=path.slice(0,path.length-name.length)
  if(anki&&!['collection.anki2','collection.anki21','collection.anki21b','media'].includes(path)&&!/^(0|[1-9]\d{0,5})$/.test(path)){pos+=46+n+u(pos+30)+u(pos+32);continue}
  folder??=root
  valid(folder===root&&n===u(local+26)&&decoder.decode(bytes.slice(local+30,local+30+n))===path)
  const off=local+30+n+u(local+28)
  pos+=46+n+u(pos+30)+u(pos+32)
  valid(off+packed<=start&&pos<=end)
  if(!name){valid(!size);continue}
  valid((anki||/^[a-z][a-z0-9-]{0,62}\.json$/.test(name))&&!files.has(name))
  total+=size
  valid(total<=limit&&size<=(anki?limit:name==='repository.json'?250000:name==='signature.json'?1024:4000000))
  files.set(name,await unpack(bytes.subarray(off,off+packed),method,size,crc))
 }
 if(anki){valid(pos===end);return files}
 valid(pos===end&&files.has('repository.json'))
 const parse=b=>JSON.parse(decoder.decode(b))
 const data=manifest(parse(files.get('repository.json')))
 const entries=[]
 files.delete('repository.json');files.delete('signature.json')
 for(const entry of data.courses){
  check(compatible(entry),entry.title+' requires OpenCourse '+entry.minClient+' or newer.')
  const name=entry.id+'.json',bytes=files.get(name)
  check(bytes&&await digest(bytes)===entry.sha256,'Missing or changed course: '+entry.id)
  const c=parse(bytes),stats=validate(c)
  check(JSON.stringify(summary(c))===JSON.stringify(summary(entry))&&stats.questions===entry.questions&&stats.minutes===entry.minutes,'Course metadata mismatch')
  entries.push({c,sha256:entry.sha256});files.delete(name)
 }
 valid(!files.size&&entries.length>0)
 return {name:data.name,entries}
}
