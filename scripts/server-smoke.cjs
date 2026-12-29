// Run from the checkout after cargo build --manifest-path server/Cargo.toml.
const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const fs=require('node:fs'),assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
const course={format:1,id:'sample',title:'One',description:'Practice',level:'Intro',version:'1.0.0',icon:'book',accent:'blue',buddy:'bird',
 units:[{id:'u',name:'Addition',lessons:[{id:'l',name:'Add',title:'Add one',body:'Increment',refs:'Counting',questions:Array.from({length:5},(_,i)=>({id:'q'+i,q:i+' plus 1?',o:[String(i+1),'20','30','40'],w:'Increment'}))}]}]}
async function main(){
 const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'oc-test-'))
 const token=randomUUID(),password=randomUUID(),errors=[]
 const server=spawn('server/target/debug/opencourse',[],{env:{PATH:process.env.PATH,OC_BIND:'127.0.0.1:0',OC_INSECURE_HTTP:'1',OC_STATIC_DIR:'web',OC_SETUP_TOKEN:token,DATABASE_URL:'sqlite://'+dir+'/test.db?mode=rwc'},stdio:['ignore','pipe','inherit']})
 let browser
 try{
  let url='http://'+String((await once(server.stdout,'data'))[0]).trim().split(' ').pop()
  const lan=process.env.OC_TEST_LAN==='1'
  if(lan)url=url.replace('127.0.0.1','opencourse.test')
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:lan?['--host-resolver-rules=MAP opencourse.test 127.0.0.1','--no-proxy-server']:[]})
  async function device(name,setup=false){
   const p=await browser.newPage({viewport:setup?{width:1280,height:840}:{width:390,height:844}})
   p.setDefaultTimeout(6000)
   p.on('pageerror',err=>{console.error(err);errors.push(err.message)})
   p.on('dialog',d=>d.accept())
   await p.goto(url)
   await p.locator('.authcard').waitFor()
   assert.equal(await p.locator('nav,aside,iframe').count(),0)
   if(setup)await p.fill('[name=email]','learner@example.com')
   await p.fill('[name=username]','learner')
   await p.fill('[name=password]',password)
   if(setup)await p.click('.authcard form button')
   if(setup)assert.equal(await p.locator('nav,aside,iframe').count(),0)
   if(setup)await p.fill('[name=setup_token]',token)
   await Promise.all([p.waitForNavigation(),p.click('.authcard form button')])
   await p.click('#close')
   if(lan){
    assert.equal(await p.evaluate(()=>isSecureContext),false)
    assert(await p.evaluate(()=>JSON.parse(localStorage[profilePrefix+'sourcesV1'])[0].revision>0))
   }
   return p
  }
  const a=await device('Desktop',true)
  await a.click('#library')
  await a.click('#tabs >> text=Create')
  await a.setInputFiles('#panel input[type=file]',{name:'one.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(course))})
  await a.waitForFunction(()=>Array.from(document.querySelectorAll('#panel input')).some(i=>i.value==='One'))
  await a.click('#panel >> text=Install')
  const ready=p=>p.frameLocator('iframe').locator('.node.now').waitFor()
  await ready(a)
  async function sync(p){
   await p.click('#accountButton')
   await p.click('#account .tabs >> text=Account')
   await p.click('#account >> text=Sync now')
   await p.locator('#account .pill:text-is("Synced")').waitFor()
   await p.click('#account .close')
  }
  await sync(a)
  await a.click('#accountButton')
  await a.click('#account .tabs >> text=Library')
  await a.click('#account button:text-is("Upload")')
  await a.click('#account >> text=Delete',{trial:true})
  await a.click('#account .close')
  const b=await device('Phone')
  await require("./practice-sync.cjs")(a,b)
  await b.click('#accountButton')
  await b.click('#account .tabs >> text=Library')
  await b.click('#account button:text-is("Install")')
  await ready(b)
  await sync(b)
  const events=p=>p.evaluate(()=>JSON.parse(localStorage[profilePrefix+'save:'+currentKey]).journal.events.map(e=>e.id).sort())
  let previous=0
  for(const order of [[b,a,b],[a,b,a]]){
   for(const p of [a,b]){
    if(!lan)await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
    await p.context().setOffline(true)
    if(!lan)await p.reload()
    await ready(p)
    await p.frames()[1].evaluate(()=>{
     act('tab:drill');act('start:concept:5');act('pick:0');act('end');act('tab:home')
    })
   }
   const expected=new Set([...(await events(a)),...(await events(b))]).size
   assert(expected>=previous+2)
   previous=expected
   for(const p of order){
    await p.context().setOffline(false)
    await sync(p)
   }
   const ids=await events(a)
   assert.equal(ids.length,expected)
   assert.equal(ids.length,new Set(ids).size)
   assert.deepEqual(ids,await events(b))
  }
  await a.click('#accountButton')
  await a.click('#account .tabs >> text=Devices')
  await a.click('#account >> text=Revoke')
  await a.locator('#account .row').filter({hasText:'Phone'}).waitFor({state:'detached'})
  assert.equal(await b.evaluate(async()=>(await fetch('/api/v1/me')).status),401)
  await a.click('#account .tabs >> text=Admin')
  await a.click('#account >> text=Turn off signups')
  await a.locator('#account button:text-is("Allow signups")').waitFor()
  await b.reload()
  await b.locator('.authcard').waitFor()
  assert.equal(await b.getByText('Sign up',{exact:true}).count(),0)
  await b.click('text=Forgot password?')
  await b.fill('[name=username]','learner')
  await b.click('text=Request reset')
  await b.getByText(/If eligible/).waitFor()
  await a.click('#account .tabs >> text=Admin')
  await a.locator('#account button:text-is("Reset requested")').waitFor()
  await a.fill('#account [name=email]','student@example.com')
  await a.fill('#account [name=username]','student')
  await a.fill('#account [name=password]',randomUUID())
  await a.click('#account form button')
  await a.locator('#account .row').filter({hasText:'student'}).getByText('Manage').click()
  await a.click('#account button:text-is("Assign")')
  await a.click('#account button:text-is("Block")')
  await a.click('#account button:text-is("Allow")')
  await a.click('#account button:text-is("Disable")')
  await a.locator('#account .row').filter({hasText:'Disabled'}).waitFor()
  await a.click('#account .tabs >> text=Account')
  await Promise.all([a.waitForNavigation(),a.click('#account >> text=Sign out')])
  await a.waitForSelector('.authcard')
  assert.equal(await a.locator('nav').count(),0)
  assert.deepEqual(errors,[])
  console.log('Verified setup, private upload, mobile install, disconnected study, convergence and revocation')
 }finally{
  await browser?.close()
  server.kill()
  fs.rmSync(dir,{recursive:true,force:true})
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
