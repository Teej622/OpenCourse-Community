import {queue,labels,intervals,rate,courseDecks} from './cards.mjs'
import {prefix} from './profile.mjs'
import {digest} from './format.mjs'
const uid=()=> 'x'+OCProgress.uuid()
function el(tag,text,cls){
 const e=document.createElement(tag)
 if(text!=null)e.textContent=text
 if(cls)e.className=cls
 return e
}
const cardCount=n=>n+(n===1?' card':' cards')
function line(...nodes){const e=el('div',null,'pline');e.append(...nodes);return e}
function button(text,fn,cls=''){
 const b=el('button',text,cls)
 b.type='button'
 b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){alert(e.message)}finally{b.disabled=false}}
 return b
}
function select(name,entries,value){
 const s=el('select');s.setAttribute('aria-label',name)
 for(const [id,text] of entries)s.add(new Option(text,id))
 if(entries.some(x=>x[0]===value))s.value=value
 return s
}
const duration=m=>m<1440?m+' min':m/1440+(m===1440?' day':' days')
let db
async function store(key,value){
 db??=new Promise((ok,fail)=>{
  const req=indexedDB.open('OpenCourseCards'+prefix,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('practice')
  req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)
 })
 const conn=await db
 return new Promise((ok,fail)=>{
  const tx=conn.transaction('practice',value?'readwrite':'readonly'),s=tx.objectStore('practice')
  const req=value?s.put(value,key):s.get(key)
  tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error)
 })
}
async function parse(file){
 if(file.size>32000000)throw Error('Choose a file up to 32 MB.')
 if(/\.apkg$/i.test(file.name))return new Promise((ok,fail)=>{
  const worker=new Worker('/anki.mjs',{type:'module'})
  const stop=()=>{clearTimeout(timer);worker.terminate()}
  const timer=setTimeout(()=>{stop();fail(Error('Import timed out'))},20000)
  worker.onmessage=e=>{stop();e.data.error?fail(Error(e.data.error)):ok(e.data)}
  worker.onerror=()=>{stop();fail(Error('Cannot read this Anki file'))}
  worker.postMessage(file)
 })
 const cards=[]
 for(const l of (await file.text()).split(/\r?\n/)){
  if(!l.trim()||l.startsWith('#'))continue
  const [front,back]=l.split('\t')
  if(!front?.trim()||!back?.trim()||front.length+back.length>12000||cards.length>=10000)throw Error('Use up to 10,000 tab-separated front and back pairs.')
  cards.push({front,back})
 }
 if(!cards.length)throw Error('Empty deck')
 return {decks:[{name:file.name.replace(/\.[^.]+$/,''),cards}],skipped:0}
}
export function practice(frame,installed){
 const page=el('div');page.id='practice';page.hidden=true
 frame.parentNode.append(page)
 let item,personal,states,filter='',active=false,timer
 function close(){
  active=false;clearTimeout(timer);page.hidden=true;page.replaceChildren()
  frame.parentNode.classList.remove('practicing')
 }
 function show(...content){
  clearTimeout(timer);page.replaceChildren(...content);page.scrollTop=0
 }
 function targets(c){
  return [['','Entire course'],...c.units.flatMap((u,i)=>[[u.id,'Module '+(i+1)+' · '+u.name],...u.lessons.map((l,j)=>[l.id,(i+1)+'.'+(j+1)+' · '+l.name])])]
 }
 function placement(d={}){
  const course=select('Course',[['','Standalone'],...installed().map(i=>[i.key,i.c.title])],d.course??item?.key??'')
  const box=el('div',null,'placement')
  let chapter
  function update(){
   const c=installed().find(i=>i.key===course.value)?.c
   chapter=c?select('Module or chapter',targets(c),d.target):null
   box.replaceChildren(course);if(chapter)box.append(chapter)
  }
  course.onchange=update;update()
  return {box,value:()=>({course:course.value,target:chapter?.value||''})}
 }
 async function save(decks){
  await store('decks',decks);personal=decks;filter='';home()
 }
 function edit(d={id:uid(),cards:[]}){
  const place=placement(d),name=el('input'),pairs=el('div')
  name.placeholder='Deck name';name.maxLength=100;name.value=d.name||''
  function add(c={id:uid()}){
   const a=el('textarea'),b=el('textarea')
   a.placeholder='Front';b.placeholder='Back';a.value=c.front||'';b.value=c.back||''
   const row=line(a,b,button('×',()=>row.remove()));row.dataset.id=c.id;pairs.append(row)
  }
  if(d.cards.length)d.cards.forEach(add);else add()
  show(line(el('h1',d.name?'Edit deck':'New deck'),button('Cancel',home)),name,place.box,pairs,button('+ Card',()=>add()),button('Save deck',async()=>{
   const cards=[...pairs.children].map(r=>({id:r.dataset.id,front:r.children[0].value.trim(),back:r.children[1].value.trim()}))
   if(!name.value.trim()||!cards.length||cards.some(c=>!c.front||!c.back))throw Error('Enter a name and both sides of each card.')
   await save([...personal.filter(x=>x.id!==d.id),{...d,...place.value(),name:name.value.trim(),cards}])
  },'primary'))
  if(d.name)page.append(button('Delete deck',()=>confirm('Delete this personal deck?')&&save(personal.filter(x=>x.id!==d.id))))
 }
 function importing(){
  const file=el('input');file.type='file';file.accept='.apkg,.tsv,.txt'
  const result=el('section')
  show(line(el('h1','Import Anki'),button('Cancel',home)),el('p','Choose an .apkg or tab-separated text file. Imports stay on this device. Cards start fresh. Media, templates and scheduling history are skipped.'),file,result)
  file.onchange=async()=>{
   const f=file.files[0];if(!f)return
   result.textContent='Reading deck…';file.disabled=true
   try{
    const {decks,skipped}=await parse(f)
    const hash=await digest(await f.arrayBuffer())
    result.replaceChildren(el('p',decks.length+' decks · '+skipped+' unsupported cards skipped'))
    const choices=decks.map((d,i)=>{
     const place=placement(),check=el('input'),id='i'+hash+'-'+i
     check.type='checkbox';check.disabled=personal.some(x=>x.id===id);check.checked=!check.disabled
     const row=el('article')
     row.append(line(check,el('strong',d.name),el('small',check.disabled?'Already imported':cardCount(d.cards.length))),el('p',d.cards[0].front.slice(0,90)+' → '+d.cards[0].back.slice(0,90)),place.box)
     result.append(row)
     return ()=>check.checked?{...d,id,...place.value(),cards:d.cards.map(c=>({...c,id:uid()}))}:null
    })
    result.append(button('Import selected',async()=>{
     const add=choices.map(f=>f()).filter(Boolean)
     if(!add.length)throw Error('Select at least one new deck.')
     await save([...personal,...add])
    },'primary'))
   }catch(e){result.textContent=e.message}finally{file.disabled=false}
  }
 }
 function review(list){
  let index=0
  function card(){
   const entry=list[index]
   if(!entry){show(el('h1','Review complete'),el('p',cardCount(index)+' reviewed'),button('Back to decks',home,'primary'));return}
   const {key,d,c,state}=entry
   const box=el('article',null,'flash'),progress=el('progress')
   progress.max=list.length;progress.value=index+1
   box.append(el('b',d.name),el('h2',c.front))
   if(c.image){const img=el('img');img.src=c.image;box.append(img)}
   const reveal=button('Show answer',()=>{
    reveal.remove();box.append(el('hr'),el('h3',c.back))
    const choices=intervals(state)
    const ratings=line(...labels.map((label,i)=>{
     const b=button(label,async()=>{
      if(!ratings.isConnected)return
      const next=rate(state,i)
      if(d.scope){
       if(!frame.contentWindow.reviewCard?.(item.key,c.id,next))throw Error('Reopen the course before reviewing.')
      }else await store('rating:'+key,next)
      states[key]=next;index++;card()
     },'grade g'+i)
     b.append(el('small',duration(choices[i])));return b
    }))
    page.append(el('p','How well did you remember?'),ratings)
    ratings.scrollIntoView({block:'nearest'})
   },'primary wide')
   show(line(button('×',home),progress,el('span',(index+1)+' / '+list.length)),box,reveal)
  }
  card()
 }
 function home(){
  const units=item?.c.units||[]
  const all=[...(item?courseDecks(item):[]),...personal.filter(d=>!d.course||d.course===item?.key).map(d=>{
   const u=units.find(u=>u.id===d.target||u.lessons.some(l=>l.id===d.target))
   return {...d,module:u?.id,chapter:u?.id!==d.target?d.target:null}
  })]
  const decks=all.filter(d=>!filter||d.module===filter||d.chapter===filter)
  const list=queue(decks,states),due=list.filter(c=>c.state).length
  const hero=line(el('div'),button('Start review →',()=>review(list),'primary'))
  hero.classList.add('hero');hero.lastChild.disabled=!list.length
  hero.firstChild.append(el('h1',cardCount(list.length)+' ready'),el('small',due+' due · '+(list.length-due)+' new'))
  show(line(el('h1','Practice'),button('↑ Import Anki',importing)))
  if(item){
   const picker=select('Review scope',targets(item.c).map(([k,t])=>[k,k?t:item.c.title+' · All chapters']),filter)
   picker.onchange=()=>{filter=picker.value;home()};page.append(picker)
  }
  page.append(hero,line(el('h2','My decks'),button('+ New deck',()=>edit())))
  for(const u of [...units,null]){
   const group=decks.filter(d=>u?d.module===u.id:!d.module)
   if(!group.length)continue
   page.append(el('b',u?'Module '+(units.indexOf(u)+1)+' · '+u.name:'Other decks'))
   for(const d of group){
    const ready=queue([d],states),l=u?.lessons.find(x=>x.id===d.chapter)
    const text=el('strong',d.name)
    text.append(el('small',(l?'Chapter '+(u.lessons.indexOf(l)+1)+' · ':'')+cardCount(d.cards.length)))
    const badge=el('i',Array.from(d.name)[0])
    const row=line(badge,text,button(ready.length?ready.length+' ready':'Browse',()=>{
     if(ready.length)return review(ready)
     show(line(el('h2',d.name),button('Back',home)))
     for(const c of d.cards)page.append(el('article',c.front+' → '+c.back+' · '+new Date(states[(d.scope||'personal')+'/'+c.id].due).toLocaleString()))
    },'ready'))
    row.classList.add('deck')
    if(!d.scope)row.append(button('Edit',()=>edit(d)))
    page.append(row)
   }
  }
  if(!decks.length)page.append(el('p','Import a deck or create one to begin.'))
  if(item){
   function tab(studyTab){close();frame.contentWindow.postMessage({studyTab},location.origin)}
   page.append(line(button('Question drills',()=>tab('drill')),button('Tests and mock exams',()=>tab('exam'))))
  }
  timer=setTimeout(()=>{if(!page.hidden)home()},60000)
 }
 async function open(){
  active=true;filter='';item=installed().find(i=>i.key===window.currentKey)
  frame.parentNode.classList.add('practicing');page.hidden=false;show(el('p','Loading decks…'))
  for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.id==='drill')
  try{
   personal=await store('decks')||[]
   states={}
   if(item)for(const [id,s] of Object.entries(frame.contentWindow.cardStates?.()||{}))states[item.key+'/'+id]=s
   const conn=await db
   await new Promise((ok,fail)=>{
    const r=conn.transaction('practice').objectStore('practice').openCursor(IDBKeyRange.lowerBound('rating:'))
    r.onsuccess=()=>{const c=r.result;if(!c)return ok();states[c.key.slice(7)]=c.value;c.continue()}
    r.onerror=()=>fail(r.error)
   })
   if(active)home()
  }catch(e){show(el('p',e.message))}
 }
 return {open,close,get active(){return active}}
}
