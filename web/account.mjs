const art={
 cloud:'<path fill="#119bdc" d="M20 55a16 16 0 0 1-2-32 21 21 0 0 1 40 3 15 15 0 0 1-1 30Z"/><path fill="#30bbff" d="M20 51a16 16 0 0 1-2-32 21 21 0 0 1 40 3 15 15 0 0 1-1 30Z"/><path d="m26 34 8 7 15-16" fill="none" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>',
 wifi:'<path d="M8 22Q38-3 68 22M18 34Q38 16 58 34M30 46Q38 40 46 46M38 57h.1"/>',
 book:'<path d="M38 16Q23 7 8 10v39q18-3 30 6 12-9 30-6V10Q53 7 38 16v38"/>',
 desktop:'<rect x="8" y="6" width="60" height="40" rx="5"/><path d="M38 46v10M24 57h28"/>',
 phone:'<rect x="21" y="3" width="34" height="58" rx="6"/><path d="M35 52h6"/>'
}
function element(tag,text,cls){
 const e=document.createElement(tag)
 if(text)e.textContent=text
 if(cls)e.className=cls
 return e
}
function graphic(name){
 const span=element('span')
 span.innerHTML='<svg viewBox="0 0 76 64" aria-hidden="true" fill="none" stroke="'+(name==='cloud'?'none':'white')+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="6">'+art[name]+'</svg>'
 return span.firstChild
}
function button(text,fn,cls='smallbtn'){
 const b=element('button',text,cls)
 b.type='button'
 b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){report(e.message,true)}finally{b.disabled=false}}
 return b
}
let note
function report(msg,error=false){note.textContent=msg;note.className=error?'error':'statusline'}
function info(title,subtitle){
 const div=element('div',null,'grow')
 div.append(element('strong',title),element('small',subtitle))
 return div
}
function row(group,kind,color,title,subtitle,action){
 const r=element('div',null,'row'),badge=element('span',null,'stamp '+color)
 if(art[kind])badge.append(graphic(kind))
 else badge.textContent=kind
 r.append(badge,info(title,subtitle))
 if(action)r.append(action)
 group.append(r)
}
export function dashboard(dialog,state,actions){
 const {user,tab,courses,devices,users,subtitle,pending}=state
 const head=element('div',null,'bar'),tabs=element('div',null,'tabs')
 head.append(element('h2','Settings'),button('×',()=>dialog.close(),'close'))
 head.lastChild.setAttribute('aria-label','Close account')
 for(const label of ['General',...(hosted?['Account','Library','Devices']:[]),...(user?.admin?['Admin']:[])]){
  const b=button(label,()=>actions.open(label),'switch')
  b.setAttribute('aria-selected',String(label===tab));tabs.append(b)
 }
 note=element('div',null,'statusline');note.setAttribute('role','status')
 dialog.replaceChildren(head,tabs,note)
 const group=()=>{const g=element('div',null,'group');dialog.append(g);return g}
 const heading=t=>dialog.append(element('h3',t))
 if(tab==='General')return actions.general(dialog)
 if(tab==='Account'){
  const hero=element('div',null,'hero')
  hero.append(graphic('cloud'),info(pending?'Sync pending':'All caught up',subtitle),button('Sync now',actions.sync,'blue'))
  dialog.append(hero)
  heading('My courses')
  const g=group()
  if(!courses.length)row(g,'book','purple','No courses yet','Install a course to start learning.')
  for(const c of courses)row(g,c.icon==='wifi'?'wifi':'book',c.icon==='wifi'?'':'purple',c.title,c.progress,element('span',c.status,'pill'+(c.status==='Synced'?'':' pending')))
  heading('Signed in as')
  row(group(),user.username[0].toUpperCase(),'avatar green',user.username,location.host,button('Sign out',actions.logout))
 }else if(tab==='Devices'){
  heading('Connected devices')
  dialog.append(element('p','Revoking a session stops future sync. Offline files stay on that device.'))
  const g=group()
  for(const d of devices)row(g,/phone|android|ios/i.test(d.name)?'phone':'desktop','',d.name,d.expiry,d.id===user.device_id?element('span','This device','pill'):button('Revoke',()=>actions.revoke(d.id),'smallbtn danger'))
 }else if(tab==='Admin'){
  actions.policy(dialog)
  heading('Server members')
  dialog.append(element('p','Manage access to this server. Each member has a separate private library.'))
  const g=group()
  for(const u of users)row(g,u.username[0].toUpperCase(),'avatar '+(u.admin?'green':'purple'),u.username,u.admin?'Administrator':u.disabled?'Disabled':'Member',actions.member(u))
  heading('Add a member')
  actions.newMember(dialog)
 }else actions.library(dialog,group)
}

