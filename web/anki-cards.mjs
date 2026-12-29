// Anki import is data-only. Never instantiate package HTML or use an imported URL.
const utf8=new TextDecoder('utf-8',{fatal:true})
const index=/^(0|[1-9]\d{0,5})$/
const mime=/^data:(image\/(?:png|jpeg)|audio\/(?:wav|mpeg|ogg));base64,/
const bad=()=>{throw Error('Malformed Anki metadata')}

// The two Anki protobuf messages used here only need length-delimited fields.
// Skip all other scalar fields, including 64-bit template IDs.
function* fields(bytes){
 let i=0
 function integer(){
  let n=0
  for(let j=0;j<5&&i<bytes.length;j++){
   const b=bytes[i++]
   n+=(b&127)*2**(7*j)
   if(b<128)return n
  }
  bad()
 }
 while(i<bytes.length){
  const tag=integer(),id=Math.floor(tag/8)
  if(!id)bad()
  switch(tag%8){
   case 0:{
    let n=0
    do{if(++n>10||i>=bytes.length)bad()}while(bytes[i++]>=128)
    break
   }
   case 1:i+=8;break
   case 2:{
    const len=integer()
    if(i+len>bytes.length)bad()
    yield [id,bytes.subarray(i,i+len)]
    i+=len
    break
   }
   case 5:i+=4;break
   default:bad()
  }
  if(i>bytes.length)bad()
 }
}
export function templateConfig(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>256000)return null
 const pair=['','']
 for(const [k,v] of fields(bytes))if(k<=2)pair[k-1]=utf8.decode(v)
 return pair
}
export function mediaNames(bytes,modern){
 const names=new Map()
 if(!bytes)return names
 if(bytes.length>4000000)bad()
 function add(id,name){
  if(!index.test(id)||typeof name!=='string'||name.length>512||names.size>=20000)bad()
  if(name&&!/[\\/:\x00-\x1f]/.test(name))names.set(name.normalize('NFC'),id)
 }
 if(!modern){
  for(const [id,name] of Object.entries(JSON.parse(utf8.decode(bytes))))add(id,name)
 }else{
  let i=0
  for(const [k,entry] of fields(bytes))if(k===1){
   for(const [field,v] of fields(entry))if(field===1)add(String(i),utf8.decode(v))
   if(++i>20000)bad()
  }
 }
 return names
}
function detect(b){
 const starts=(s,i=0)=>s.split('').every((v,j)=>b[i+j]===v.charCodeAt(0))
 const size=(w,h)=>w&&h&&w<=4096&&h<=4096&&w*h<=6000000
 if(b.length<12||b.length>2000000)return null
 const view=new DataView(b.buffer,b.byteOffset,b.length)
 if(b.length>=33&&starts('\x89PNG\r\n\x1a\n')&&starts('IHDR',12)&&size(view.getUint32(16),view.getUint32(20))){
  for(let p=8;p+12<=b.length;p+=view.getUint32(p)+12){
   if(starts('acTL',p+4))return null
   if(starts('IDAT',p+4))return 'image/png'
  }
 }
 if(starts('\xff\xd8')){
  let dimensions=false
  for(let p=2;p+9<=b.length&&b[p]===255;){
   const marker=b[p+1],len=view.getUint16(p+2)
   if(len<2||p+2+len>b.length)return null
   if(marker===218)return dimensions?'image/jpeg':null
   if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
    if(dimensions||![192,193,194].includes(marker)||len<8||!size(view.getUint16(p+7),view.getUint16(p+5)))return null
    dimensions=true
   }
   p+=2+len
  }
 }
 if(starts('RIFF')&&starts('WAVE',8))return 'audio/wav'
 if(starts('ID3')||(b[0]===255&&(b[1]&230)===226))return 'audio/mpeg'
 if(starts('OggS')&&b.length>28&&(starts('OpusHead',27+b[26])||starts('\x01vorbis',27+b[26])))return 'audio/ogg'
 return null
}
export function mediaData(bytes){
 const type=detect(bytes)
 if(!type)return null
 let binary=''
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return 'data:'+type+';base64,'+btoa(binary)
}
export function appendMedia(box,deck,card,side){
 const ids=card[side+'Media']
 if(!Array.isArray(ids))return
 for(const id of ids.slice(0,8)){
  if(typeof id!=='string'||!index.test(id))continue
  const src=deck.media?.[id]
  if(typeof src!=='string'||src.length>2666750)continue
  const match=mime.exec(src)
  if(!match)continue
  const image=match[1].startsWith('image/')
  if(image){
   try{
    const bytes=Uint8Array.from(atob(src.slice(match[0].length)),x=>x.charCodeAt(0))
    if(detect(bytes)!==match[1])continue
   }catch{continue}
  }
  const node=document.createElement(image?'img':'audio')
  if(image){node.alt='Card image';node.loading='lazy'}
  else{node.controls=true;node.preload='none';node.style.maxWidth='100%'}
  node.src=src
  box.append(node)
 }
}

