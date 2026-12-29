import {legacyOfficial,officialKey} from './library.mjs'
import {prefix} from './profile.mjs'
import {verifyCatalog} from './signing.mjs'
import {compatible,manifest,validate,digest,summary,check} from './format.mjs'
export const official='https://github.com/teej622/opencourse-courses'
export const liveRoot='https://raw.githubusercontent.com/Teej622/OpenCourse-Courses/main'
const bundled=Symbol('bundled')
class Unavailable extends Error{}
const gh=/^https:\/\/github\.com\/([\w-]+\/[\w.-]+)$/i
export function normalize(raw){
 let v=raw.trim().replace(/\/repository\.json$/,'').replace(/\/+$/,'')
 if(/^[\w-]+\/[\w.-]+$/.test(v))v='https://github.com/'+v
 const url=new URL(v)
 check(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash,'Use an HTTPS repository or catalog folder without credentials.')
 if(url.href===legacyOfficial)return official
 if([liveRoot.toLowerCase(),liveRoot.toLowerCase().replace('/main','/head')].includes(url.href.toLowerCase()))return official
 if(url.hostname==='github.com'){
  v=url.href.replace(/\.git$/,'')
  check(gh.test(v),'Use github.com/owner/repository')
  return v.toLowerCase()===official.toLowerCase()?official:v.toLowerCase()
 }
 return url.href.replace(/\/+$/,'')
}
async function read(source,file,max){
 const repo=source===bundled?null:normalize(source).match(gh)?.[1]
 const opts={cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(source===official?8500:22000),referrerPolicy:'no-referrer'}
 const root=source===bundled?'':source===official?liveRoot:repo?'https://raw.githubusercontent.com/'+repo+'/HEAD':source
 let r
 try{r=await fetch(root+'/'+file,opts)}catch{throw new Unavailable('Could not reach repository.')}
 if(!r.ok)throw new Unavailable('Cannot read '+file+' (HTTP '+r.status+').')
 let n=0;const reader=r.body.getReader(),chunks=[]
 while(true){
  const {value,done}=await reader.read()
  if(done)break
  n+=value.length
  if(n>max){await reader.cancel();throw Error('File too large')}
  chunks.push(value)
 }
 return new Blob(chunks).arrayBuffer()
}
const parse=a=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(a))
export async function catalog(source,pin='',lastRevision=0,lastHash=''){
 source=normalize(source)
 if(source===official)pin=officialKey
 try{return await loadCatalog(source,pin,lastRevision,lastHash)}
 catch(e){
  // A damaged or conflicting signature must never trigger a downgrade.
  if(source!==official||!pin||lastRevision||!(e instanceof Unavailable))throw e
  return {...await loadCatalog(bundled,pin,0,''),offline:true}
 }
}
async function loadCatalog(source,pin,lastRevision,lastHash){
 const bytes=await read(source,'repository.json',250000)
 if(!pin){
  check(!lastRevision&&!lastHash,'A previously verified catalog requires a publisher key')
  return {data:manifest(parse(bytes)),revision:0,hash:''}
 }
 const proof=parse(await read(source,'signature.json',1024))
 const result=await verifyCatalog(bytes,proof,pin,lastRevision,lastHash)
 if(source===official)check(result.revision>=4,'Official catalog predates the public repository.')
 return {data:manifest(parse(bytes)),...result}
}
export async function download(source,entry,offline=false){
 check(compatible(entry),'Requires OpenCourse '+entry.minClient+' or newer.')
 check(/^[a-z][a-z0-9-]{0,62}$/.test(entry.id),'Invalid course ID')
 const url=normalize(source),file=entry.id+'.json'
 let bytes
 try{bytes=await read(offline&&url===official?bundled:url,file,4000000)}
 catch(e){
  if(url!==official||offline||!(e instanceof Unavailable))throw e
  // A cached package must still match the verified catalog exactly.
  bytes=await read(bundled,file,4000000)
 }
 check(await digest(bytes)===entry.sha256,'Checksum mismatch. Refresh this repository before installing.')
 const course=parse(bytes),stats=validate(course)
 check(JSON.stringify(summary(course))===JSON.stringify(summary(entry))&&stats.questions===entry.questions&&entry.minutes===stats.minutes,'Catalog and package disagree')
 return course
}
let db
function database(){return db??=new Promise((resolve,reject)=>{
 const req=indexedDB.open('OpenCourseLibrary'+prefix,1)
 req.onupgradeneeded=()=>req.result.createObjectStore('packages')
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
})}
export async function packages(method,...args){
 const conn=await database()
 return new Promise((resolve,reject)=>{
  const tx=conn.transaction('packages','readwrite')
  const req=tx.objectStore('packages')[method](...args)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error)
 })
}

export async function putCollection(items){
 const conn=await database()
 return new Promise((resolve,reject)=>{
  const tx=conn.transaction('packages','readwrite')
  tx.oncomplete=()=>resolve()
  tx.onabort=()=>reject(tx.error)
  try{for(const item of items)tx.objectStore('packages').put(item,item.key)}
  catch(err){tx.abort();reject(err)}
 })
}
