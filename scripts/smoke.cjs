// Optional live check. Uses a temporary browser context and reads only public app endpoints.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(20000)
  await page.goto('http://127.0.0.1:'+(process.env.PORT||3910)+'/')
  const workspace=page.frameLocator('iframe')
  await workspace.locator('.node.now').waitFor()
  const study=()=>page.frames()[1]
  await page.click('#library')
  await page.getByRole('button',{name:'Sources',exact:true}).click()
  await page.getByText(/Verified publisher · revision/).waitFor()
  await page.click('#close')
  const before=await study().evaluate(()=>{
   act('tab:drill');act('start:concept:5');act('pick:0')
   return {points:xp(),id:S.run.items[0].id,events:master.journal.events.length}
  })
  assert.equal(before.points,20)
  const download=page.waitForEvent('download')
  await study().evaluate(()=>act('export'))
  const path=await (await download).path()
  await study().evaluate(()=>{act('reset');act('accept')})
  assert.equal(await study().evaluate(()=>xp()),0)
  await workspace.locator('#backup').setInputFiles(path)
  await workspace.locator('[data-act="accept"]').click()
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await page.context().setOffline(true)
  await page.reload()
  await workspace.locator('#main').waitFor()
  const after=await study().evaluate(()=>({points:xp(),id:S.run.items[0].id,events:master.journal.events.length}))
  assert.deepEqual(after,before)
  assert.deepEqual(errors,[])
  console.log('Verified signed install, progress round trip, and offline restart')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
