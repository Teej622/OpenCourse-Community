import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {digest,validate,manifest,newer,summary} from '../web/format.mjs'
const [dir,name,changes,...flags]=process.argv.slice(2)
if(!dir)throw Error('node publish.mjs DIRECTORY "Repository name" "Release notes"')
const path=join(dir,'repository.json')
const old=existsSync(path)?manifest(JSON.parse(readFileSync(path))):null
const courses=[]
for(const file of readdirSync(dir).filter(f=>f.endsWith('.json')&&!['repository.json','signature.json'].includes(f))){
 const raw=readFileSync(join(dir,file))
 if(raw.length>4000000)throw Error('4 MB course limit')
 const c=JSON.parse(raw),stats=validate(c),sha256=await digest(raw)
 if(c.id+'.json'!==file)throw Error('Filename must match course ID')
 const previous=old?.courses.find(x=>x.id===c.id)
 if(previous&&previous.sha256!==sha256&&!newer(c.version,previous.version))throw Error('Increase the version of '+c.id)
 courses.push({...summary(c),...stats,sha256,changes:previous?.sha256===sha256?previous.changes:changes||'Initial edition'})
 console.log(file,stats)
}
if(existsSync(join(dir,'signature.json')))console.warn('Re-sign the new catalog with sign.mjs before publishing.')
let featured=old?.featured
for(const c of courses){
 const min=old?.courses.find(x=>x.id===c.id)?.minClient
 if(min)c.minClient=min
}
for(const flag of flags){
 if(flag.startsWith('--featured='))featured=flag.slice(11)
 else if(flag.startsWith('--requires=')){
  const pair=flag.slice(11).split(':')
  const c=courses.find(x=>x.id===pair[0])
  if(!c||pair.length!==2)throw Error('Use --requires=course-id:version')
  if(pair[1])c.minClient=pair[1]
  else delete c.minClient
 }else throw Error('Unknown option '+flag)
}
if(featured)courses.sort((a,b)=>Number(b.id===featured)-Number(a.id===featured))
const catalog=manifest({format:1,name:name||old?.name||'OpenCourse',...(featured?{featured}:{}),courses})
const bytes=JSON.stringify(catalog,null,2)+'\n'
if(Buffer.byteLength(bytes)>250000)throw Error('Catalog exceeds 250000 bytes')
writeFileSync(path,bytes)
