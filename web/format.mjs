// OpenCourse 1: data only. Reject unknown keys at every level.
export const icons=['wifi','network','book','science','code','music']
export const accents=['green','blue','purple','mint','orange','pink']
export const slug=/^[a-z][a-z0-9-]{0,62}$/
export function check(ok,msg){if(!ok)throw Error(msg)}
function object(o,keys){
 check(o&&typeof o==='object'&&!Array.isArray(o)&&[null,Object.prototype].includes(Object.getPrototypeOf(o)),'Expected plain object')
 for(const k of Object.keys(o))check(keys.split(' ').includes(k),'Unsupported field '+k.slice(0,50))
}
function list(a,n,min=1){check(Array.isArray(a)&&a.length>=min&&a.length<=n,'Expected '+min+'–'+n+' entries');return a}
function str(v,n=120){check(typeof v==='string'&&v.length<=n*2&&v.trim()&&Array.from(v).length<=n&&!/[\ud800-\udfff]/u.test(v)&&!/[\x00-\x08\x0b-\x1f\u202a-\u202e\u2066-\u2069]|<\/?[a-z!][^>]*>/i.test(v),'Invalid or unsafe text: '+(typeof v==='string'?v.slice(0,50):typeof v))}
function id(v,seen){
 check(typeof v==='string'&&slug.test(v)&&!Object.hasOwn(Object.prototype,v)&&!seen.has(v),'Invalid or duplicate ID '+(typeof v==='string'?v.slice(0,64):typeof v))
 seen.add(v)
}
export const meta='id title description level version icon accent buddy'
export const summary=c=>Object.fromEntries(meta.split(' ').map(k=>[k,c[k]]))
function metadata(c,seen){
 id(c.id,seen);check(!['repository','signature'].includes(c.id),'Reserved course ID');str(c.title,70);str(c.description,450);str(c.level,30)
 check(typeof c.version==='string'&&/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(c.version),'Use a version like 1.0.0')
 check(icons.includes(c.icon)&&accents.includes(c.accent)&&['bird','cat','bear'].includes(c.buddy),'Unknown appearance option')
}
function size(value,limit){
 check(new TextEncoder().encode(JSON.stringify(value)).length<=limit,'Document exceeds size limit')
}
export const clientVersion='0.0.3-beta.2'
const clientPattern=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-(beta|rc)\.([1-9]\d{0,5}))?$/
function parts(version){
 const match=typeof version==='string'&&clientPattern.exec(version)
 check(match,'Invalid minimum client version')
 const [,major,minor,patch,channel,n]=match
 return [+major,+minor,+patch,channel==='beta'?0:channel==='rc'?1:2,Number(n||0)]
}
export function compatible(entry,version=clientVersion){
 if(entry.minClient===undefined)return true
 const a=parts(version),b=parts(entry.minClient)
 for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i]
 return true
}
export function manifest(m){
 object(m,'format name courses featured')
 check(m.format===1,'Unsupported catalog format');str(m.name,70)
 const seen=new Set()
 for(const c of list(m.courses,100)){
  object(c,meta+' sha256 questions minutes changes minClient')
  if(c.minClient!==undefined)parts(c.minClient)
  metadata(c,seen);str(c.changes,600)
  check(typeof c.sha256==='string'&&/^[a-f0-9]{64}$/.test(c.sha256),'Invalid checksum')
  for(const k of ['questions','minutes'])check(Number.isSafeInteger(c[k])&&c[k]>0&&c[k]<=10000,'Invalid '+k)
 }
 if(m.featured!==undefined)check(seen.has(m.featured),'Featured course missing from catalog')
 size(m,250000)
 return m
}
export function validate(c){
 object(c,meta+' format units images videos decks')
 check(c.format===1,'Unsupported course format');metadata(c,new Set())
 const images=c.images===undefined?{}:c.images,names=new Set()
 let pixels=0
 check(images&&typeof images==='object'&&!Array.isArray(images)&&Object.keys(images).length<=32,'Invalid images')
 for(const [k,v] of Object.entries(images)){
  id(k,names)
  check(typeof v==='string'&&v.length<=1200000&&/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(v),'Only inline PNG images')
  const bytes=Uint8Array.from(atob(v.slice(22)),ch=>ch.charCodeAt(0)),d=new DataView(bytes.buffer)
  check(bytes.length>=57&&d.getUint32(8)===13&&d.getUint32(12)===0x49484452,'Invalid PNG header')
  const width=d.getUint32(16),height=d.getUint32(20)
  pixels+=width*height
  check(width&&height&&width<=3000&&height<=3000&&pixels<=32000000,'Invalid image size')
  let end=false,hasData=false
  for(let i=8;i+12<=bytes.length;){
   const n=d.getUint32(i),kind=d.getUint32(i+4)
   check(n<=bytes.length-i-12&&kind!==0x6163544c,'Malformed or animated PNG')
   if(kind===0x49444154&&n)hasData=true
   i+=12+n
   if(kind===0x49454e44){end=n===0&&i===bytes.length;break}
  }
  check(end&&hasData,'Incomplete PNG')
 }
 if(c.videos!==undefined){
  const videos=c.videos
  check(videos&&typeof videos==='object'&&!Array.isArray(videos)&&Object.keys(videos).length<=8,'Invalid videos')
  for(const [key,v] of Object.entries(videos)){
   id(key,names)
   check(typeof v==='string'&&v.length<=3600000&&/^data:video\/(mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/.test(v),'Use inline MP4 or WebM')
   const raw=atob(v.split(',')[1])
   check(raw.length>=16&&(v.startsWith('data:video/mp4;')?raw.slice(4,8)==='ftyp':raw.startsWith('\x1a\x45\xdf\xa3')),'Invalid video header')
  }
 }
 const seen=new Set(),prompts=new Set()
 const shared=new Map()
 function decks(parent){
  if(parent.decks===undefined)return
  for(const d of list(parent.decks,100,0)){
   object(d,'id name cards');id(d.id,seen);str(d.name,100)
   for(const card of list(d.cards,5000)){
    object(card,'id front back');str(card.front,3000);str(card.back,5000)
    const value=JSON.stringify([card.front,card.back])
    if(shared.has(card.id))check(shared.get(card.id)===value,'Shared card content differs')
    else{id(card.id,seen);shared.set(card.id,value)}
   }
  }
 }
 decks(c)
 let count=0,seconds=0
 for(const u of list(c.units,10)){
  object(u,'id name lessons decks');id(u.id,seen);str(u.name,65)
  decks(u)
  let start=count;seconds+=360
  for(const l of list(u.lessons,5)){
   object(l,'id name title body refs questions decks');id(l.id,seen);str(l.name,65);str(l.title);str(l.body,12000);str(l.refs,700);seconds+=90
   decks(l)
   for(const q of list(l.questions,60)){
    object(q,'id q o w numeric clue variants img');id(q.id,seen);count++
    if(q.img!==undefined)check(Object.hasOwn(images,q.img),'Missing diagram')
    if(q.numeric!==undefined)check(typeof q.numeric==='boolean','Bad numeric flag')
    seconds+=q.numeric?100:40
    for(const v of [q,...list(q.variants===undefined?[]:q.variants,10,0)]){
     if(v!==q)object(v,'q o w clue')
     str(v.q,2500);str(v.w,3000);if(v.clue!==undefined)str(v.clue,900)
     const prompt=JSON.stringify([v.q.trim(),q.img||''])
     check(!prompts.has(prompt),'Duplicate question '+v.q.slice(0,55));prompts.add(prompt)
     const a=list(v.o,4,4)
     if(q.numeric)check(typeof a[0]==='string'&&a[0].length<=1200&&/^-?\d+(\.\d+)?$/.test(a[0])&&Number.isFinite(+a[0])&&a.slice(1).every(x=>x===''),'Invalid numeric answer')
     else {a.forEach(x=>str(x,1200));check(new Set(a.map(x=>x.trim())).size===4,'Use four distinct answers')}
    }
   }
  }
  check(count-start>=5,'Each module needs five questions')
 }
 check(count<=1000,'Too many questions')
 size(c,4000000)
 return {questions:count,minutes:Math.ceil(seconds/60+Math.min(count,20)*1.2)}
}
export const newer=(a,b)=>a.localeCompare(b,'en',{numeric:true})>0
export async function digest(bytes){
 const sum=crypto.subtle?new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)):
  (await import('./browser-crypto.mjs')).sha256(new Uint8Array(bytes))
 return Array.from(sum,x=>x.toString(16).padStart(2,'0')).join('')
}
