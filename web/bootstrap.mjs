import {api,refreshPolicy,hosted} from './account.mjs'
import {userId,switchUser,storage} from './profile.mjs'

if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js',{type:'module'}).catch(console.warn)
function node(tag,text,cls){
 const e=document.createElement(tag);e.textContent=text||'';e.className=cls||'';return e
}
async function welcome(){
 document.body.className='entrypage'
 const page=node('section','','authcard')
 document.body.replaceChildren(page)
 let status,reset=location.hash.match(/^#reset=([a-f0-9-]{72})$/)?.[1]
 if(reset)history.replaceState(null,'',location.pathname)
 function render(mode,details,message=''){
  const signup=mode==='signup',login=mode==='login',setup=mode==='setup'
  const form=node('form'),notice=node('p',message,'feedback')
  notice.setAttribute('role','status')
  const logo=node('div','opencourse','wordmark'),img=node('img')
  img.src='/icon.png';img.alt='';logo.prepend(img)
  const title={signup:'Create your account',login:'Welcome back!',setup:'Set up your server',forgot:'Forgot your password?',reset:'Choose a new password'}[mode]
  page.replaceChildren(logo,node('h1',title))
  if(setup)page.append(node('p','You’re the first member. Enter the administrator token from the server’s startup logs.'))
  if(mode==='forgot')page.append(node('p','Ask your administrator to approve a password reset. We’ll send a link to your account email after approval.'))
  if(signup&&!status.initialized)page.append(node('p','The first account becomes the server administrator.'))
  function field(label,name,type,autocomplete){
   const wrap=node('label',label),input=node('input')
   Object.assign(input,{name,type,autocomplete,required:true})
   wrap.append(input);form.append(wrap);return input
  }
  if(signup)field('Email','email','email','email').maxLength=254
  if(login||signup||mode==='forgot'){
   const name=field('Username','username','text','username')
   name.pattern='[a-zA-Z0-9_.\\-]{3,48}';name.title='3–48 letters, digits, dots, hyphens or underscores'
  }
  if(setup)field('Administrator token','setup_token','password','off')
  else if(mode!=='forgot')field(login?'Password':'Password · 12 characters minimum','password','password',login?'current-password':'new-password').minLength=12
  const submit=node('button',{login:'Sign in',signup:status.initialized?'Sign up':'Continue',setup:'Create administrator',forgot:'Request reset',reset:'Save password'}[mode],'blue')
  form.append(submit,notice);page.append(form)
  function link(text,next){
   const b=node('button',text,'authlink')
   b.onclick=()=>render(next)
   page.append(b)
  }
  if(login){
   link('Forgot password?','forgot')
   if(!status.initialized||status.signup)link('Sign up','signup')
   else page.append(node('p','Ask the server administrator for an account.'))
  }else link('Back to sign in','login')
  form.onsubmit=async e=>{
   e.preventDefault()
   const body=Object.fromEntries(new FormData(form))
   if(signup&&!status.initialized)return render('setup',body)
   submit.disabled=true;notice.textContent=''
   try{
    if(mode==='forgot'){
     await api('/forgot','POST',body)
     return render('login',null,'If eligible, your request is now with the administrator.')
    }
    if(mode==='reset'){
     await api('/reset','POST',{...body,token:reset})
     localStorage.removeItem('oc.user')
     return render('login',null,'Password changed. Sign in again.')
    }
    const device=innerWidth<760?'Phone':'Desktop'
    const u=await api('/'+mode,'POST',{...details,...body,device})
    const session=await fetch('/api/v1/me',{cache:'no-store',credentials:'same-origin'})
    if(!session.ok||(await session.json()).id!==u.id)throw Error('Session cookie missing. Use HTTPS and allow cookies, or check the server HTTP settings.')
    switchUser(u.id)
   }catch(err){notice.textContent=err.status===403&&!setup?'Registration is closed. Ask your administrator.':err.message}
   finally{submit.disabled=false}
  }
 }
 try{status=await api('/status');render(reset?'reset':status.initialized?'login':'signup')}
 catch{
  const retry=node('button','Try again','blue');retry.onclick=()=>location.reload()
  page.replaceChildren(node('h1','Server unavailable'),node('p','Connect to the server to sign in.'),retry)
 }
}
async function boot(){
 if(hosted){
  if(!userId||location.hash.startsWith('#reset='))return welcome()
  try{await refreshPolicy()}catch(e){
   if(e.status===401)return switchUser('')
   if(!storage.policy)return welcome()
  }
 }
 const workspace=document.querySelector('#workspace')
 workspace.replaceWith(workspace.content)
 await import('./app.js')
 document.documentElement.classList.add('ready')
}
try{await boot()}catch(err){
 console.error('OpenCourse startup failed',err)
 document.body.className='entrypage'
 const page=node('section','','authcard'),retry=node('button','Reload','blue')
 retry.onclick=()=>location.reload()
 page.append(node('h1','Unable to open OpenCourse'),node('p','Check browser storage permissions and your connection, then try again.'),retry)
 document.body.replaceChildren(page)
}
