import {storage,prefix} from './profile.mjs'
import {account,policy,hosted,refreshPolicy} from './account.mjs'
window.profilePrefix=prefix
import {practice} from './practice.mjs'
import {archive} from './archive.mjs'
import {compatible,validate,newer,digest,check} from './format.mjs'
import {catalog,download,normalize,official,packages,putCollection} from './sources.mjs'
import {legacyOfficial,identity,createLibrary} from './library.mjs'
import {editor} from './editor.mjs'
const $=s=>document.querySelector(s)
const svg=path=>'<svg viewBox="0 0 40 40" aria-hidden="true">'+path+'</svg>'
const frame=$('iframe'), picker=$('dialog'),nav=$('nav')
const icons={
 home:['Learn','<path fill="#ffb426" d="M6 17h28v17q0 3-4 3H10q-4 0-4-3z"/><path fill="#ef5743" d="M2 16 17 4q3-3 6 0l15 12q3 6-4 6L20 11 6 22q-7 0-4-6"/><rect fill="#905035" x="15" y="23" width="10" height="14" rx="4"/>'],
 drill:['Practice','<g transform="rotate(-38 20 20)" fill="#9861ed"><rect x="1" y="16" width="38" height="8" rx="4"/><rect x="6" y="7" width="8" height="26" rx="4"/><rect x="26" y="7" width="8" height="26" rx="4"/><path stroke="#c59aff" stroke-width="3" d="M15 18h10"/></g>'],
 notes:['Notes','<path fill="#00b892" d="M2 7q9-3 18 1 9-4 18-1v28q-9-3-18 1-9-4-18-1z"/><path fill="#81f0cd" d="M5 4q8-2 14 2v24q-6-4-14-2zm30 0q-8-2-14 2v24q6-4 14-2z"/><path stroke="white" stroke-width="3" d="M8 11h8m8 0h8M8 17h8m8 0h8"/>'],
 progress:['Stats','<rect fill="#ff8db1" x="3" y="19" width="9" height="17" rx="3"/><rect fill="#ff5185" x="16" y="5" width="9" height="31" rx="3"/><rect fill="#ff749b" x="29" y="12" width="9" height="24" rx="3"/>'],
 library:['Courses','<rect x="3" y="3" width="15" height="15" rx="5" fill="#17b7fc"/><rect x="22" y="3" width="15" height="15" rx="5" fill="#73ce00"/><rect x="3" y="22" width="15" height="15" rx="5" fill="#ffb128"/><rect x="22" y="22" width="15" height="15" rx="5" fill="#b578fb"/>']
}
for(const [id,[label,path]] of Object.entries(icons)){

 const b=document.createElement('button')
 b.title=label;b.setAttribute('aria-label',label);b.id=id
 b.innerHTML=svg(path)+'<span>'+label+'</span>'
 b.onclick=()=>{
  if(id==='drill')return cards.open()
  if(id==='library')return openPicker()
  cards.close()
  if(frame.hidden)return openPicker()
  frame.contentWindow.postMessage({studyTab:id},location.origin)
 }
 nav.append(b)
}
const panel=$('#panel'),notice=$('#notice')
const library=createLibrary({official,storage,packages,catalog,download})
const {sources,find,updates,sync}=library
const permitted=key=>!policy().blocked.includes(key)
const visible=()=>library.installed.filter(i=>permitted(i.key))
if(hosted){
 const poll=async()=>{
  const old=storage.policy
  try{await refreshPolicy();if(old!==storage.policy)location.reload()}
  catch(e){if(e.status===401)location.reload()}
 }
 setInterval(()=>{if(!document.hidden)poll()},45000)
 window.addEventListener('online',poll)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
}
const cards=practice(frame,visible)
await library.reload()
let view='Library',checking=false,first=true
function el(tag,text,cls){
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text)n.textContent=text
 return n
}
function button(label,act,cls='action'){
 const b=el('button',label,cls)
 b.type='button'
 b.onclick=async()=>{
  b.disabled=true
  try{notice.textContent='';await act()}catch(err){notice.textContent=err.message}finally{b.disabled=false}
 }
 return b
}
function status(){
 storage.sourcesV1=JSON.stringify(sources)
 const changes=updates(),b=$('#library')
 b.dataset.count=changes.length||''
 b.setAttribute('aria-label',changes.length?'Courses, '+changes.length+' updates':'Courses')
 b.title=changes.length?'Updates: '+changes.map(x=>x.c.title).join(', '):'Courses'
 $('#welcome p').textContent=checking?'Checking your repositories…':'Choose a course to begin.'
}
function activate(item){
 cards.close()
 check(permitted(item.key),'Course disabled by administrator.')
 validate(item.c)
 window.currentKey=item.key;window.currentCourse=item.c
 storage.courseKey=item.key
 $('#welcome').hidden=true;frame.hidden=false
 frame.src='/learn.html'
 picker.close()
}
function landing(){
 cards.close()
 const item=visible().find(i=>i.key===storage.courseKey)||visible()[0]
 if(item)activate(item)
 else{
  frame.hidden=true;frame.removeAttribute('src');$('#welcome').hidden=false
  window.currentKey=null
 }
}
function finishInstall({item,old}){
 status()
 if(!old||item.key===window.currentKey)activate(item)
 else openPicker('Library')
}
async function install(s,c){
 check(permitted(await digest(new TextEncoder().encode(identity(s.url,official)+'#'+c.id))),'Course disabled by administrator.')
 notice.textContent='Checking '+c.title+'…'
 finishInstall(await library.install(s,c))
}
async function refresh(){
 if(checking)return
 checking=true;status()
 await Promise.all(sources.map(sync))
 checking=false;status()
 if(!hosted&&first&&!library.installed.length&&!storage.initialized){
  storage.initialized='yes'
  const s=sources.find(s=>s.url===official),c=s?.data?.courses.find(c=>c.id===s.data.featured&&compatible(c))
  if(c&&!library.installed.length&&!picker.open&&permitted(await digest(new TextEncoder().encode(identity(s.url,official)+'#'+c.id)))){
   try{await install(s,c)}catch(e){s.error=e.message}
  }
 }
 if(!library.installed.length&&!picker.open&&first)openPicker('Browse')
 first=false
 if(picker.open&&['Browse','Updates'].includes(view))openPicker(view)
}
function badge(c){
 const n=el('span',null,'badge '+c.accent)
 n.innerHTML=svg(({wifi:'<path fill="none" stroke="white" stroke-width="5" stroke-linecap="round" d="M3 13q17-15 34 0M9 20q11-10 22 0M15 27q5-5 10 0M20 34h.1"/>',network:'<path stroke="white" stroke-width="3" fill="none" d="M20 12v9M7 30V20h26v10"/><g fill="white"><rect x="13" y="3" width="14" height="11" rx="3"/><rect x="1" y="26" width="13" height="11" rx="3"/><rect x="26" y="26" width="13" height="11" rx="3"/></g>'})[c.icon]||icons.notes[1])
 if(['music','code','science'].includes(c.icon))n.textContent={music:'♫',code:'{}',science:'⚛'}[c.icon]
 return n
}
function row(c,s,old){
 const box=el('section',null,'entry')
 const body=el('div')
 body.append(el('strong',c.title),el('small',c.level+' · '+c.questions+' questions · ~'+c.minutes+' min'),el('p',c.description))
 const update=old&&newer(c.version,old.c.version)
 if(update)body.append(el('small',old.c.version+' → '+c.version+' · '+c.changes,'change'))
 else body.append(el('small','v'+c.version))
 const blocked=!compatible(c)
 if(blocked)body.append(el('small','Requires OpenCourse '+c.minClient+' or newer.','warning'))
 if(s.data.featured===c.id)body.append(el('small','Featured course','change'))
 const action=button(blocked?(old?'Open installed':'Update app'):update?'Update':old?'Open':'Install',()=>old&&(!update||blocked)?activate(old):install(s,c))
 action.disabled=blocked&&!old
 box.append(badge(c),body,action)
 panel.append(box)
}
function repoLabel(s){
 panel.append(el('h3',s.data?.name||'Repository'),el('small',s.url))
 panel.append(el('small',s.pin?(s.revision?'Verified publisher · revision '+s.revision:'Verification pending'):'Unverified publisher',s.revision?'change':''))
 if(s.offline)panel.append(el('small','Offline starter catalog · reconnect to check for updates.','warning'))
 if(s.error)panel.append(el('p',s.error+' Last saved copy retained.','warning'))
}
function openPicker(next='Library'){
 view=typeof next==='string'?next:'Library'
 const tabs=$('#tabs')
 panel.replaceChildren();tabs.replaceChildren();notice.textContent=''
 for(const name of ['Library','Browse','Updates','Sources','Create']){
  const b=button(name+(name==='Updates'&&updates().length?' ('+updates().length+')':''),()=>openPicker(name),'tab')
  b.classList.toggle('on',name===view);tabs.append(b)
 }
 if(!picker.open)picker.showModal()
 picker.scrollTop=0
 if(view==='Library'){
  if(sources.some(s=>s.error))panel.append(el('small','A repository is unavailable. Check Updates for details.'))
  const tiles=el('div');tiles.id='tiles';panel.append(tiles)
  for(const i of visible()){
   const wrap=el('div',null,'tile'+(i.key===window.currentKey?' selected':''))
   const b=button(i.c.title,()=>activate(i),'')
   b.prepend(badge(i.c));b.title=i.url===legacyOfficial?official:i.url
   const remove=button('Remove',async()=>{
    if(!confirm('Remove '+i.c.title+' from this device? Progress will be kept.'))return
    await library.remove(i.key)
    if(window.currentKey===i.key)landing()
    status();openPicker()
   },'remove')
   wrap.append(b,el('small','v'+i.c.version),remove);tiles.append(wrap)
  }
  const add=button('Add course',()=>openPicker('Browse'),'')
  add.prepend(el('span','+','badge add'));const w=el('div',null,'tile');w.append(add);tiles.append(w);if(policy().repos)zip(panel)
 }else if(view==='Browse'){
  for(const s of sources){
   repoLabel(s)
   for(const c of s.data?.courses||[])row(c,s,find(s.url,c.id))
  }
  if(policy().repos){panel.append(button('+ Add repository',()=>openPicker('Sources')));zip(panel)}
 }else if(view==='Updates'){
  panel.append(button(checking?'Checking…':'Check now',refresh))
  for(const s of sources){
   repoLabel(s)
   panel.append(el('small',s.time?'Last checked '+new Date(s.time).toLocaleString():'No successful check yet'))
   const changes=updates().filter(x=>x.s===s)
   if(!changes.length&&!s.error)panel.append(el('p','Up to date'))
   for(const {c,old,previous} of changes){
    if(!old)panel.append(el('small',previous?'Catalog update · '+previous+' → '+c.version+' · '+c.changes:'New course'))
    row(c,s,old)
   }
   if(changes.some(x=>!x.old))panel.append(button('Mark catalog changes as seen',()=>{s.seen=s.data.courses.map(c=>c.id);s.versions=Object.fromEntries(s.data.courses.map(c=>[c.id,c.version]));status();openPicker('Updates')}))
  }
 }else if(view==='Sources'){
  if(policy().repos){
  panel.append(el('h3','Add repository'),el('p','Enter a GitHub owner/repo or an HTTPS folder serving repository.json with browser access enabled.'))
  const input=el('input');input.placeholder='owner/repo or https://…';input.setAttribute('aria-label','Repository URL')
  const pin=el('input')
  pin.placeholder='Publisher public key (optional)'
  pin.setAttribute('aria-label','Publisher public key')
  pin.maxLength=44
  const add=button('Add repository',async()=>{
   notice.textContent='Validating catalog…'
   await library.add(normalize(input.value),pin.value)
   status();openPicker('Browse')
  })
  panel.append(input,el('p','For signed sources, get the public key directly from the publisher. Leave blank only if you accept an unverified source.'),pin,add)
  zip(panel)
  }else panel.append(el('p','Repository imports are disabled by your administrator.'))
  for(const s of sources){
   repoLabel(s)
   panel.append(button('Disconnect',()=>{
    if(!confirm('Stop checking this repository? Installed courses stay available.'))return
    sources.splice(sources.indexOf(s),1);status();openPicker('Sources')
   },'remove'))
  }
 }else editor(panel,notice,async c=>finishInstall(await library.saveLocal(c)))
}
$('#close').onclick=()=>picker.close()
$('#choose').onclick=()=>openPicker()
picker.onclick=e=>{const r=picker.getBoundingClientRect();if(e.target===picker&&(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right))picker.close()}
window.addEventListener('message',e=>{
 if(e.source!==frame.contentWindow||e.origin!==location.origin)return
 if(e.data?.picker)return openPicker()
 if(!e.data?.page||cards.active)return
 for(const b of nav.children)b.classList.toggle('active',b.id===(e.data.page==='exam'?'drill':e.data.page))
 document.querySelector('aside').hidden=e.data.page==='play'||e.data.modal
})
account({nav,library:{get installed(){return visible()},saveLocal:library.saveLocal,saveArchive:library.saveArchive},preferences,openPicker,zip,busy:()=>document.querySelector('aside').hidden,reload:key=>{if(key===window.currentKey)frame.src='/learn.html'},installed:finishInstall})
landing();refresh()
setInterval(()=>{if(!document.hidden)refresh()},30*60*1000)
window.addEventListener('online',refresh)
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&sources.some(s=>Date.now()-(s.time||0)>1800000))refresh()})