import {storage,userId,switchUser} from './profile.mjs'
import {digest,check,validate} from './format.mjs'
import {startSync} from './sync.mjs'

export const hosted=document.documentElement.hasAttribute('data-hosted')
export const policy=()=>hosted?JSON.parse(storage.policy||'{"repos":false,"blocked":[]}'):{repos:true,blocked:[]}
export async function refreshPolicy(){
 const {repos,blocked}=await api('/profile')
 storage.policy=JSON.stringify({repos,blocked})
}
export async function api(path,method='GET',body){
 const headers={'X-OpenCourse':'1'}
 if(body)headers['Content-Type']='application/json'
 if(userId)headers['X-OpenCourse-User']=userId
 const r=await fetch('/api/v1'+path,{method,headers,body:JSON.stringify(body),cache:'no-store',
  credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)})
 if(!r.ok){
  const messages={400:'Check your entries and try again.',401:['/profile','/password'].includes(path)?'Check your current password.':path==='/login'?'Incorrect username or password.':'Session expired. Sign in again.',
   403:'Access denied. Check your permissions or setup token.',409:'Conflict with existing server data.',429:'Too many attempts. Try again later.',503:'Configure SMTP and the public HTTPS address on the server.',502:'Email delivery failed. Check SMTP settings.'}
  throw Object.assign(Error(messages[r.status]||'Server error '+r.status),{status:r.status})
 }
 const text=await r.text()
 return text?JSON.parse(text):null
}

function credentials(container,mode,done){
 const form=element('form')
 const fields=mode==='password'?[['current','Current password','password'],['password','New password · minimum 12 characters','password']]:[['email','Email','email'],['username','Username','text'],['password','Password · minimum 12 characters','password']]
 for(const [name,title,type] of fields){
  if(mode==='profile'&&name==='username')continue
  const label=element('label',mode==='profile'&&type==='password'?'Current password':title),input=element('input')
  Object.assign(input,{name,type,required:true,autocomplete:type==='password'?(mode==='profile'||name==='current'?'current-password':'new-password'):'off'})
  if(type==='password')input.minLength=12
  label.append(input);form.append(label)
 }
 const submit=element('button',mode==='profile'?'Save email':mode==='password'?'Change password and sign out':'Add member','blue')
 form.append(submit)
 form.onsubmit=async e=>{
  e.preventDefault()
  if(submit.disabled)return
  submit.disabled=true
  try{await done(Object.fromEntries(new FormData(form)))}
  catch(e){report(e.message,true)}finally{submit.disabled=false}
 }
 container.append(form)
}

