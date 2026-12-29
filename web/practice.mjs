import {queue,labels,intervals,rate,courseDecks,practiceStats,limitQueue,defaults} from './cards.mjs'
import {storage} from './profile.mjs'
import {appendMedia} from './anki-cards.mjs'
import {store,allRatings,storeRating,loadPractice,allReviews,practiceStatus} from './practice-store.mjs'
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
function readLimits(){
 try{
  const limits=JSON.parse(storage.getItem('practice-limits'))
  if(Number.isInteger(limits.total)&&limits.total>0&&limits.total<=10000&&
     Number.isInteger(limits.learned)&&limits.learned>=0&&limits.learned<=limits.total)return limits
 }catch{}
 return defaults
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
 let item,personal,states,filter='',active=false,timer,events,revision=0,refresh=false
 const status=el('small')
 status.setAttribute('aria-live','polite')
 function updateStatus(){status.textContent=practiceStatus()}
 window.addEventListener('oc-practice-status',updateStatus)
 window.addEventListener('oc-practice-update',()=>{
  if(!active)return
  refresh=true
  if(page.querySelector('.hero'))open(filter)
 })
 function close(){
  active=false;revision++;clearTimeout(timer);page.hidden=true;page.replaceChildren()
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
 function settings(){
  const form=el('form'),limits=readLimits()
  function field(label,min,value){
   const row=el('label',label),input=el('input')
   input.type='number';input.min=min;input.max=10000;input.required=true;input.value=value
   row.append(input);form.append(row)
   return input
  }
  const total=field('Total ratings per day',1,limits.total)
  const learned=field('New cards per day',0,limits.learned)
  function bound(){learned.max=total.value}
  total.oninput=bound;bound()
  const save=el('button','Save limits','primary')
  save.type='submit';form.append(save)
  form.onsubmit=e=>{
   e.preventDefault()
   storage.setItem('practice-limits',JSON.stringify({total:total.valueAsNumber,learned:learned.valueAsNumber}))
   home()
  }
  show(line(el('h1','Daily limits'),button('Cancel',home)),
   el('p','These limits apply across decks on this device and reset at local midnight. New cards count toward both limits. Set new cards to zero for review only.'),form,
   el('h2','How practice works'),
   el('p','FSRS adjusts each interval to target 90% recall. Due cards come first. Return to Practice for cards that become due again.'),
   el('p','Retention measures repeat ratings of Hard, Good or Easy over the last 30 days. First attempts are excluded. A rating each day keeps your streak going.'))
 }
 function edit(d={id:uid(),cards:[]}){
  const place=placement(d),name=el('input'),pairs=el('div'),existing=new Map(d.cards.map(c=>[c.id,c]))
  name.placeholder='Deck name';name.maxLength=100;name.value=d.name||''
  function add(c={id:uid()}){
   const a=el('textarea'),b=el('textarea')
   a.placeholder='Front';b.placeholder='Back';a.value=c.front||'';b.value=c.back||''
   const row=line(a,b,button('×',()=>row.remove()));row.dataset.id=c.id;pairs.append(row)
  }
  if(d.cards.length)d.cards.forEach(add);else add()
  show(line(el('h1',d.name?'Edit deck':'New deck'),button('Cancel',home)),name,place.box,pairs,button('+ Card',()=>add()),button('Save deck',async()=>{
   const cards=[...pairs.children].map(r=>({...existing.get(r.dataset.id),id:r.dataset.id,front:r.children[0].value.trim(),back:r.children[1].value.trim()}))
   if(!name.value.trim()||!cards.length||cards.some(c=>!c.front||!c.back))throw Error('Enter a name and both sides of each card.')
   if(cards.length>10000||cards.some(c=>c.front.length+c.back.length>12000))throw Error('Use at most 10,000 cards and 12,000 characters per card.')
   await save([...personal.filter(x=>x.id!==d.id),{...d,...place.value(),name:name.value.trim(),cards}])
  },'primary'))
  if(d.name)page.append(button('Delete deck',()=>confirm('Delete this personal deck?')&&save(personal.filter(x=>x.id!==d.id))))
 }
 function importing(){
  const file=el('input');file.type='file';file.accept='.apkg,.tsv,.txt'
  const result=el('section')
  show(line(el('h1','Import Anki'),button('Cancel',home)),el('p','Choose an .apkg or tab-separated text file. Anki images, audio, cloze and named fields are supported. Cards start fresh. Original scripts and schedules are skipped.'),file,result)
  file.onchange=async()=>{
   const f=file.files[0];if(!f)return
   result.textContent='Reading deck…';file.disabled=true
   try{
    const {decks,skipped,missingMedia=0}=await parse(f)
    const hash=await digest(await f.arrayBuffer())
    result.replaceChildren(el('p',decks.length+' decks · '+skipped+' unsupported cards skipped'+(missingMedia?' · '+missingMedia+' media unavailable':'')))
    const choices=decks.map((d,i)=>{
     const place=placement(),check=el('input'),id='i'+hash+'-'+i
     check.type='checkbox';check.disabled=personal.some(x=>x.id===id);check.checked=!check.disabled
     const row=el('article')
     row.append(line(check,el('strong',d.name),el('small',check.disabled?'Already imported':cardCount(d.cards.length))),el('p',d.cards[0].front.slice(0,90)+' → '+d.cards[0].back.slice(0,90)),place.box)
     appendMedia(row,d,d.cards[0],'front')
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
   appendMedia(box,d,c,'front')
   if(c.image){const img=el('img');img.src=c.image;box.append(img)}
   const exit=button('×',home)
   exit.setAttribute('aria-label','End review')
   const reveal=button('Show answer',()=>{
    reveal.remove();box.append(el('hr'),el('h3',c.back))
    appendMedia(box,d,c,'back')
    const choices=intervals(state)
    let saving=false
    const ratings=line(...labels.map((label,i)=>{
     const b=button(label,async()=>{
      if(saving||!ratings.isConnected)return
      saving=true;exit.disabled=true
      try{
       const next=rate(state,i)
       const event={id:OCProgress.uuid(),key,grade:i,at:next.at,newCard:!state}
       if(d.scope&&!frame.contentWindow.reviewCard?.(item.key,c.id,next))throw Error('Reopen the course before reviewing.')
       await storeRating(key,d.scope?null:next,event)
       if(!ratings.isConnected)return
       events.push(event);states[key]=next;index++;card()
      }finally{saving=false;exit.disabled=false}
     },'grade g'+i)
     b.append(el('small',duration(choices[i])));return b
    }))
    page.append(el('p','How well did you remember?'),ratings)
    ratings.scrollIntoView({block:'nearest'})
   },'primary wide')
   show(line(exit,progress,el('span',(index+1)+' / '+list.length)),box,reveal)
  }
  card()
 }
 function home(){
  if(!active)return
  if(refresh)return open(filter)
  const units=item?.c.units||[]
  const all=[...(item?courseDecks(item):[]),...personal.filter(d=>!d.course||d.course===item?.key).map(d=>{
   const u=units.find(u=>u.id===d.target||u.lessons.some(l=>l.id===d.target))
   return {...d,module:u?.id,chapter:u?.id!==d.target?d.target:null}
  })]
  const decks=all.filter(d=>!filter||d.module===filter||d.chapter===filter)
  const limits=readLimits(),today=practiceStats(events)
  const available=queue(decks,states)
  const list=limitQueue(available,today,limits),due=list.filter(c=>c.state).length
  const metrics=el('div',null,'metrics')
  function metric(title,value){
   const box=el('div')
   box.append(el('strong',value),el('small',title));metrics.append(box)
  }
  metric('Rated today',today.total+' / '+limits.total)
  metric('New today',today.learned+' / '+limits.learned)
  metric('Day streak',today.streak)
  metric('30-day retention',today.retention===null?'—':today.retention+'%')
  const hero=line(el('div'),button('Start review →',()=>review(list),'primary'))
  hero.classList.add('hero');hero.lastChild.disabled=!list.length
  hero.firstChild.append(el('h1',cardCount(list.length)+' ready'),el('small',due+' due · '+(list.length-due)+' new'))
  show(line(el('h1','Practice'),button('↑ Import Anki',importing)))
  if(item){
   const picker=select('Review scope',targets(item.c).map(([k,t])=>[k,k?t:item.c.title+' · All chapters']),filter)
   picker.onchange=()=>{filter=picker.value;home()};page.append(picker)
  }
  if(list.length<available.length)hero.firstChild.append(el('small',cardCount(available.length-list.length)+' beyond daily limits'))
  updateStatus()
  page.append(hero,metrics,line(status,button('Daily limits',settings)),line(el('h2','My decks'),button('+ New deck',()=>edit())))
  for(const u of [...units,null]){
   const group=decks.filter(d=>u?d.module===u.id:!d.module)
   if(!group.length)continue
   page.append(el('b',u?'Module '+(units.indexOf(u)+1)+' · '+u.name:'Other decks'))
   for(const d of group){
    const ready=limitQueue(queue([d],states),today,limits),l=u?.lessons.find(x=>x.id===d.chapter)
    const text=el('strong',d.name)
    text.append(el('small',(l?'Chapter '+(u.lessons.indexOf(l)+1)+' · ':'')+cardCount(d.cards.length)))
    const badge=el('i',Array.from(d.name)[0])
    const row=line(badge,text,button(ready.length?ready.length+' ready':'Browse',()=>{
     if(ready.length)return review(ready)
     show(line(el('h2',d.name),button('Back',home)))
     for(const c of d.cards){
      const state=states[(d.scope||'personal')+'/'+c.id]
      page.append(el('article',c.front+' → '+c.back+' · '+(state?new Date(state.due).toLocaleString():'New')))
     }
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
 async function open(scope=''){
  const id=++revision
  refresh=false
  active=true;filter=scope;item=installed().find(i=>i.key===window.currentKey)
  frame.parentNode.classList.add('practicing');page.hidden=false;show(el('p','Loading decks…'))
  for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.id==='drill')
  try{
   await loadPractice()
   const [decks,ratings,history]=await Promise.all([store('decks'),allRatings(),allReviews()])
   if(!active||id!==revision)return
   personal=decks||[];states=ratings;events=history
   if(item)for(const [id,s] of Object.entries(frame.contentWindow.cardStates?.()||{}))states[item.key+'/'+id]=s
   home()
  }catch(e){if(id===revision)show(el('p',e.message))}
 }
 return {open,close,get active(){return active}}
}
