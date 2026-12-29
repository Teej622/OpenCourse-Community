import './progress.js'
import {storage} from './profile.mjs'
import {validate,icons,accents} from './format.mjs'
const uid=()=> 'x'+OCProgress.uuid()
const question=()=>({id:uid(),q:'',o:['','','',''],w:''})
const lesson=()=>({id:uid(),name:'',title:'',body:'',refs:'',questions:[question()]})
const unit=()=>({id:uid(),name:'',lessons:[lesson()]})
const fresh=()=>({format:1,id:'',title:'',description:'',version:'1.0.0',level:'Beginner',accent:'blue',icon:'book',buddy:'bird',units:[unit()]})
let draft=JSON.parse(storage.draftV1||'null')||fresh()
import './lesson.js'
import {repository,zip} from './export.mjs'
import {newer} from './format.mjs'
function add(parent,tag,text='',cls=''){
 const e=document.createElement(tag)
 e.className=cls;e.textContent=text;parent.append(e);return e
}
function download(name,blob){
 const a=document.createElement('a')
 a.download=name;a.href=URL.createObjectURL(blob)
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export function editor(panel,notice,install){
 let selected=draft,tab='Details',drag,status,tree,area,heading
 let changes=storage.creatorNotes||'Initial edition'
 const row=p=>add(p,'div','','creator-row')
 function error(e){notice.textContent=e.message;notice.scrollIntoView({block:'nearest'})}
 function action(p,label,fn,cls='tab'){
  const b=add(p,'button',label,cls)
  b.onclick=async()=>{try{notice.textContent='';await fn()}catch(e){error(e)}}
  return b
 }
 function save(){
  try{
   storage.draftV1=JSON.stringify(draft);storage.creatorNotes=changes
   status.textContent='✓ Saved on device'
  }catch{status.textContent='Storage full · Changes unsaved'}
 }
 function field(p,obj,k,label,kind='input',change=()=>{}){
  const wrap=add(p,'label',label)
  const input=add(wrap,Array.isArray(kind)?'select':kind)
  if(Array.isArray(kind))for(const v of kind)add(input,'option',v)
  input.value=obj[k]??''
  input.oninput=()=>{obj[k]=input.value;change(input);save()}
  return input
 }
 function choose(item,mode){
  selected=item;tab=mode||(item.questions?'Lesson':'Details')
  draw();area.scrollTop=0
 }
 function move(items,i,j){
  if(j<0||j>=items.length||i===j)return
  items.splice(j,0,items.splice(i,1)[0]);save();outline()
  if(tab==='Preview')content()
 }
 function outline(){
  tree.replaceChildren()
  add(tree,'b','Course outline')
  function item(obj,caption,items,i){
   const r=row(tree)
   if(obj===selected)r.classList.add('current')
   if(obj.questions)r.classList.add('sub')
   const button=action(r,(items?'⠿  ':'')+caption,()=>choose(obj))
   if(!items)return
   button.draggable=true
   button.ondragstart=e=>{drag={items,i};e.dataTransfer.setData('text/plain',obj.id)}
   button.ondragend=()=>{drag=null}
   r.ondragover=e=>{if(drag?.items===items){e.preventDefault();r.classList.add('drop')}}
   r.ondragleave=()=>r.classList.remove('drop')
   r.ondrop=e=>{e.preventDefault();if(drag?.items===items)move(items,drag.i,i);drag=null;r.classList.remove('drop')}
   for(const delta of [-1,1]){
    const b=action(r,delta<0?'↑':'↓',()=>move(items,i,i+delta),'shift')
    b.setAttribute('aria-label','Move '+caption+(delta<0?' up':' down'))
    b.disabled=!items[i+delta]
   }
  }
  item(draft,'Course details')
  draft.units.forEach((u,i)=>{
   item(u,(i+1)+'  '+(u.name||'New module'),draft.units,i)
   u.lessons.forEach((l,j)=>item(l,(i+1)+'.'+(j+1)+'  '+(l.name||'New chapter'),u.lessons,j))
   if(u.lessons.length<5)action(tree,'＋ Chapter',()=>{const l=lesson();u.lessons.push(l);save();choose(l)},'tab indent')
  })
  if(draft.units.length<10)action(tree,'＋ Module',()=>{const u=unit();draft.units.push(u);save();choose(u)},'tab on')
 }
 function remove(p,list,item,label,min=0,done=content){
  if(list.length>min)action(p,'Remove '+label,()=>{
   if(confirm('Remove this '+label+'?')){list.splice(list.indexOf(item),1);save();done()}
  },'remove')
 }
 function details(){
  if(selected!==draft){
   field(area,selected,'name','Module name','input',outline)
   add(area,'p','Add chapters from the outline. Each module needs at least five questions.')
   remove(area,draft.units,selected,'module',1,()=>choose(draft))
   return
  }
  const bar=row(area)
  action(bar,'New draft',()=>{
   if(confirm('Replace this draft?')){draft=fresh();changes='Initial edition';save();choose(draft)}
  })
  const file=add(bar,'input');file.type='file';file.accept='.json';file.hidden=true
  action(bar,'Open JSON',()=>file.click())
  file.onchange=async()=>{
   try{
    const f=file.files[0];if(!f)return
    if(f.size>4000000)throw Error('4 MB limit')
    const c=JSON.parse(await f.text());validate(c)
    if(confirm('Replace your draft with this file?')){draft=c;changes='Course update';save();choose(c)}
   }catch(e){error(e)}finally{file.value=''}
  }
  action(bar,'Export JSON',()=>{validate(draft);download(draft.id+'.json',new Blob([JSON.stringify(draft)],{type:'application/json'}))})
  field(area,draft,'title','Course title','input',()=>heading.textContent=draft.title||'New course')
  field(area,draft,'description','Description','textarea')
  const meta=row(area)
  field(meta,draft,'id','Course ID (lowercase slug)')
  field(meta,draft,'level','Difficulty')
  field(meta,draft,'version','Version')
  action(meta,'Bump patch',()=>{
   if(!/^\d+\.\d+\.\d+$/.test(draft.version))throw Error('Use a version like 1.0.0')
   draft.version=draft.version.replace(/\d+$/,s=>String(Number(s)+1));save();content()
  })
  field(area,{changes},'changes','Release notes','textarea',input=>changes=input.value)
  const appearance=row(area)
  field(appearance,draft,'icon','Icon',icons);field(appearance,draft,'accent','Accent',accents)
  field(appearance,draft,'buddy','Mascot',['bird','cat','bear'])
  add(area,'p','Keep the course ID for updates. Increase the version before replacing a published course. Each module needs at least five questions.')
  const tools=row(area)
  action(tools,'Validate',()=>{const s=validate(draft);notice.textContent='✓ '+s.questions+' questions · About '+s.minutes+' minutes'})
  action(tools,'Install',()=>install(structuredClone(draft)),'action')
  action(tools,'Export repository',async()=>{
   if(!window.showDirectoryPicker)throw Error('Folder export needs a supported browser on HTTPS or localhost. Use Export ZIP instead.')
   const dir=await window.showDirectoryPicker({mode:'readwrite'})
   const entries=await repository(structuredClone(draft),changes)
   for await(const name of dir.keys())throw Error('Choose an empty folder to avoid overwriting files.')
   for(const [name,data] of entries.reverse()){
    const handle=await dir.getFileHandle(name,{create:true})
    const stream=await handle.createWritable();await stream.write(data);await stream.close()
   }
   notice.textContent='Repository exported.'
  })
 }
 function render(target,l){
  target.innerHTML=lessonHTML(l.body,draft)
 }
 function writing(l){
  const names=row(area)
  field(names,l,'name','Chapter name','input',()=>{outline();area.querySelector('h2').textContent=l.name||'New chapter'});field(names,l,'title','Lesson heading')
  const tools=row(area),columns=add(area,'div','','creator-columns')
  const input=field(columns,l,'body','Markdown','textarea',()=>render(output,l))
  input.rows=12
  const preview=add(columns,'div','','creator-preview')
  add(preview,'b','Live preview')
  const output=add(preview,'div');render(output,l)
  preview.classList.add('folded')
  action(tools,'Write / Preview',()=>{preview.classList.toggle('folded');input.parentNode.classList.toggle('folded')},'tab on mobile-tool')
  function insert(start,end='',fallback=''){
   const a=input.selectionStart,b=input.selectionEnd
   input.setRangeText(start+(input.value.slice(a,b)||fallback)+end,a,b,'end')
   input.oninput();input.focus()
  }
  for(const [label,a,b,text] of [['Bold','**','**','bold'],['Heading','\n## ','\n','Heading'],['Code','\n```\n','\n```\n','code']])action(tools,label,()=>insert(a,b,text))
  for(const [label,key,accept,limit] of [['Image','images','image/png',899000],['Video','videos','video/mp4,video/webm',2699000]]){
   const f=add(tools,'input');f.type='file';f.accept=accept;f.hidden=true
   action(tools,'＋ '+label,()=>f.click())
   f.onchange=async()=>{
    try{
     const file=f.files[0];if(!file)return
     if(file.size>limit||!accept.split(',').includes(file.type))throw Error('Choose '+accept+' under '+limit/1000+' KB.')
     const reader=new FileReader()
     const value=await new Promise((ok,fail)=>{reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(reader.error);reader.readAsDataURL(file)})
     if(!input.isConnected)return
     const id=uid()
     draft[key]??={};draft[key][id]=value
     if(new Blob([JSON.stringify(draft)]).size>3999800){delete draft[key][id];throw Error('Course exceeds 4 MB. Choose smaller media.')}
     insert('\n!['+label+']('+id+')\n');content()
    }catch(e){error(e)}finally{f.value=''}
   }
  }
  for(const key of ['images','videos'])for(const id of Object.keys(draft[key]||{})){
   const r=row(area)
   action(r,'Insert '+id,()=>insert('\n![Media]('+id+')\n'))
   action(r,'Remove file',()=>{
    if(draft.units.some(u=>u.lessons.some(c=>c.body.includes(']('+id+')')||c.questions.some(q=>q.img===id))))throw Error('Remove references to this file first.')
    delete draft[key][id];save();content()
   },'remove')
  }
  field(area,l,'refs','Source')
  remove(area,draft.units.find(u=>u.lessons.includes(l)).lessons,l,'chapter',1,()=>choose(draft))
 }
 function questions(l){
  add(area,'p','Put the correct answer first. Choices shuffle during study.')
  l.questions.forEach((q,i)=>{
   const box=add(area,'details');box.open=i===l.questions.length-1
   const title=add(box,'summary',(i+1)+'. '+(q.q||'New question'))
   field(box,q,'q','Question','textarea',()=>title.textContent=(i+1)+'. '+q.q)
   const label=add(box,'label','Numeric answer ')
   const toggle=add(label,'input');toggle.type='checkbox';toggle.checked=!!q.numeric
   toggle.disabled=!!q.variants?.length
   toggle.onchange=()=>{
    if(toggle.checked&&q.o.slice(1).some(Boolean)&&!confirm('Clear distractors?')){toggle.checked=false;return}
    q.numeric=toggle.checked;if(q.numeric)q.o.splice(1,3,'','','');save();answers()
   }
   const choices=add(box,'div')
   function answers(){
    choices.replaceChildren()
    q.o.forEach((_,j)=>{if(!j||!q.numeric)field(choices,q.o,j,j?'Distractor '+j:'Correct answer')})
   }
   answers();field(box,q,'w','Explanation','textarea')
   remove(box,l.questions,q,'question',1)
  })
  if(l.questions.length<60)action(area,'＋ Question',()=>{l.questions.push(question());save();content();area.lastChild.scrollIntoView({block:'nearest'})},'action')
 }
 function decks(){
  const list=selected.decks||[]
  list.forEach(d=>{
   const box=add(area,'section','','deckedit')
   field(box,d,'name','Deck name')
   const cardPanel=add(box,'div')
   function display(i){
    cardPanel.replaceChildren()
    const c=d.cards[i]
    const pair=add(cardPanel,'div','','creator-columns')
    for(const key of ['front','back']){
     const input=field(pair,c,key,key==='front'?'Front':'Back','textarea',()=>{
      for(const obj of [draft,...draft.units,...draft.units.flatMap(u=>u.lessons)])
       for(const other of obj.decks||[])for(const x of other.cards)if(x.id===c.id)x[key]=c[key]
     })
     input.rows=4
    }
    const nav=row(cardPanel)
    action(nav,'‹ Previous',()=>display(i-1)).disabled=i===0
    add(nav,'small','Card '+(i+1)+' of '+d.cards.length)
    action(nav,'Next ›',()=>display(i+1)).disabled=i===d.cards.length-1
    action(nav,'＋ Card',()=>{d.cards.push({id:uid(),front:'',back:''});save();display(d.cards.length-1)},'tab on')
    remove(nav,d.cards,c,'card',1,()=>display(Math.max(0,i-1)))
   }
   display(0);remove(box,list,d,'deck')
  })
  action(area,'＋ Deck',()=>{
   selected.decks??=[]
   selected.decks.push({id:uid(),name:'',cards:[{id:uid(),front:'',back:''}]})
   save();content();area.lastChild.scrollIntoView({block:'nearest'})
  },'action')
 }
 function content(){
  area.replaceChildren()
  const u=draft.units.find(x=>x===selected||x.lessons.includes(selected))
  add(area,'b',tab==='Preview'?'Course preview':u?'Module '+(draft.units.indexOf(u)+1)+(selected===u?'':' / Chapter '+(u.lessons.indexOf(selected)+1)):'Course')
  add(area,'h2',tab==='Preview'?draft.title:selected.name||selected.title||'Untitled')
  const tabs=row(area)
  for(const name of [...(selected.questions?['Lesson','Questions']:['Details']),'Flashcards']){
   action(tabs,name+(name==='Questions'?' ('+selected.questions.length+')':''),()=>choose(selected,name),tab===name?'tab on':'tab')
  }
  if(tab==='Preview'){
   for(const u of draft.units){
    add(area,'h2',u.name)
    for(const l of u.lessons){
     const box=add(area,'article','','creator-preview')
     add(box,'h3',l.title||l.name);render(add(box,'div'),l)
     add(box,'small',l.refs)
     for(const q of l.questions){
      const answer=add(box,'details');add(answer,'summary',q.q);add(answer,'p',q.o[0]+' · '+q.w)
     }
    }
   }
  }else if(tab==='Lesson')writing(selected)
  else if(tab==='Questions')questions(selected)
  else if(tab==='Flashcards')decks()
  else details()
 }
 function draw(){
  panel.replaceChildren()
  const bar=row(panel)
  heading=add(bar,'h2',draft.title||'New course')
  status=add(bar,'small','Draft on this device')
  action(bar,'Preview',()=>choose(selected,'Preview'))
  action(bar,'Export ZIP ↓',async()=>{
   const copy=structuredClone(draft)
   const previous=storage.getItem('exported:'+copy.id)
   const entries=await repository(copy,changes)
   const current=JSON.parse(new TextDecoder().decode(entries[0][1])).courses[0]
   if(previous){
    const old=JSON.parse(previous)
    if(!newer(copy.version,old.version)&&(old.sha256!==current.sha256||copy.version!==old.version))throw Error('Increase the version in Course details before exporting a changed course.')
   }
   download(copy.id+'-'+copy.version+'.zip',zip(entries))
   storage.setItem('exported:'+copy.id,JSON.stringify(current))
  },'action')
  const workspace=add(panel,'div','','studio')
  action(workspace,'Course outline ▾',()=>tree.classList.toggle('folded'),'tab mobile-tool')
  tree=add(workspace,'div','','outline'+(selected===draft?'':' folded'))
  area=add(workspace,'section','','author')
  outline();content()
 }
 draw()
}
