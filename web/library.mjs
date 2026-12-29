// The library owns version, trust and installation policy. UI and transport are adapters.
import {compatible,validate,check,digest,newer} from './format.mjs'
// Preserve the first client's storage namespace for progress, permissions and sync.
export const legacyOfficial='https://raw.githubusercontent.com/Teej622/OpenCourse-Community/main/web'
export const identity=(url,official)=>url===official?legacyOfficial:url
export const officialKey='PA7qVfBjIYp/d+dX3cODDeyU5CB8vAs87DbfzUHxHbU='
export function sourceFor(url,official,pin=''){
 return {url,seen:[],pin:url===official?officialKey:pin.trim()}
}
export function restoreSources(storage,official){
 const saved=JSON.parse(storage.sourcesV1||'null')??[sourceFor(official,official)]
 const migrating=saved.some(s=>s.url===legacyOfficial)
 return saved.filter(s=>!migrating||s.url!==official||official===legacyOfficial).map(s=>{
  if(s.url===legacyOfficial)s.url=official
  // Drop the old unsigned default catalog, never the user's installed courses or saves.
  if(s.url===official&&s.pin!==officialKey){
   return {...sourceFor(official,official),seen:s.seen,versions:s.versions,upgrading:true}
  }
  return s
 })
}
export function createLibrary({official,storage,packages,catalog,download}){
 const sources=restoreSources(storage,official)
 let installed=[]
 const reload=async()=>{installed=await packages('getAll')}
 const find=(url,id)=>installed.find(i=>identity(i.url,official)===identity(url,official)&&i.c.id===id)
 function updates(){
  return sources.flatMap(s=>(s.data?.courses||[]).flatMap(c=>{
   const old=find(s.url,c.id)
   if(old)return newer(c.version,old.c.version)?[{s,c,old}]:[]
   if(!s.seen.includes(c.id))return [{s,c}]
   const previous=s.versions?.[c.id]
   return previous&&newer(c.version,previous)?[{s,c,previous}]:[]
  }))
 }
 const pending=new Map()
 async function sync(s){
  if(pending.has(s))return pending.get(s)
  const work=refresh(s).finally(()=>pending.delete(s))
  pending.set(s,work)
  return work
 }
 async function refresh(s){
  try{
   const {data,revision,hash,offline=false}=await catalog(s.url,s.pin,s.revision,s.hash)
   for(const c of data.courses){
    const old=find(s.url,c.id)
    const prev=s.data?.courses.find(x=>x.id===c.id)
    for(const record of [prev,old&&{version:old.c.version,sha256:old.sha256}]){
     if(!record)continue
     check(!newer(record.version,c.version),'Course rollback rejected')
     check(record.version!==c.version||record.sha256===c.sha256,'Changed file without a version increase')
    }
   }
   const next={...s,data,revision,hash,offline,time:Date.now(),error:''}
   if(!s.data&&!s.upgrading)next.seen=data.courses.map(c=>c.id)
   delete next.upgrading
   next.versions??=Object.fromEntries(data.courses.map(c=>[c.id,c.version]))
   const candidate=sources.filter(x=>x!==s).concat(next)
   check(JSON.stringify(candidate).length<900000,'Catalog storage limit reached')
   Object.assign(s,next)
   delete s.upgrading
  }catch(e){s.error=e.message}
 }
 async function add(url,pin){
  check(sources.length<16&&!sources.some(s=>s.url===url),'Duplicate or too many repositories.')
  const s=sourceFor(url,official,pin)
  await sync(s)
  check(s.data,s.error||'Catalog unavailable')
  check(sources.length<16&&!sources.some(x=>x.url===url),'Duplicate or too many repositories.')
  sources.push(s)
 }
 async function save(url,c,sha256,source){
  url=identity(url,official)
  validate(c)
  check(new Blob([JSON.stringify(c)]).size<=4000000,'Course exceeds 4 MB')
  const key=await digest(new TextEncoder().encode(url+'#'+c.id))
  const old=find(url,c.id)
  if(source)check(sources.includes(source)&&source.data.courses.some(x=>x.sha256===sha256&&x.id===c.id),'Catalog changed. Check again.')
  if(old)check(newer(c.version,old.c.version),'Choose a newer course version.')
  const prior=JSON.parse(storage.getItem('save:'+key)||'null')
  if(prior?.wifi?.run)check(!old&&prior.version===c.version,'Finish the active round before updating.')
  const item={url,c,key,sha256}
  await packages('put',item,key)
  if(source){
   if(!source.seen.includes(c.id))source.seen.push(c.id)
   source.versions[c.id]=c.version
  }
  await reload()
  return {item,old}
 }
 async function install(s,c){
  const entry=s.data?.courses.find(x=>x.id===c.id&&x.sha256===c.sha256)
  check(entry,'Catalog changed. Check again.')
  check(compatible(entry),'Requires OpenCourse '+entry.minClient+' or newer.')
  check(!s.pin||s.revision>0,'Check the signed catalog first.')
  return save(s.url,await download(s.url,entry,s.offline),entry.sha256,s)
 }
 return {get installed(){return installed},sources,find,updates,sync,add,reload,install,
  saveArchive:(url,c,sha256)=>{
   check(typeof url==='string'&&url.startsWith('zip:')&&url.length<=80&&/^[a-f0-9]{64}$/.test(sha256),'Invalid archive source.')
   return save(url,c,sha256)
  },
  saveLocal:c=>save('local',c,'local'),
  async remove(key){await packages('delete',key);await reload()}}
}
