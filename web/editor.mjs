import './progress.js'
import {storage} from './profile.mjs'
import {validate,icons,accents} from './format.mjs'
const uid=()=> 'x'+OCProgress.uuid()
const question=()=>({id:uid(),q:'',o:['','','',''],w:''})
const lesson=()=>({id:uid(),name:'',title:'',body:'',refs:'',questions:[question()]})
const unit=()=>({id:uid(),name:'',lessons:[lesson()]})
const fresh=()=>({format:1,id:'',title:'',description:'',version:'1.0.0',level:'Beginner',accent:'blue',icon:'book',buddy:'bird',units:[unit()]})
let draft=JSON.parse(storage.draftV1||'null')||fresh()
export function editor(panel,notice,install){
 function add(parent,tag,text){
  const e=document.createElement(tag);e.textContent=text||'';parent.append(e);return e
 }
 function act(parent,label,fn){
  const b=add(parent,'button',label);b.className=label==='Remove'?'remove':'tab'
  b.onclick=async()=>{try{notice.textContent='';await fn()}catch(e){alert(e.message)}}
 }
 function save(){storage.draftV1=JSON.stringify(draft)}
 function field(parent,obj,key,name,type){
  const label=add(parent,'label',name)
  const input=add(label,Array.isArray(type)?'select':type||'input')
  if(Array.isArray(type))for(const option of type)add(input,'option',option)
  if(type==='textarea')input.rows=4
  input.value=obj[key]||''
  input.oninput=()=>{obj[key]=input.value;save()}
 }
 function group(parent,array,title,create,fields){
  function append(item){
   const d=add(parent,'details')
   add(d,'summary',title+' · '+(item.name||item.q||'New').slice(0,65))
   fields(d,item)
   act(d,'Remove',()=>{if(confirm('Remove this '+title+'?')){array.splice(array.indexOf(item),1);d.remove();save()}})
   return d
  }
  const list=add(parent,'div')
  parent=list
  array.forEach(append)
  act(list.parentNode,'+ '+title,()=>{const item=create();array.push(item);append(item).open=true;save()})
 }
 function decks(box,parent){
  const card=()=>({id:uid(),front:'',back:''})
  group(box,parent.decks??=[],'Deck',()=>({id:uid(),name:'',cards:[card()]}),(d,item)=>{
   field(d,item,'name','Deck name')
   group(d,item.cards,'Card',card,(c,x)=>{
    field(c,x,'front','Front','textarea');field(c,x,'back','Back','textarea')
   })
  })
 }
 function draw(){
  panel.replaceChildren()
  add(panel,'p','Draft saved on this device. Give each module at least five questions. Put the correct answer first. Choices shuffle during study.')
  const bar=add(panel,'div');bar.className='tools'
  act(bar,'New draft',()=>{if(confirm('Replace this draft?')){draft=fresh();save();draw()}})
  act(bar,'Validate',()=>{const s=validate(draft);alert('Valid · '+s.questions+' questions · '+s.minutes+' min')})
  act(bar,'Install',()=>install(draft))
  act(bar,'Export JSON',()=>{
   validate(draft)
   const a=document.createElement('a')
   a.download=draft.id+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)+'\n'],{type:'application/json'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  })
  const label=add(panel,'label','Load a course JSON file')
  const file=add(label,'input');file.type='file';file.accept='.json'
  file.onchange=async()=>{
   try{
    const f=file.files[0];if(!f)return
    if(f.size>4000000)throw Error('4 MB limit')
    const c=JSON.parse(await f.text());validate(c)
    if(confirm('Replace your draft with this file?')){draft=c;save();draw()}
   }catch(e){alert(e.message)}
  }
  for(const [k,l] of [['id','Course ID (lowercase, digits and hyphens)'],['title','Title'],['version','Version'],['description','Description'],['level','Difficulty']])field(panel,draft,k,l)
  field(panel,draft,'icon','Icon',icons);field(panel,draft,'accent','Accent',accents);field(panel,draft,'buddy','Mascot',['bird','cat','bear'])
  decks(panel,draft)
  group(panel,draft.units,'Module',unit,(d,u)=>{
   field(d,u,'name','Module name')
   decks(d,u)
   group(d,u.lessons,'Chapter',lesson,(a,l)=>{
    for(const k of ['name','title','body','refs'])field(a,l,k,{name:'Short name',title:'Heading',body:'Chapter and worked example',refs:'Source'}[k],k==='body'?'textarea':null)
    decks(a,l)
    group(a,l.questions,'Question',question,(b,q)=>{
     field(b,q,'q','Question','textarea')
     const numeric=add(b,'label','Numeric answer '),box=add(numeric,'input')
     box.type='checkbox';box.style.width='auto';box.checked=!!q.numeric
     box.onchange=()=>{q.numeric=box.checked;if(q.numeric)q.o.splice(1,3,'','','');save();choices()}
     const options=add(b,'div')
     function choices(){options.replaceChildren();q.o.forEach((_,i)=>{if(!i||!q.numeric)field(options,q.o,i,i?'Distractor '+i:'Correct answer')})}
     choices();field(b,q,'w','Explanation','textarea')
    })
   })
  })
 }
 draw()
}