function preferences(target){
 const prefs=JSON.parse(storage.displayV1||'{}')
 const settings=el('details')
 settings.open=true
 settings.append(el('summary','Display settings'))
 const theme=el('select'),label=el('label','Theme')
 theme.append(new Option('Sky blue','sky'),new Option('Violet','violet'))
 theme.value=prefs.theme||'sky'
 theme.onchange=()=>{prefs.theme=theme.value;storage.displayV1=JSON.stringify(prefs);applyDisplay()}
 label.append(theme);settings.append(label)
 for(const [key,label] of [['large','Larger lesson text'],['motion','Reduce motion'],['compact','Compact desktop navigation'],['focus','Hide study sidebar']]){
  const option=el('label'),input=el('input')
  input.type='checkbox';input.checked=!!prefs[key]
  input.onchange=()=>{
   prefs[key]=input.checked
   storage.displayV1=JSON.stringify(prefs)
   applyDisplay()
  }
  option.append(input,document.createTextNode(label));settings.append(option)
 }
 target.append(settings)
}
function applyDisplay(){
 const prefs=JSON.parse(storage.displayV1||'{}')
 document.body.classList.toggle('ocean',prefs.theme==='violet')
 frame.contentDocument?.body?.classList.toggle('ocean',prefs.theme==='violet')
 document.body.classList.toggle('compact',!!prefs.compact)
 for(const key of ['large','motion','focus'])frame.contentDocument?.body?.classList.toggle(key,!!prefs[key])
}
frame.addEventListener('load',applyDisplay)
applyDisplay()
function zip(target){
 const input=el('input'),label=el('label','Import a library ZIP'),msg=el('p')
 input.type='file';input.accept='.zip,application/zip'
 label.className='zipload';label.append(input)
 msg.setAttribute('role','status')
 target.append(label,msg)
 input.onchange=async()=>{
  if(!input.files.length)return
  input.disabled=true
  try{
   check(policy().repos,'Imports disabled')
   msg.textContent='Checking library…'
   const {name,entries}=await archive(input.files[0])
   const url='zip:'+name,items=[]
   for(const {c,sha256} of entries){
    const key=await digest(new TextEncoder().encode(url+'#'+c.id)),old=find(url,c.id)
    check(permitted(key),'Course disabled by administrator.')
    if(old?.sha256===sha256)continue
    check(!old||newer(c.version,old.c.version),'Choose a newer version of '+c.title)
    check(!JSON.parse(storage.getItem('save:'+key)||'null')?.wifi?.run,'Finish the active round before updating.')
    items.push({c,key,url,sha256})
   }
   if(!items.length){msg.textContent='Already installed.';return}
   msg.textContent=''
   if(!confirm('Install '+items.length+' courses from “'+name+'”? This offline publisher is unverified.'))return
   await putCollection(items);await library.reload()
   document.querySelector('#account')?.close()
   status();activate(items.find(i=>i.key===window.currentKey)||items[0])
  }catch(e){msg.textContent=e.message;msg.className='warning'}
  finally{input.disabled=false;input.value=''}
 }
}
