// Shared by the creator and the learner. Only fixed tags and local media are emitted.
globalThis.lessonHTML=(body,course)=>{
 const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const inline=s=>escape(s).replace(/\*\*([^*]+)\*\*|`([^`]+)`/g,(_,strong,code)=>strong?'<strong>'+strong+'</strong>':'<code>'+code+'</code>')
 const out=[]
 let code=null
 const flush=()=>{out.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');code=null}
 for(const line of body.split(/\r?\n/)){
  if(line.startsWith('```')){if(code)flush();else code=[];continue}
  if(code){code.push(line);continue}
  if(!line.trim())continue
  const m=line.match(/^!\[([^\]]*)\]\(([a-z][a-z0-9-]{0,62})\)$/)
  if(m){
   const [,alt,id]=m,img=course.images?.[id],video=course.videos?.[id]
   if(typeof img==='string'&&img.startsWith('data:image/png;base64,')){
    out.push('<img style="max-width:100%" alt="'+escape(alt)+'" src="'+escape(img)+'">');continue
   }
   if(typeof video==='string'&&/^data:video\/(mp4|webm);base64,/.test(video)){
    out.push('<video controls playsinline preload="none" style="max-width:100%" aria-label="'+escape(alt)+'" src="'+escape(video)+'"></video>');continue
   }
  }
  if(/^#{1,3} /.test(line))out.push('<h3>'+inline(line.slice(line.indexOf(' ')+1))+'</h3>')
  else out.push('<p>'+inline(line.replace(/^- /,'• '))+'</p>')
 }
 if(code)flush()
 return out.join('')
}
