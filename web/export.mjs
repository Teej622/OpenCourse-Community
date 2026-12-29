import {validate,summary,digest,manifest} from './format.mjs'
const bytes=s=>new TextEncoder().encode(s)
export async function repository(c,changes){
 const stats=validate(c),body=bytes(JSON.stringify(c))
 const entry={...summary(c),...stats,sha256:await digest(body),changes}
 const catalog=manifest({format:1,name:c.title,courses:[entry]})
 return [['repository.json',bytes(JSON.stringify(catalog,null,2))],[c.id+'.json',body]]
}
// ZIP32, stored entries. Offsets and checksums cover the exact bytes in the catalog.
export function zip(entries){
 const data=[],directory=[]
 let offset=0
 for(const [name,body] of entries){
  const file=bytes(name)
  let crc=-1
  for(const byte of body){
   crc^=byte
   for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  const header=new Uint8Array(30),h=new DataView(header.buffer)
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,33,true)
  h.setUint32(14,~crc,true);h.setUint32(18,body.length,true);h.setUint32(22,body.length,true);h.setUint16(26,file.length,true)
  const record=new Uint8Array(46),r=new DataView(record.buffer)
  r.setUint32(0,0x02014b50,true);r.setUint16(4,20,true);record.set(header.subarray(4),6);r.setUint32(42,offset,true)
  data.push(header,file,body);directory.push(record,file)
  offset+=30+file.length+body.length
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer)
 e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true)
 e.setUint32(12,directory.reduce((n,x)=>n+x.length,0),true);e.setUint32(16,offset,true)
 return new Blob([...data,...directory,end],{type:'application/zip'})
}
