// Run against the local server using Playwright, Python 3.11+ and zstd.
const {chromium}=require('playwright')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const fixture=execFileSync('python3',['-c',String.raw`
import sqlite3,io,zipfile,subprocess,sys
db=sqlite3.connect(':memory:')
db.executescript("""
create table notes(id integer primary key,flds text);
create table cards(id integer primary key,nid integer,did integer,ord integer);
create table decks(id integer primary key,name text);
insert into decks values(1,'Hiragana');
insert into cards values(1,1,1,0);
insert into cards values(2,1,1,1);
insert into cards values(3,2,1,0);
""")
db.executemany('insert into notes values(?,?)',[(1,'<b>あ</b><script>bad()</script>\x1fa'),(2,'{{c1::い}}\x1fi')])
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
 z.writestr('collection.anki21b',subprocess.check_output(['zstd','-qc'],input=db.serialize()))
 z.writestr('collection.anki2','fallback')
sys.stdout.buffer.write(out.getvalue())
`])
async function main(){
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH})
 try{
  const p=await b.newPage({viewport:{width:390,height:844}})
  p.setDefaultTimeout(8000)
  const click=s=>p.click('#practice '+s)
  async function open(){
   await p.frameLocator('iframe').locator('.node.now').first().waitFor()
   await p.click('#drill')
   await p.waitForSelector('#practice .hero')
  }
  await p.goto('http://127.0.0.1:'+(process.env.PORT||3910))
  await open()
  await click('.hero .primary')
  await click('.wide')
  await click('.g2')
  await p.reload()
  await open()
  assert.match(await p.innerText('#practice .hero'),/4 cards ready/)
  await click('button:has-text("Import Anki")')
  await p.setInputFiles('#practice input[type=file]',{name:'Japanese.apkg',mimeType:'application/zip',buffer:fixture})
  await p.waitForSelector('#practice article')
  assert.match(await p.innerText('#practice article'),/あ → a/)
  await click('button:has-text("Import selected")')
  const deck=p.locator('#practice .deck').filter({hasText:'Hiragana'})
  await deck.locator('.ready').click()
  await click('.wide')
  await click('.g3')
  await p.waitForSelector('#practice .wide')
  await p.reload()
  await open()
  assert.match(await deck.innerText(),/2 ready/)
  console.log('Verified mobile review, Anki import and persisted ratings')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