const entities=s=>s.replace(/&(amp|nbsp|quot|lt|gt|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g,(_,k)=>{
 if(k[0]!=='#')return {amp:'&',nbsp:' ',quot:'"',lt:'<',gt:'>',apos:"'"}[k]
 const n=Number(k.slice(1).replace(/^x/,'0x'))
 return n<=0x10ffff?String.fromCodePoint(n):'�'
})
const inert=s=>s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
function convert(raw,resolve){
 const refs=[]
 function attach(name,image){
  name=entities(name).normalize('NFC')
  try{name=decodeURIComponent(name)}catch{}
  const key=resolve(name,image)
  if(key!==undefined&&refs.length<8&&!refs.includes(key))refs.push(key)
  return ' '
 }
 const text=entities(inert(raw)
  .replace(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi,(_,a,b,c)=>attach(a??b??c,true))
  .replace(/<(?:br|hr)\b[^>]*>|<\/(?:div|p|li|tr)>/gi,'\n')
  .replace(/<[^>]*>/g,'')
  .replace(/\[sound:([^\]]+)\]/gi,(_,name)=>attach(name,false))).trim()
 return {text:text||(refs.length?'[Media]':''),refs}
}
// Expand only named values and conditional sections. No HTML, scripts, template
// expressions or external resources are evaluated. The answer omits FrontSide.
function fill(template,values,hide,ord){
 if(typeof template!=='string'||template.length>64000)return ''
 const stack=[true]
 let out='',last=0
 for(const m of template.matchAll(/\{\{([^{}]{1,256})\}\}/g)){
  const enabled=stack.at(-1),token=m[1].trim()
  if(enabled)out+=template.slice(last,m.index)
  last=m.index+m[0].length
  if(token[0]==='#'||token[0]==='^'){
   stack.push(enabled&&(Boolean(values.get(token.slice(1))?.trim())===(token[0]==='#')))
  }else if(token[0]==='/'){
   if(stack.length>1)stack.pop()
  }else if(enabled&&token!=='FrontSide'){
   const parts=token.split(':'),name=parts.pop()
   let value=values.get(name)||''
   if(parts.includes('cloze'))value=cloze(value,hide,ord)
   if(parts.includes('type')&&hide)value=''
   out+=value
  }
  if(out.length>64000)return ''
 }
 return out+(stack.at(-1)?template.slice(last):'')
}
function cloze(text,hide,ord){
 return text.replace(/\{\{c(\d+)::(.*?)(?:::(.*?))?\}\}/gs,(_,i,a,h)=>hide&&+i===ord+1?'['+(h||'…')+']':a)
}
export function noteCard(text,ord,model,resolve=()=>undefined){
 if(typeof text!=='string'||text.length>64000||!Number.isInteger(ord)||ord<0)return null
 const fields=text.split('\x1f')
 const first=model?.templates[0]
 const template=model?.templates[ord]||(/cloze:/.test(first?.[0])?first:null)
 let sides
 if(template&&model.names.length){
  const values=new Map()
  model.names.forEach((name,i)=>values.set(name,fields[i]||''))
  sides=template.map((s,i)=>fill(inert(s),values,!i,ord))
 }else if(/\{\{c\d+::/.test(fields[0])){
  sides=[cloze(fields[0],true,ord),[cloze(fields[0],false,ord),...fields.slice(1)].join('\n')]
 }else{
  if(ord>1)return null
  if(ord===1)[fields[0],fields[1]]=[fields[1],fields[0]]
  sides=[fields[0]||'',fields.slice(1).join('\n')]
 }
 const [front,back]=sides.map(s=>convert(s,resolve))
 if(!front.text||!back.text||front.text.length+back.text.length>12000)return null
 const card={front:front.text,back:back.text}
 if(front.refs.length)card.frontMedia=front.refs
 if(back.refs.length)card.backMedia=back.refs
 return card
}
