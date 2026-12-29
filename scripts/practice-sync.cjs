// Two independent browser profiles signed into the same account.
const assert=require('node:assert/strict')
module.exports=async function practiceSync(a,b){
 const open=async p=>{
  await p.click('#drill')
  await p.waitForSelector('#practice .hero')
 }
 const synced=p=>p.getByText('Practice synced',{exact:true}).waitFor()
 await open(a)
 await synced(a)
 await a.context().setOffline(true)
 await a.click('#practice button:has-text("New deck")')
 await a.fill('#practice [placeholder="Deck name"]','Offline kana')
 await a.selectOption('#practice [aria-label="Course"]','')
 await a.fill('#practice [placeholder=Front]','あ')
 await a.fill('#practice [placeholder=Back]','a')
 await a.click('#practice button:has-text("Save deck")')
 const deck=p=>p.locator('#practice .deck').filter({hasText:'Offline kana'})
 await deck(a).locator('.ready').click()
 await a.click('#practice .wide')
 await a.click('#practice .g2')
 await a.click('#practice button:has-text("Back to decks")')
 await a.context().setOffline(false)
 await synced(a)
 await open(b)
 await deck(b).getByText('Browse',{exact:true}).waitFor()
 const histories=await Promise.all([a,b].map(p=>p.evaluate(async()=>{
  const {allReviews,allRatings}=await import('/practice-store.mjs')
  return [await allReviews(),await allRatings()]
 })))
 assert.deepEqual(histories[0],histories[1])
 assert.equal(histories[1][0].length,1)
 assert.ok(Object.values(histories[1][1])[0].fsrs.stability>0)
 await deck(b).getByText('Edit',{exact:true}).click()
 await b.click('#practice button:has-text("Delete deck")')
 await synced(b)
 await a.evaluate(()=>window.dispatchEvent(new Event('online')))
 await deck(a).waitFor({state:'detached'})
 for(const p of [a,b]){
  await p.click('#home')
  if(await p.isVisible('#close'))await p.click('#close')
 }
}