export async function account({nav,library,busy,reload,installed,preferences,openPicker,zip}){
 const dialog=element('dialog')
 dialog.id='account'
 dialog.setAttribute('aria-label','Settings')
 const link=button('',()=>open('General'),'')
 link.id='accountButton';link.title='Settings';link.setAttribute('aria-label','Settings')
 link.innerHTML='<svg viewBox="0 0 36 36" aria-hidden="true"><g fill="#849cb7"><circle cx="18" cy="18" r="13"/>'+Array.from({length:8},(_,i)=>'<rect x="14" y="1" width="8" height="9" rx="2" transform="rotate('+i*45+' 18 18)"/>').join('')+'</g><circle cx="18" cy="18" r="7" fill="white"/></svg><span>Settings</span>'
 let user,engine,tab,request=0
 const courses=()=>library.installed.map(({key,c})=>({key,title:c.title,icon:c.icon,progress:'Version '+c.version,status:engine?.status(key)||'Pending'}))
 function changed(){
  const pending=courses().some(c=>c.status!=='Synced')
  link.dataset.state=pending?'pending':'synced'
  if(dialog.open&&tab==='Account'&&user)overview()
 }
 function overview(){
  const list=courses(),pending=list.some(c=>c.status!=='Synced')
  dashboard(dialog,{user,tab,courses:list,pending,subtitle:pending?'Changes are saved on this device.':'Progress syncs automatically.'},actions)
  for(const c of list.filter(c=>c.status==='Conflict')){
   dialog.append(button('Restore server progress for '+c.title,async()=>{
    if(confirm('Replace this device’s progress for '+c.title+' with the server copy? Export a backup first to keep local changes.'))await engine.restore(c.key)
   },'smallbtn danger'))
  }
 }
 async function open(next){
  const seq=++request
  tab=next
  if(!dialog.open)dialog.showModal()
  note=element('div','Connecting…')
  dialog.replaceChildren(button('Close',()=>dialog.close()),note)
  try{
   if(!hosted)return dashboard(dialog,{tab},actions)
   if(tab==='General'){dashboard(dialog,{tab,user},actions);if(user)return}
   user=await api('/me')
   if(user.id!==userId)throw Error('Account changed. Reload this tab.')
   const data={}
   if(tab==='Devices')data.devices=(await api('/devices')).map(d=>({...d,expiry:'Expires '+new Date(d.expires*1000).toLocaleDateString()}))
   if(tab==='Admin'){data.users=await api('/admin/users');actions.signup=(await api('/status')).signup}
   if(tab==='Library')data.remote=await api('/library')
   if(seq!==request)return
   if(tab==='Account')return overview()
   dashboard(dialog,{user,tab,...data},{...actions,library:(d,group)=>privateLibrary(group,data.remote)})
  }catch(e){
   if(e.status===401)return switchUser('')
   if(tab==='General')return
   report('Cannot reach your account. '+e.message,true)
  }
 }
 function privateLibrary(group,remote){
  dialog.append(element('p','Upload your own courses or imported ZIP courses to install them on other devices. Install publisher courses from their original repositories to verify updates.'))
  const g=group()
  for(const item of library.installed.filter(i=>i.url==='local'||(policy().repos&&i.url.startsWith('zip:')))){
   row(g,'book','purple',item.c.title,'On this device · '+item.c.version,button('Upload',async()=>{
    if(remote.some(r=>r.key===item.key)&&!confirm('Replace the server copy?'))return
    await api('/library/'+item.key,'PUT',item);await open('Library')
   }))
  }
  if(!g.childElementCount)row(g,'book','purple','No personal courses','Import or build a course in Courses → Create.')
  dialog.append(element('h3','On the server'))
  const server=group()
  for(const r of remote){
   const path='/library/'+r.key
   const buttons=element('div')
   buttons.append(button('Install',async()=>{
    const item=await api(path)
    validate(item.c)
    check(r.key===item.key&&item.key===await digest(new TextEncoder().encode(item.url+'#'+item.c.id)),'Invalid personal course.')
    const result=await (item.url==='local'?library.saveLocal(item.c):library.saveArchive(item.url,item.c,item.sha256))
    dialog.close();installed(result);await engine.sync()
   }),button('Delete',async()=>{
    if(!confirm('Delete '+r.title+' from the server? Installed copies and progress stay available.'))return
    await api(path,'DELETE');await open('Library')
   },'smallbtn danger'))
   row(server,'book','purple',r.title,'Version '+r.version,buttons)
  }
  if(!remote.length)row(server,'book','purple','No uploads yet','Your server library is empty.')
 }
 async function manage(u){
  const path='/admin/users/'+u.id
  const [items,available]=await Promise.all([api(path+'/courses'),api('/library')])
  const box=element('div')
  const done=async(action,body)=>{await api(path+action,'POST',body);await open('Admin');report(body.action==='deny'?'Request denied.':'Reset email sent.')}
  box.append(button('← All members',()=>open('Admin')),element('h3',u.username))
  if(!u.admin){
   box.append(button(u.disabled?'Enable':'Disable',()=>actions.toggle(u)),button(u.repos?'Disable repository imports':'Allow repository imports',async()=>{
    await api(path+'/access','PATCH',{repos:!u.repos});await open('Admin')
   }))
  }
  box.append(element('h3','Password recovery'))
  if(u.has_email&&!u.disabled){
   box.append(button(u.requested?'Approve and send reset':'Send reset email',()=>done('/reset',{action:u.requested?'approve':'send'})))
   if(u.requested)box.append(button('Deny request',()=>done('/reset',{action:'deny'})))
  }else box.append(element('p','Requires an active account with a recovery email.'))
  box.append(element('h3','Course access'),element('p','Blocking stops server access and hides the course on reconnect. Offline copies may remain. Removing a library copy keeps progress.'))
  if(!items.length)box.append(element('p','No synced courses yet.'))
  const course=async(key,action)=>{await api(path+'/courses/'+key,'POST',{action});await manage(u)}
  for(const item of items){
   const buttons=element('div'),blocked=item.status==='Blocked'
   buttons.append(button(blocked?'Allow':'Block',()=>course(item.key,blocked?'allow':'block')))
   if(item.status==='Library')buttons.append(button('Remove',()=>confirm('Remove this server copy?')&&course(item.key,'remove')))
   row(box,'book','purple',item.title,item.status,buttons)
  }
  if(!u.admin){
   box.append(element('h3','Assign from my library'),element('p','Upload personal courses in Settings → Library to make them available here.'))
   for(const c of available.filter(c=>!items.some(i=>i.key===c.key&&i.status!=='Synced')))row(box,'book','purple',c.title,c.version,button('Assign',()=>course(c.key,'assign')))
  }
  dialog.replaceChildren(...Array.from(dialog.children).slice(0,3),box)
 }
 const actions={
  general(d){
   d.append(element('h3','Appearance'))
   preferences(d)
   d.append(element('h3','Repositories'),button('Manage repositories',()=>{dialog.close();openPicker('Sources')}))
   if(policy().repos)zip(d)
   else d.append(element('p','Repository imports are disabled by your administrator.'))
   if(hosted){
    d.append(element('h3','Account settings'),button('Progress and sign out',()=>open('Account')))
    const details=element('details');details.append(element('summary','Change recovery email'))
    credentials(details,'profile',async body=>{await api('/profile','PATCH',body);await open('General');report('Email updated.')})
    const change=element('details');change.append(element('summary','Change password'))
    credentials(change,'password',async body=>{await api('/password','POST',body);switchUser('')})
    d.append(details,change)
   }
  },
  policy(d){
   d.append(button(actions.signup?'Turn off signups':'Allow signups',async()=>{
    await api('/admin/policy','PATCH',{signup:!actions.signup});await open('Admin')
   }))
  },
  member:u=>button(u.requested?'Reset requested':'Manage',()=>manage(u)),

  open,sync:async()=>{await engine.sync();if(tab==='Account')overview()},
  logout:async()=>{await api('/logout','POST',{});switchUser('')},
  revoke:async id=>{if(confirm('Sign this device out?')){await api('/devices/'+id,'DELETE');await open('Devices')}},
  toggle:async u=>{await api('/admin/users/'+u.id,'PATCH',{disabled:!u.disabled});await open('Admin')},
  newMember:d=>credentials(d,'member',async body=>{await api('/admin/users','POST',body);await open('Admin')})
 }

 document.body.append(dialog);nav.append(link)
 if(hosted){
  api('/me').then(u=>user=u).catch(()=>{})
  engine=startSync({library,api,busy,reload,changed})
  changed()
 }
}
