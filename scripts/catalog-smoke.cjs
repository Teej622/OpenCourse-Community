// Verify a real signed live install without the bundled JSON files.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
 try{
  const page=await browser.newPage({serviceWorkers:'block'})
  const legacy='https://raw.githubusercontent.com/Teej622/OpenCourse-Community/main/web'
  const url='http://127.0.0.1:'+(process.env.PORT||3910)
  const remote=[]
  await page.route('**/*',route=>{
   const req=route.request().url()
   if(req.startsWith(url+'/')&&req.endsWith('.json'))return route.abort()
   if(req.startsWith('https://raw.githubusercontent.com/'))remote.push(req)
   return route.continue()
  })
  await page.goto(url)
  await page.waitForFunction(()=>window.currentCourse)
  const state=await page.evaluate(()=>({s:JSON.parse(localStorage.sourcesV1)[0],key:currentKey,id:currentCourse.id}))
  assert.equal(state.s.offline,false)
  assert.ok(state.s.revision>=4)
  assert.equal(state.id,state.s.data.featured)
  assert.equal(state.key,createHash('sha256').update(legacy+'#'+state.id).digest('hex'))
  assert.ok(remote.some(r=>r.endsWith('/'+state.id+'.json')))
  // Simulate a previous install which has not yet seen a new catalog entry.
  await page.evaluate(legacy=>{
   const [s]=JSON.parse(localStorage.sourcesV1)
   s.url=legacy;s.seen=[currentCourse.id];s.revision=3;s.hash='a'.repeat(64)
   s.data.courses=s.data.courses.filter(c=>c.id===currentCourse.id)
   localStorage.sourcesV1=JSON.stringify([s])
  },legacy)
  await page.reload()
  await page.waitForFunction(()=>Number(document.querySelector('#library')?.dataset.count)>0)
  assert.equal(await page.evaluate(()=>currentKey),state.key)
  await page.click('#library')
  await page.click('#tabs button:has-text("Updates")')
  await page.getByText('New course',{exact:true}).first().waitFor()
  console.log('Verified remote-only featured install, migration, stable progress scope and update badge')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
