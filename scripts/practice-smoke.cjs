// Run against the local server using Playwright, Python 3.11+ and zstd.
const {chromium}=require('playwright')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const fixture=format=>execFileSync('python3',['-c',String.raw`
import sqlite3,io,zipfile,subprocess,sys,base64,json,wave
modern=sys.argv[1]=='modern'
db=sqlite3.connect(':memory:')
db.executescript("""
create table notes(id integer primary key,mid integer,flds text);
create table cards(id integer primary key,nid integer,did integer,ord integer);

insert into cards values(1,1,1,0);
insert into cards values(2,1,1,1);
insert into cards values(3,2,1,0);
""")
db.executemany('insert into notes values(?,?,?)',[(1,42,'a[sound:tone.wav]\x1f<b>あ</b><img src="dot.png" onerror="bad()"><script>bad()</script>'),(2,43,'{{c1::い}}\x1fi')])
out=io.BytesIO()
def field(i,v):
 if isinstance(v,str):v=v.encode()
 return bytes([8*i+2,len(v)])+v
def encode(data):
 return subprocess.check_output(['zstd','-qc'],input=data) if modern else data
names=['dot.png','tone.wav']
image=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+c2l4AAAAASUVORK5CYII=')
audio=io.BytesIO()
with wave.open(audio,'wb') as w:
 w.setparams((1,1,8000,80,'NONE','NONE'))
 w.writeframes(bytes([128])*80)
templates=[('{{Kana}}','{{FrontSide}}<hr>{{Latin}}'),('{{Latin}}','{{Kana}}')]
if modern:
 db.executescript("""
 create table decks(id integer primary key,name text);
 insert into decks values(1,'Hiragana');
 create table fields(ntid integer,ord integer,name text);
 insert into fields values(42,0,'Latin'),(42,1,'Kana');
 create table templates(ntid integer,ord integer,config blob);
 """)
 for i,(q,a) in enumerate(templates):
  db.execute('insert into templates values(42,?,?)',(i,field(1,q)+field(2,a)))
 media=b''.join(field(1,field(1,n)) for n in names)
else:
 db.execute('create table col(models text,decks text)')
 models={42:dict(flds=[dict(name='Latin'),dict(name='Kana')],tmpls=[dict(qfmt=q,afmt=a) for q,a in templates])}
 db.execute('insert into col values(?,?)',(json.dumps(models),json.dumps({1:dict(name='Legacy')})))
 media=json.dumps(dict(enumerate(names))).encode()
with zipfile.ZipFile(out,'w') as z:
 z.writestr('collection.anki21b' if modern else 'collection.anki2',encode(db.serialize()))
 if modern:z.writestr('collection.anki2','fallback')
 z.writestr('media',encode(media))
 z.writestr('0',encode(image))
 z.writestr('1',encode(audio.getvalue()))
sys.stdout.buffer.write(out.getvalue())
`,format])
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
  const ready=async()=>parseInt(await p.innerText('#practice .hero'))
  const before=await ready()
  await click('.hero .primary')
  await click('.wide')
  await click('.g2')
  await p.reload()
  await open()
  assert.equal(await ready(),before-1)
  for(const format of ['legacy','modern']){
   await click('button:has-text("Import Anki")')
   await p.setInputFiles('#practice input[type=file]',{name:'Japanese.apkg',mimeType:'application/zip',buffer:fixture(format)})
   await p.waitForSelector('#practice article')
   assert.match(await p.innerText('#practice article'),/あ → a/)
   await p.locator('#practice article img').evaluate(img=>img.decode())
   await click(format==='legacy'?'button:has-text("Cancel")':'button:has-text("Import selected")')
  }
  const deck=p.locator('#practice .deck').filter({hasText:'Hiragana'})
  await deck.locator('.ready').click()
  await p.locator('#practice .flash img').evaluate(img=>img.decode())
  assert.equal(await p.locator('#practice audio').count(),0)
  await click('.wide')
  assert.match(await p.locator('#practice audio').getAttribute('src'),/^data:audio\/wav;/)
  await click('.g3')
  await p.waitForSelector('#practice .wide')
  await p.reload()
  await open()
  assert.match(await deck.innerText(),/2 ready/)
  console.log('Verified mobile review, Anki import and persisted ratings')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
