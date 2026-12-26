

const COURSE=structuredClone(parent.currentCourse)
const scope=parent.currentKey,key=parent.profilePrefix+'save:'+scope, hosted=false
let deviceId
try{
 deviceId=localStorage.getItem('oc.device')
 if(!deviceId){deviceId=OCProgress.uuid();localStorage.setItem('oc.device',deviceId)}
}catch{deviceId=OCProgress.uuid()}
function logProgress(type,target,details={}){
 const journal=master.journal??=OCProgress.journal()
 OCProgress.append(journal,{id:OCProgress.uuid(),device:deviceId,at:Date.now(),type,target,...details})
}
function diagram(id){
 return id?'<img alt="Course diagram" src="'+COURSE.images[id]+'" style="display:block;width:100%;max-width:760px">':''
}
let S,master,rev=0,server=false,conflict=false,queue=Promise.resolve(),tab='home',report=null,clockID,storeOK=true

document.title=COURSE.title
function victory(){}
const $=id=>document.getElementById(id);
const esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;");
const shuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
let audioCtx,quiet=false,sound=true;
try{quiet=localStorage.getItem(key+':quiet')==='yes';sound=localStorage.getItem(key+':sound')!=='off'}catch{}
function fx(type){
 if(!sound||quiet)return
 try{
 const ctx=audioCtx??=new (window.AudioContext||window.webkitAudioContext)()
 if(ctx.state==='suspended')ctx.resume()
 const tune={tap:[[0,65,.095]],hit:[[0,74,.23],[.085,81,.34]],miss:[[0,64,.18],[.105,60,.26]],win:[[0,69,.23],[.09,74,.25],[.18,78,.31],[.29,81,.45]],level:[[0,62,.46],[.08,69,.32],[.16,74,.32],[.24,78,.34],[.36,81,.48],[.36,86,.62]]}[type]
 const now=ctx.currentTime+.012
 for(const [delay,midi,duration] of tune){
 const t=now+delay,hz=440*2**((midi-69)/12)
 for(const [partial,volume] of [[1,1],[2,.21],[3.01,.07]]){
 const osc=ctx.createOscillator(),env=ctx.createGain()
 osc.frequency.setValueAtTime(hz*partial*(type==='miss'?1.035:.976),t)
 osc.frequency.exponentialRampToValueAtTime(hz*partial,t+.035)
 const end=t+duration/Math.sqrt(partial),amp=(type==='tap'?.043:.115)*volume
 env.gain.setValueAtTime(0,t)
 env.gain.linearRampToValueAtTime(amp,t+.008)
 env.gain.exponentialRampToValueAtTime(.0001,end)
 osc.connect(env).connect(ctx.destination)
 osc.start(t);osc.stop(end+.01)
 }}
 }catch(e){console.warn('Audio unavailable',e)}
}
const styles=[
 [1,'Sky','#1ab7eb','#6750d9'],[2,'Peach','#ff8970','#bd4256'],[4,'Lagoon','#12bca4','#14679e'],[7,'Honey','#ffbb27','#aa582c'],[10,'Orchid','#ac80fa','#5336ae'],[14,'Mint','#81cf37','#117b63'],[18,'Ember','#ff604a','#643c72'],[23,'Midnight','#45568e','#da65ab'],[28,'Glacier','#82dcee','#2d57ba'],[33,'Solar','#ffd042','#e55223']]
function birdStyle(i){
 const [,name,base,accent]=styles[i]||styles[0]
 return bird.replace('#1ab7eb',base).replaceAll('#098ccb',base).replaceAll('#7655eb',accent).replaceAll('#6750d9',accent).replace('#9a85ff',base)
}
function rewards(){
 const next=styles.find(([l])=>l>rank())
 return '<section class="card"><div class="tag">Level '+rank()+' · '+xp()+' XP</div><h2>Study buddies</h2><p>Earn 20 XP the first time you get a question right without a flag or solution. Five new clears earn one level.</p>'+meter(xp()%100,100)+'<p>'+ (100-xp()%100)+' XP to level '+(rank()+1)+(next?' · '+next[1]+' unlocks at level '+next[0]:' · All colors unlocked')+'</p><div class="closet">'+styles.map(([l,name],i)=>'<button data-act="wear:'+i+'" '+(rank()<l?'disabled':'')+' aria-pressed="'+((S.skin||0)===i)+'">'+birdStyle(i)+'<strong>'+name+'</strong><small>'+(rank()<l?'Level '+l:(S.skin||0)===i?'Equipped':'Equip')+'</small></button>').join('')+'</div></section>'
}
const xp=()=>Q.filter(q=>st(q).earned||st(q).last&&done(q)).length*20,
rank=()=>1+Math.floor(xp()/100);
function hud(){
return `<div class="hud">${gameHUD()}${[['sound',sound&&!quiet,'Sound'],['quiet',quiet,'Focus mode']].map(([key,on,label])=>`<button aria-label="${label}" title="${label} · ${on?'On':'Off'}" aria-pressed="${!!on}" data-act="${key}">${icon(key==='sound'&&!on?'mute':key)}</button>`).join('')}</div>`
}
const st=q=>S.stats[q.i]||{},done=q=>st(q).done,weak=q=>st(q).need>0;

const Q=[],MODS={},miniLessons={},wOrder=[],NOTES={}
const colors=[['#53bf11','#368e08'],['#089fe6','#0876bc'],['#9060ed','#6937bf'],['#00ad99','#008277'],['#ee8c11','#bd6500'],['#e65c85','#be3563']]
const safe=s=>esc(s).replace(/"/g,'&quot;').replace(/>/g,'&gt;')
for(const u of COURSE.units)for(const l of u.lessons){
 l.body=l.body.split(/\n+/).map(p=>'<p>'+safe(p)+'</p>').join('')
}
const tracks=COURSE.units.map((u,i)=>{
 const m=String(i+1)
 MODS[m]=safe(u.name);wOrder.push(m)
 NOTES[m]=u.lessons.map((l,j)=>'<h3>Chapter '+(j+1)+' · '+esc(l.title)+'</h3>'+l.body+'<p class="mut">'+esc(l.refs||'')+'</p>').join('')
 return [MODS[m],...colors[(i+['green','blue','purple','mint','orange','pink'].indexOf(COURSE.accent))%colors.length],u.lessons.map((l,j)=>{
 const lesson='unit'+i+'q'+j
 miniLessons[lesson]={...l,refs:l.refs||''}
 const ids=l.questions.map(item=>Q.push({...item,m,i:Q.length,lesson})-1)
 return ["Chapter "+(j+1)+" · "+safe(l.name),ids,'']
 })]
})
const wSets={quick:'Quick review',all:'All questions',weak:'Misses and flags',concept:'Multiple choice',numbers:'Calculations',practice:'Original questions',...MODS},sets=wSets
const pool=k=>lookup.has(k)?lookup.get(k).ids.map(i=>Q[i]):Q.filter(q=>['all','quick','practice'].includes(k)||k===q.m||k==='weak'&&weak(q)||k==='numbers'&&q.numeric||k==='concept'&&!q.numeric),
count=k=>pool(k).filter(done).length, pct=(n,d)=>d?Math.round(n/d*100):0,
meter=(n,d)=>`<div class="meter"><i style="width:${pct(n,d)}%"></i></div>`,
btn=(a,t,c='')=>`<button data-act="${a}" class="${c}">${t}</button>`,
primary=(a,t)=>btn(a,t,'pri'),go=(k,n,t)=>primary('start:'+k+':'+n,t),
note=t=>$('status').textContent=t;
function blankDB(){return {v:1,stats:{},best:0,runs:[],run:null}}

function loadDesk(data){
 if(data.courseId&&data.courseId!==COURSE.id)throw Error('Wrong course')
 master=data;master.courseId=COURSE.id
 S=master.wifi??=blankDB()
 current=-1;report=null;paceSnapshot=null
 tab=S.run?.timed?'play':'home'
 if(S.run?.timed&&S.run.end<=Date.now())finish()
}
const steps=tracks.flatMap((t,u)=>t[3].map(([name,ids,tip],i)=>({name,ids,tip,u,i,key:'unit'+u+'q'+i})))
const lookup=new Map(steps.map(t=>[t.key,t]))
for(let t of steps)wSets[t.key]=t.name
Object.assign(wSets,{mixed:'Mixed mock',sprint:'Sprint'})
tracks.forEach((t,i)=>wSets['gate'+i]=t[0]+' checkpoint')
const gate=i=>btn('mock:gate'+i+':5',(S.gates?.['gate'+i]?'✓ ':'')+'Module boss · 6 min')
let current=-1
const cleared=t=>t.ids.every(i=>done(Q[i]))
const art={
home:'M3 10L12 3L21 10V20H15V14H9V20H3Z',
drill:'M4 7L8 3M2 5L6 9M6 5L19 18M15 18L19 14M16 21L21 16M18 22L22 18M3 6L6 3',
exam:'M6 4H18V8C18 18 6 18 6 8ZM6 6H2Q2 12 7 12M18 6H22Q22 12 17 12M12 15V20M7 21H17',
notes:'M12 6Q8 3 2 5V19Q8 17 12 20Q16 17 22 19V5Q16 3 12 6V20',
progress:'M4 20V12H8V20ZM11 20V4H15V20ZM18 20V9H22V20Z',
sound:'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
mute:'M3 9H7L12 5V19L7 15H3ZM16 10L21 15M21 10L16 15',
quiet:'M3 9V4H8M16 4H21V9M21 15V20H16M8 20H3V15M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12',
check:'M5 12L10 17L20 6',star:'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z',
wifi:'M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20H12.1',
bolt:'M14 2L4 14H11L10 22L20 10H13Z',gem:'M2 9L7 3H17L22 9L12 21ZM2 9H22M8 9L12 21L16 9',
list:'M4 6H5M4 12H5M4 18H5M10 6H21M10 12H21M10 18H21',
flag:'M5 22V4Q9 1 13 4T21 4V14Q17 17 13 14T5 14'}
function icon(k){return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${art[k]}" stroke="currentColor" stroke-width="${k==='check'?3.8:2.3}" fill="${['bolt','star'].includes(k)?'currentColor':'none'}" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
const bird=`<svg class="buddy" viewBox="0 0 160 162" aria-hidden="true">
<ellipse cx="78" cy="147" rx="55" ry="9" fill="#e6eff7"/>
<g fill="#ffc034"><path d="M17 44l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM133 16l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z"/><ellipse cx="54" cy="140" rx="15" ry="7"/><ellipse cx="101" cy="140" rx="15" ry="7"/></g>
<path d="M30 83Q27 39 65 33Q50 12 80 29Q92 7 94 34Q133 40 129 90Q132 143 79 142Q21 142 30 83" fill="#1ab7eb"/>
<path d="M29 78C21 1 135 3 131 79" stroke="#213d71" stroke-width="9" fill="none"/>
<rect x="17" y="65" width="20" height="40" rx="10" fill="#7655eb"/><rect x="122" y="65" width="20" height="40" rx="10" fill="#7655eb"/>
<path fill="white" d="M39 81Q42 34 80 60Q117 34 121 81Q122 126 81 131Q35 124 39 81"/>
<g fill="#1d345e"><ellipse cx="65" cy="79" rx="8" ry="11"/><ellipse cx="97" cy="79" rx="8" ry="11"/></g><g fill="white"><circle cx="68" cy="76" r="3"/><circle cx="100" cy="76" r="3"/></g>
<path fill="#ffac21" d="M70 90Q80 79 91 90L80 100Z"/>
<path d="M30 94L80 108L129 94V132L80 147L30 132Z" fill="#6750d9"/><path d="M80 108L129 94V132L80 147Z" fill="#9a85ff"/>
<path d="M36 92Q62 91 80 106Q96 92 124 92" stroke="#e8efff" stroke-width="5" fill="none"/>
<g fill="#098ccb"><ellipse cx="32" cy="116" rx="16" ry="11" transform="rotate(26 32 116)"/><ellipse cx="126" cy="116" rx="16" ry="11" transform="rotate(-26 126 116)"/></g></svg>`
let readingKey=null
function readClock(ms){
 const seconds=Math.floor((Number(ms)||0)/1000)
 return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
}
function readingLabel(){
 return readClock(S.readBy?.[readingKey])+' read · '+readClock(S.readMs)+' total'
}
function openLesson(k){
 const t=lookup.get(k),lesson=miniLessons[k]
 current=t.u
 sample();readingKey=k;activeUntil=Date.now()+120000
 const n=t.ids.filter(i=>!done(Q[i])).length
 wDialog(t.name,`<article class="micro"><div class="row"><span class="tag">90 SEC · LEARN &amp; APPLY</span><small id="readingTime">${readingLabel()}</small></div><h2>${esc(lesson.title)}</h2>${lesson.body}<p class="mut">${esc(lesson.refs)}</p></article><div class="row gap"><small>${t.ids.length} questions · ${count(k)} cleared</small>${primary('start:'+k+':'+t.ids.length,(n?'Start quiz':'Replay quiz')+' →')}</div>`)
}
function leaveReading(){
 if(!readingKey)return
 sample();readingKey=null;activeUntil=0
 if(unsavedMs>0&&!conflict)save()
}
$('viewer').addEventListener('close',()=>{if(!$('viewer').open)leaveReading()})
function begin(k){
 let a=pool(k),label=a.every(done)?'Replay':lookup.has(k)&&a.some(q=>st(q).last)?'Continue':'Start'
 return go(k,a.length,label+' →')
}
let activeUntil=0,lastSample=0,unsavedMs=0
function sample(){
 const now=Date.now(),elapsed=Math.min(activeUntil,now)-lastSample
 if(lastSample&&elapsed>0&&now-lastSample<15000&&S){
 S.activeMs=(Number(S.activeMs)||0)+elapsed
 if(readingKey&&$('viewer').open){
 S.readBy??={};S.readBy[readingKey]=(Number(S.readBy[readingKey])||0)+elapsed
 S.readMs=(Number(S.readMs)||0)+elapsed
 }
 unsavedMs+=elapsed
 }
 lastSample=now
}
function studying(e){
 if(!S||document.hidden)return
 sample()
 if(['play','notes','result'].includes(tab)||$('viewer').open||e.target.closest?.('[data-act^="lesson:"],[data-act^="start:"],[data-act^="mock:"],[data-act="resume"],[data-act="tab:notes"]'))activeUntil=Date.now()+120000
}
for(const type of ['pointerdown','keydown','input','wheel','touchmove'])document.addEventListener(type,studying,{capture:true,passive:true})
function stopPace(){
 sample();activeUntil=0
 if(unsavedMs>500&&server&&!conflict)save()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPace()})
window.addEventListener('pagehide',stopPace)
function duration(minutes){
 const m=Math.ceil(minutes)
 return (m>=60?Math.floor(m/60)+'h ':'')+(m%60)+'m'
}
function pacing(){
 const mins=(Number(S.activeMs)||0)/60000
 const clearedCount=Q.filter(done).length
 const remaining=remainingMinutes()
 const work=Math.max(0,planned-remaining)
 const measured=work>0&&mins>0&&clearedCount>0
 const speed=measured?work/mins:1
 const left=remaining/speed
 const date=new Date(Date.now()+left*60000)
 const end=date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit',...(date.toDateString()!==new Date().toDateString()?{weekday:'short'}:{})})
 const diff=planned-mins-left
 const elapsed=Math.floor(mins)+':'+String(Math.floor(mins*60)%60).padStart(2,'0')
 return {mins,remaining,work,left,measured,speed,end,diff,elapsed,clearedCount}
}
let paceSnapshot=null
function paceText(compact=false){
 if(!paceSnapshot||Date.now()-paceSnapshot.at>=60000){
  const metrics=pacing()
  paceSnapshot={at:Date.now(),full:formatPace(metrics,false),mini:formatPace(metrics,true)}
 }
 return compact?paceSnapshot.mini:paceSnapshot.full
}
function formatPace(metrics,compact){
 const {mins,remaining,work,left,measured,speed,end,diff,elapsed,clearedCount}=metrics
 const eta=!remaining?'Course complete':measured?'Finish ≈ '+end:'Target finish · '+end
 const status=measured?(diff>=0?'Ahead by ':'Behind by ')+duration(Math.abs(diff)):'Clear a question to estimate your pace'
 const label=measured?speed.toFixed(2)+'× plan':'Target pace'
 if(compact)return label+' · '+duration(left)+' left · '+eta
 return '<div class="row"><strong>'+label+'</strong><span class="tag">'+(activeUntil>Date.now()?'Active ':'Paused ')+elapsed+'</span></div>'+meter(work,planned)+'<p style="font-size:14px">Reading '+readClock(S.readMs)+' · Practice '+readClock(Math.max(0,(S.activeMs||0)-(S.readMs||0)))+'</p><h2>'+eta+'</h2><p>'+duration(left)+' left · '+status+'</p><small>'+(measured&&clearedCount<5?'Early estimate · ':'')+'Updates every minute. Assumes continuous study. Pauses after 2 min idle or when hidden.</small>'
}
function paceCard(){
 return '<section class="card"><div class="tag">STUDY PACE</div><div id="pace">'+paceText()+'</div><details><summary>How the estimate works</summary><p>Active time includes mini lessons and retries. Reading is part of the study budget. Each cleared choice earns 40 seconds of planned work, each calculation 100 seconds, each mini lesson 90 seconds once you start its quiz or clear it and each passed unit boss 6 minutes. A fully answered final boss earns '+examMinutes+' minutes. The forecast divides remaining work by your average pace. Breaks push the finish time later.</p></details></section>'
}
setInterval(()=>{
 if(!S)return
 focusTick();sample()
 if(paceSnapshot&&Date.now()-paceSnapshot.at<60000)return
 paceText()
 if(readingKey&&$('readingTime'))$('readingTime').textContent=readingLabel()
 if($('pace'))$('pace').innerHTML=paceText()
 if($('paceMini'))$('paceMini').textContent=paceText(true)
},1000)

Object.assign(wSets,{lightning:'Lightning round',final:'Final boss',revenge:'Revenge round',retention:'Delayed recall'})
const passedUnit=u=>S.gates?.['gate'+u]&&steps.filter(t=>t.u===u).every(cleared)
function unitPool(u){return steps.filter(t=>t.u===u).flatMap(t=>pool(t.key))}
const cleanAnswer=x=>x.p===0&&!x.g&&!x.helped
function newItem(q,k){
 const x={id:q.i,o:shuf([0,1,2,3]),p:null,g:false}
 if(q.variants?.length&&k!=='practice')x.seed=Math.floor(Math.random()*4294967296)
 return x
}
function mature(q){
 const a=st(q)
 return !!a.done&&((S.turn||0)-(a.firstTurn??-10)>=5||Date.now()-(a.firstTime||a.last)>=300000)
}
function difficulty(q){
 return q.numeric?3:q.q.length>125?2:q.q.length>80?1:0
}
function bossItems(u){
 const groups=steps.filter(t=>t.u===u)
 const candidates=unitPool(u)
 const selected=[]
 const pick=list=>{
 const options=shuf(list.filter(q=>!selected.includes(q))).sort((a,b)=>Number(mature(b))-Number(mature(a))||Number(!!st(a).mastered)-Number(!!st(b).mastered)||Number(weak(b))-Number(weak(a)))
 if(options.length)selected.push(options[0])
 }
 groups.forEach(t=>pick(pool(t.key)))
 while(selected.length<5&&selected.length<candidates.length)pick(candidates)
 return selected.sort((a,b)=>difficulty(a)-difficulty(b))
}
function finalItems(n){
 const score=q=>weak(q)?6:!st(q).last?3:!st(q).mastered?2:0
 const risk=m=>pool(m).reduce((s,q)=>s+score(q),0)/pool(m).length
 const priority=q=>risk(q.m)*2+score(q)+Math.random()
 const ranked=list=>list.map(q=>[q,priority(q)]).sort((a,b)=>b[1]-a[1]).map(v=>v[0])
 const selected=wOrder.map(m=>ranked(pool(m))[0])
 const extra=ranked(Q.filter(q=>!selected.includes(q)))
 while(selected.length<n&&extra.length){
 let i=extra.findIndex(q=>selected.filter(x=>x.m===q.m).length<4)
 selected.push(extra.splice(i<0?0:i,1)[0])
 }
 return shuf(selected)
}
function recallList(){
 return Q.filter(q=>mature(q)&&!st(q).mastered)
}
function revengeList(){
 return Q.filter(weak).sort((a,b)=>(st(a).due||0)-(st(b).due||0))
}
function insertReview(r){
 if(r.timed||['practice','revenge','retention'].includes(r.k))return
 const q=revengeList().find(q=>st(q).due!=null&&st(q).due<=S.turn&&!r.items.some(x=>x.id===q.i&&x.revenge))
 if(!q)return
 const at=r.items.findIndex((x,i)=>i>r.i&&x.id===q.i)
 const next=at<0?newItem(q,r.k):r.items.splice(at,1)[0]
 next.revenge=true;r.items.splice(r.i+1,0,next)
}
function trackAttempt(x,q,a){
 S.turn=(S.turn||0)+1
 if(cleanAnswer(x)){
 if(mature(q)){a.mastered=true;x.retained=true}
 if(!st(q).done||a.firstTurn==null){a.firstTurn=S.turn;a.firstTime=Date.now()}
 delete a.due
 }else{
 a.mastered=false;delete a.firstTurn;delete a.firstTime;a.due=S.turn+5
 }
}
function remainingMinutes(){
 return 1.5*steps.filter(t=>!S.readDone?.[t.key]&&!cleared(t)).length+
 Q.filter(q=>!done(q)).reduce((a,q)=>a+(q.numeric?100:40)/60,0)+
 6*tracks.filter((_,i)=>!S.gates?.['gate'+i]).length+(S.finalDone?0:examMinutes)
}

const nCalc=Q.filter(q=>q.numeric).length,nChoice=Q.length-nCalc,examSize=Math.min(20,Q.length),sprintSize=Math.min(12,Q.length)
const examMinutes=Math.ceil(examSize*1.2)
const planned=steps.length*1.5+(nCalc*100+nChoice*40)/60+tracks.length*6+examMinutes
function bossLabel(i){
 return passedUnit(i)?'Module complete ✓':S.gates?.['gate'+i]?'Boss passed · Finish chapters':'Module boss · 6 min'
}
function drillTools(){
 const n=revengeList().length,m=recallList().length
 return '<section class="card"><h2>Retrieval practice</h2><p>Misses and flags return after five other attempts during practice. Confirm retention with a second clean answer after five other questions or five minutes.</p><div class="mocklist">'+
 primary('mock:lightning:5','Lightning · 5 in 90 seconds')+
 (n?btn('start:revenge:'+n,'Revenge round · '+n):'')+
 (m?btn('start:retention:'+Math.min(10,m),'Delayed recall · '+Math.min(10,m)):'')+
 btn('start:practice:'+Q.length,'Original questions · '+Q.length)+'</div></section>'
}

// Base XP controls levels. Purchases spend only the wallet balance.
const gameCatalog=[
 ['sky','Sky','theme',0,'#e2f4ff','#0677b6'],
 ['berry','Mulberry','theme',120,'#f2e6fd','#7443ae'],
 ['jade','Sea glass','theme',220,'#d7f6ec','#007660'],
 ['apricot','Sunset','theme',350,'#ffe7d9','#b04b21'],
 ['bird','Pip','buddy',0],['cat','Miso','buddy',180],['bear','Maple','buddy',320],
 ['bare','Classic','gear',0],['glasses','Specs','gear',60],['crown','Royal','gear',240],['grad','Graduate','gear',500]
]
const gameBadges={
 first:['First step','Earn your first 20 XP.'],
 combo:['On a roll','Land five clean answers in a row.'],
 back:['Comeback','Correct a previous miss without help.'],
 perfect:['Perfect lesson','Complete a whole lesson with every answer clean.'],
 math:['Number sense','Clear up to ten calculations.'],
 fifty:['Fifty strong','Earn base XP on fifty questions.'],
 boss:['Boss breaker','Pass a unit boss.'],
 all:['Full course','Pass every unit boss.']
}
if(!nCalc)delete gameBadges.math
if(Q.length<50)delete gameBadges.fifty
function gameState(){
 const g=S.game??={}
 g.owned??={};g.equip??={};g.badges??={};g.paid??={}
 if(!g.equip.buddy){g.equip.buddy=COURSE.buddy;g.owned[COURSE.buddy]=true}
 if(!Number.isSafeInteger(g.bonus)||g.bonus<0)g.bonus=0
 return g
}
function totalXP(){return xp()+gameState().bonus}
function walletXP(){
 const g=gameState()
 return Math.max(0,totalXP()-gameCatalog.reduce((sum,[id,,,price])=>sum+(g.owned[id]?price:0),0))
}
function gameHUD(){
 return '<button class="points" data-act="shop" title="XP shop and badges"><span class="level">Shop · Lv '+rank()+' &nbsp;</span>'+icon('bolt')+totalXP()+' XP</button>'
}
function gamePick(type){
 const g=gameState()
 return gameCatalog.find(([id,,kind,price])=>type===kind&&g.equip[type]===id&&(!price||g.owned[id]))||gameCatalog.find(x=>x[2]===type)
}
function gameBuddy(pet=gamePick('buddy')[0],gear=gamePick('gear')[0]){
 const [,,base,accent]=styles[S.skin]||styles[0]
 const cat=pet==='cat'
 let svg=birdStyle(S.skin||0)
 if(pet!=='bird'){
 const ears=cat?'<path d="M32 63 35 14 69 40 M90 40 125 14 128 63" fill="'+base+'"/><path fill="#ffb0aa" d="M41 40V26L55 38ZM106 38 119 26V40Z"/>':'<g fill="'+base+'"><circle cx="40" cy="39" r="22"/><circle cx="121" cy="39" r="22"/></g><g fill="#ffe2bb"><circle cx="40" cy="39" r="12"/><circle cx="121" cy="39" r="12"/></g>'
 const muzzle='<ellipse fill="'+(cat?'#fff2ec':'#ffe2bb')+'" cx="80" cy="92" rx="22" ry="13"/><path fill="#223355" d="M73 88 Q80 84 87 88 L80 94Z"/><path fill="none" stroke="#223355" stroke-width="2" stroke-linecap="round" d="M80 93q-3 8-9 3M80 93q3 8 9 3'+(cat?' M56 91 33 86M56 94 32 97M105 91 128 86M105 94 129 97':'')+'"/>'
 svg=svg.replace('<path d="M30 83',ears+'<path d="M30 83').replace('<path fill="#ffac21" d="M70 90Q80 79 91 90L80 100Z"/>',muzzle)
 }
 const extra={
 glasses:'<g stroke="#222946" stroke-width="4" fill="none"><circle cx="64" cy="79" r="14"/><circle cx="97" cy="79" r="14"/><path d="M78 79H83M50 76 34 71M111 76 126 71"/></g>',
 crown:'<path fill="#ffd049" stroke="#e68d00" stroke-width="3" d="M55 35 48 10 68 22 80 4 92 22 112 10 105 35Z"/><path fill="'+accent+'" d="M74 25 80 19 86 25 80 31Z"/>',
 grad:'<path fill="#28365e" d="M51 20H109V39Q80 31 51 39Z"/><path fill="#445183" d="M25 18 80 2 135 18 80 34Z"/><path fill="none" stroke="#ffc034" stroke-width="4" d="M80 18 118 22V49"/><circle fill="#ffc034" cx="118" cy="49" r="6"/>'
 }
 return svg.replace('</svg>',(extra[gear]||'')+'</svg>')
}
function gameApply(){
 const theme=gamePick('theme')
 document.body.dataset.studio=theme[0]
 document.body.style.setProperty('--gamewash',theme[4])
 document.body.style.setProperty('--gameink',theme[5])
}
function gameShop(){
 const g=gameState(),cash=walletXP(),active=!!S.run
 let html='<section class="gameLedger"><div><small>Available</small><strong>'+cash+' XP</strong></div><div><small>Lifetime</small><strong>'+totalXP()+' XP</strong></div><div><small>Combo bonus</small><strong>+'+g.bonus+' XP</strong></div></section>'
 html+='<p>Spending keeps your levels. Earn 20 XP per first clear. Clean streaks boost new clears to 30 XP from answer 3 and 40 XP from answer 5. Bonuses settle at round end.</p>'+btn('rewards','Level colors · '+rank())
 if(active)html+='<p class="mut">Finish the round to shop.</p>'
 for(const [kind,title] of [['buddy','Study buddies'],['gear','Accessories'],['theme','Themes']]){
 html+='<h3>'+title+'</h3><div class="shopGrid">'+gameCatalog.filter(x=>x[2]===kind).map(([id,name,,price,wash,ink])=>{
 const equipped=gamePick(kind)[0]===id,owned=!price||g.owned[id]
 const label=equipped?'Equipped':owned?'Equip':price+' XP'
 const preview=kind==='theme'?'<span class="gameSwatch" style="background:linear-gradient(130deg,'+wash+' 50%,'+ink+' 50%)"></span>':kind==='buddy'?gameBuddy(id,'bare'):gameBuddy(undefined,id)
 return '<button aria-pressed="'+equipped+'" data-act="shopitem:'+id+'" '+(active||equipped||(!owned&&price>cash)?'disabled':'')+'>'+preview+'<b>'+name+'</b><small>'+label+'</small></button>'
 }).join('')+'</div>'
 }
 html+='<h3>Achievements · '+Object.keys(gameBadges).filter(k=>g.badges[k]).length+'/'+Object.keys(gameBadges).length+'</h3>'+Object.entries(gameBadges).map(([k,[title,rule]])=>'<div class="gameBadge '+(g.badges[k]?'wonBadge':'')+'">'+icon(g.badges[k]?'check':'star')+'<div><b>'+title+'</b><br><small>'+rule+'</small></div></div>').join('')
 wDialog('XP shop & badges',html)
}
function gameAct(a,k,v){
 if(a==='shop'){gameShop();return true}
 if(a!=='shopitem')return false
 const item=gameCatalog.find(x=>x[0]===k)
 if(S.run||!item)return true
 const g=gameState(),[id,,kind,price]=item
 if(!g.owned[id]&&price>walletXP())return true
 const y=$('viewer').scrollTop
 g.owned[id]=true;g.equip[kind]=id;logProgress('shop',id)
 fx('hit');save();gameApply();render();gameShop();$('viewer').scrollTop=y
 return true
}
function gameClean(x){return x.p===0&&!x.g&&!x.helped&&!x.guessed}
function gameRecord(x,r){
 if(!r)return
 const i=r.items.indexOf(x)
 x.chain=gameClean(x)?1+(r.items[i-1]?.chain||0):0
 x.extra=x.points===20&&!gameState().paid[x.id]?(x.chain>=5?20:x.chain>=3?10:0):0
}
function gameFinish(r){
 if(r.paidOut||!r.items.length)return
 r.paidOut=true
 const g=gameState()
 r.badges=[];r.extra=0
 function unlock(k){
 if(!g.badges[k]){g.badges[k]=true;r.badges.push(k)}
 }
 for(const x of r.items){
 gameRecord(x,r)
 if(x.chain>=5)unlock('combo')
 if(gameClean(x)&&(x.before?.miss||st(Q[x.id]).miss))unlock('back')
 if(gameClean(x)&&x.points===20&&!g.paid[x.id]){g.paid[x.id]=true;r.extra+=x.extra}
 }
 g.bonus+=r.extra
 if(xp()>=20)unlock('first')
 if(xp()>=1000)unlock('fifty')
 if(nCalc&&Q.filter(q=>q.numeric&&st(q).earned).length>=Math.min(10,nCalc))unlock('math')
 const lesson=lookup.get(r.k)
 if(lesson&&r.items.every(gameClean)&&lesson.ids.every(id=>r.items.some(x=>x.id===id)))unlock('perfect')
 if(r.passed&&r.k.startsWith('gate'))unlock('boss')
 if(tracks.every((_,i)=>S.gates?.['gate'+i]))unlock('all')
}
function gameFeedback(x){
 return x.extra&&!quiet?'<p class="gamePerk">'+(x.extra===20?'2':'1.5')+'× combo · +'+Number(x.extra)+' XP at round end</p>':''
}
function gameSummary(r){
 const awards=(Array.isArray(r.badges)?r.badges:[]).filter(k=>Object.hasOwn(gameBadges,k)).map(k=>gameBadges[k][0])
 return '<div class="row gap">'+(r.extra?'<b class="gamePerk">+'+Number(r.extra)+' combo XP</b>':'')+(awards.length?'<strong>★ '+awards.join(' · ')+'</strong>':'')+btn('shop','XP shop · '+walletXP()+' XP')+'</div>'
}

// Numeric practice uses only the persisted seed and item ID. Keep plots tied to their original captions.

function variant(q,seed){
 if(!q.variants?.length)return q
 const v=q.variants[(seed>>>0)%(q.variants.length+1)]||q
 return {...q,...v,clue:v.clue||''}
}
function sprintState(now=Date.now()){
 const f=S.focus
 if(!f||(!Number.isFinite(f.end)&&!Number.isFinite(f.left)))return {phase:'idle'}
 const paused=Number.isFinite(f.left)
 const left=Math.min(1800000,Math.max(0,paused?f.left:f.end-now))
 const rest=left<=300000
 const minutes=Math.ceil((rest?left:left-300000)/60000)
 return {left,paused,minutes,phase:!left?'finished':rest?'break':'study'}
}
function sprintBody(state,mini){
 const {phase,paused,minutes}=state
 if(phase==='idle')return mini?'':'<div class="tag">FOCUS SPRINT</div><p>Study for 25 minutes, then take a 5-minute break. The sprint keeps running in the background.</p>'+primary('sprint:start','Start sprint')
 if(phase==='finished')return '<div class="sprint-line"><strong>Break complete</strong>'+btn('sprint:start','Next sprint')+btn('sprint:stop','Dismiss')+'</div>'
 const label=phase==='study'?'Focus':'Take a break'
 const actions=btn(paused?'sprint:resume':'sprint:pause',paused?'Resume':'Pause')+btn('sprint:stop','Stop')
 return '<div class="sprint-line"><strong>'+label+' · '+minutes+' min'+(paused?' · Paused':'')+'</strong>'+actions+'</div>'+(mini?'':'<small>'+(phase==='study'?'A 5-minute break follows automatically.':'Stretch and look away from the screen.')+' Exam clocks run independently.</small>')
}
function focusPanel(mini=false){
 const state=sprintState()
 return '<section data-sprint="'+(mini?'mini':'full')+'" class="studio-sprint '+(mini?'sprint-small':'card')+'" data-phase="'+state.phase+'" aria-label="Focus sprint" aria-live="polite">'+sprintBody(state,mini)+'</section>'
}
function focusTick(){
 if(!S)return
 const state=sprintState()
 document.querySelectorAll('[data-sprint]').forEach(panel=>{
  const mark=[state.phase,state.minutes,state.paused].join('/')
  if(panel.dataset.mark===mark)return
  panel.dataset.mark=mark
  panel.dataset.phase=state.phase
  const html=sprintBody(state,panel.dataset.sprint==='mini')
  if(panel.innerHTML!==html)panel.innerHTML=html
 })
}
function focusAct(a,k,v){
 if(a!=='sprint')return false
 const now=Date.now(),state=sprintState(now)
 if(k==='start'&&['idle','finished'].includes(state.phase))S.focus={end:now+1800000}
 else if(k==='pause'&&!state.paused&&state.left)S.focus={left:state.left}
 else if(k==='resume'&&state.paused&&state.left)S.focus={end:now+state.left}
 else if(k==='stop')delete S.focus
 else return true
 save()
 focusTick()
 return true
}
function studioReadiness(){
 // Only include completed rounds and checked practice responses. Never leak a timed score.
 const samples=new Map()
 const rounds=S.run&&!S.run.timed?[S.run,...S.runs]:S.runs
 for(const r of rounds){
  for(let i=r.items.length-1;i>=0;i--){
   const x=r.items[i]
   if(!Q[x.id]||x.p==null&&(!r.timed||r===S.run))continue
   const list=samples.get(x.id)||[]
   if(list.length<3)list.push(x.p===0&&!x.g&&!x.helped?1:0)
   samples.set(x.id,list)
  }
 }
 function summary(items){
  let answered=0,accuracy=0,retained=0,flagged=0
  for(const q of items){
   const data=st(q),list=samples.get(q.i)
   if(data.need>0)flagged++
   if(data.mastered&&!(data.need>0))retained++
   if(list){
    answered++
    accuracy+=list.reduce((sum,a)=>sum+a,0)/list.length
   }else if(data.last||data.done||data.need>0||data.mastered){
    answered++
    if((data.done||data.mastered)&&!(data.need>0))accuracy++
   }
  }
  const size=items.length
  return {size,answered,accuracy:pct(accuracy,answered),retained,flagged,score:pct(.6*accuracy+.4*retained,size)}
 }
 const topics=Object.keys(MODS).map(m=>({m,...summary(Q.filter(q=>q.m===m))}))
 const weakTopics=topics.filter(t=>t.answered&&t.score<100)
  .sort((a,b)=>b.flagged-a.flagged||a.accuracy-b.accuracy||a.score-b.score).slice(0,3)
 return {...summary(Q),weakTopics}
}
function readinessPanel(){
 const r=studioReadiness()
 const topics=r.weakTopics.map(t=>{
  const title=MODS[t.m]
  const text=t.flagged?t.flagged+' to revisit':t.retained<t.answered?'Check retention':'Extend coverage'
  return '<div class="studio-topic"><div><b>'+title+'</b><small>'+t.accuracy+'% accuracy · '+t.retained+'/'+t.size+' retained</small></div>'+(S.run?'<small>'+text+'</small>':btn('set:'+t.m,text+' →'))+'</div>'
 }).join('')
 return '<section class="card studio-readiness"><div class="row"><h2>Exam readiness</h2><strong class="tag">'+(r.answered?r.score+'%':'No attempts')+'</strong></div>'+meter(r.score,100)+
 '<div class="studio-metrics"><div><b>'+(r.answered?r.accuracy+'%':'—')+'</b>Accuracy</div><div><b>'+r.answered+'/'+r.size+'</b>Attempted</div><div><b>'+r.retained+'/'+r.size+'</b>Retained</div></div>'+
 (topics?'<h3>Topics to revisit</h3>'+topics:r.answered?'<p>'+(r.retained===r.size?'Every item has passed its delayed check.':'Try a new topic to build coverage.')+'</p>':'<p>Answer a question to start tracking your strengths and gaps.</p>')+
 '<details><summary>How readiness works</summary><p>This study estimate gives 60% weight to accuracy across the bank and 40% to delayed recall. Unseen questions earn no credit. Accuracy averages each attempted question’s last three available checks. Flagged answers, assisted answers and submitted blanks score zero. Older items use their saved status.</p><p>Retention requires a later successful check. Review topics prioritize flagged items, then lower accuracy and readiness. This score cannot predict an exam grade.</p></details></section>'
}

function wHome(){
 if(current<0)current=tracks.findIndex((_,i)=>!passedUnit(i));if(current<0)current=tracks.length-1
 let [title,color,shadow,parts]=tracks[current],list=steps.filter(t=>t.u===current),next=list.find(t=>!cleared(t)),miss=pool('weak').length,d=count('all'),lessons=steps.filter(cleared).length,gates=Object.keys(S.gates||{}).length
 let angles=[65,50,31,37,57],h=list.length*100,curve=angles.slice(0,list.length).map((x,i)=>i?'C'+angles[i-1]+' '+(100*i)+' '+x+' '+(100*i-20)+' '+x+' '+(100*i+40):'M65 40').join(' ')
 return `<section class="map" style="--u:${color};--d:${shadow}">
 <div class="units">${tracks.map(([name],i)=>`<button aria-label="Module ${i+1} · ${name}" aria-pressed="${i===current}" data-act="unit:${i}" class="${i===current?'selected':''}">${passedUnit(i)?icon('check'):i+1}</button>`).join('')}</div>
 <button class="heading" data-act="index"><span><small>MODULE ${current+1} OF ${tracks.length} &nbsp; · &nbsp; ${list.filter(cleared).length}/${parts.length} CHAPTERS</small>${title}</span>${icon('list')}</button>
 ${S.run?guard():''}
 <div class="road"><svg class="track" viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${curve}" vector-effect="non-scaling-stroke" stroke="#dfebf3" stroke-width="10" fill="none"/></svg>${gameBuddy()}
 ${list.map((t,i)=>`<button data-act="lesson:${t.key}" class="node ${cleared(t)?'won':next===t?'now':''}" style="left:${angles[i]}%" aria-label="${t.name}, ${count(t.key)} of ${t.ids.length} cleared"><b>${icon(cleared(t)?'check':next===t?'star':['wifi','bolt','notes','gem','flag'][i])}</b><span>${t.name}</span></button>`).join('')}
 </div><div class="foot">${S.run?'':btn('mock:gate'+current+':5',icon('exam')+bossLabel(current),'gold')}${btn(current<tracks.length-1?'unit:'+(current+1):'tab:exam',(current<tracks.length-1?'Next unit':'Tests')+' →')}</div></section>
 <aside>${focusPanel()}<section class="card"><div class="row"><h2>Progress</h2><strong class="tag">${pct(d,Q.length)}%</strong></div>${meter(d,Q.length)}<p class="mut" id="paceMini">${paceText(true)}</p><div class="stat">${icon('bolt')} Questions <b>${d} / ${Q.length}</b></div><div class="stat">${icon('notes')} Lessons <b>${lessons} / ${steps.length}</b></div><div class="stat">${icon('exam')} Module bosses <b>${gates} / ${tracks.length}</b></div>${miss&&!S.run?go('weak',Q.length,'Review flagged · '+miss):''}<p>${btn('shop','XP shop & achievements')+' '+btn('rewards','Level '+rank()+' · Colors')}</p>${meter(xp()%100,100)}<small>${100-xp()%100} XP to your next level</small></section>

 <section class="card"><div class="tag">STUDY PLAN</div><h2>${Math.ceil(remainingMinutes())} min of core work left</h2><p>${steps.length} readings · 90 seconds each<br>${nChoice} choices · 40 seconds each<br>${nCalc} calculations · 100 seconds each<br>${tracks.length} unit bosses · 6 minutes each<br>Final boss · ${examMinutes} minutes</p><p>Allow ${Math.ceil(planned)} minutes for the first pass, plus breaks and retries.</p>${btn('tab:exam','Exam practice','pri')}${server&&location.hostname==='127.0.0.1'?primary('phone','Connect phone'):''}</section></aside>`
}
function examPage(){return S.run?guard():`<section class="card"><h2>Exam practice</h2><p>The final boss covers every unit and weights weaker areas more heavily. Clocks continue when you leave. Blanks count as misses.</p><div class="mocklist">${primary('mock:final:'+examSize,'Final boss · '+examSize+' questions · '+examMinutes+' min')}${btn('mock:lightning:5','Lightning · 5 in 90 seconds')}${btn('mock:sprint:'+sprintSize,'Sprint · '+sprintSize+' questions · '+sprintSize+' min')}${btn('mock:mixed:'+examSize,'Mixed mock · '+examSize+' questions · '+examMinutes+' min')}</div><h3>Module bosses</h3><p>Score at least 4/5 without flags and clear the lessons to complete a unit.</p><div class="mocklist">${tracks.map((t,i)=>btn('mock:gate'+i+':5',(S.gates?.['gate'+i]?'✓ ':'')+t[0]+' · 6 min')).join('')}</div></section>`}
function notes(){return Object.keys(COURSE.images||{}).filter(k=>k.startsWith("sheet-")).map(k=>'<details><summary>Reference '+k.slice(6)+'</summary>'+diagram(k)+'</details>').join('')+'<h2>Study notes</h2>'+wOrder.map(m=>'<details id="lesson'+m+'"><summary>'+m+'. '+MODS[m]+'</summary>'+NOTES[m]+(S.run?'':begin(m))+'</details>').join('')}
function home(){return wHome()}
function wDialog(title,body){
 let dlg=$('viewer');dlg.innerHTML=`<div class="row wtop"><strong>${title}</strong>${btn('close','Close ✕')}</div>`+body;if(!dlg.open)dlg.showModal();dlg.scrollTop=0
}
function wQuestion(q,x,reveal){
 let value=String(x.value??'').replace(/[^0-9+.-]/g,'')
 return `<div class="tag">${q.label?'COURSE Q'+q.label:'CALCULATION'} · ${MODS[q.m]}</div><div class="q">${esc(q.q)}</div>${diagram(q.img)}${reveal?'':`<div class="row"><input id="decimal" type="text" spellcheck="false" autocomplete="off" aria-label="Numeric answer without units" placeholder="Number only" maxlength="16" value="${value}">${S.run.timed?'':primary('number','Check →')}</div><small class="mut" id="numhint">${S.run.timed?'Valid entries are recorded automatically. ':''}No units · follow the question’s precision</small>`}`
}
function wInput(el){
 let r=S.run,x=r.items[r.i],val=el.value.trim().replace(/[−–]/g,'-').replace(',','.')
 let valid=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(val)
 $('numhint').textContent=valid?r.timed?'Answer recorded':'Press Check or Enter':'Enter a number without units, like −32.1'
 if(r.timed&&r.end<=Date.now()){tick();return}
 if(r.timed||valid){x.value=valid?val:'';let result=valid?Number(val)===Number(forItem(x).o[0])?0:1:null
 if(r.timed){x.p=result;save();
 let bar=document.querySelector('.play>.meter i');if(bar)bar.style.width=pct(r.items.filter(y=>y.p!==null).length,r.items.length)+'%';let b=document.querySelector('.playbar b');if(b)b.textContent=(r.i+1)+' / '+r.items.length+' · '+r.items.filter(y=>y.p!==null).length+' answered'}
 else act('pick:'+result)}
}
document.addEventListener('input',e=>{if(!conflict&&e.target.id==='decimal'&&S.run){if(S.run.timed)wInput(e.target);else{S.run.items[S.run.i].value=e.target.value.trim().replace(/[−–]/g,'-').replace(',','.');save()}}})

let saveSeq=0,committed=0;
const layout=COURSE.units.map(u=>[u.id,u.lessons.map(l=>[l.id,l.questions.map(q=>q.id)])])
function stable(data){
 const old=data.layout
 if(!old||JSON.stringify(old)===JSON.stringify(layout))return data
 const w=data.wifi,prev=old.flatMap(u=>u[1].flatMap(l=>l[1]))
 const idx=new Map(Q.map(q=>[q.id,q.i]))
 function remap(entries){return Object.fromEntries(Object.entries(entries||{}).filter(([k])=>idx.has(prev[k])).map(([k,v])=>[idx.get(prev[k]),v]))}
 w.stats=remap(w.stats)
 if(w.game)w.game.paid=remap(w.game.paid)
 const gates={},read={},readBy={}
 old.forEach(([id,lessons],i)=>{
  const n=layout.findIndex(u=>u[0]===id)
  if(n<0)return
  const signed=a=>a.flatMap(l=>l[1]).sort().join(',')
  if(w.gates?.['gate'+i]&&signed(lessons)===signed(layout[n][1]))gates['gate'+n]=true
  lessons.forEach(([lid],j)=>{
   const p=layout[n][1].findIndex(l=>l[0]===lid)
   if(p>=0&&w.readBy?.['unit'+i+'q'+j])readBy['unit'+n+'q'+p]=w.readBy['unit'+i+'q'+j]
   if(p>=0&&w.readDone?.['unit'+i+'q'+j])read['unit'+n+'q'+p]=true
  })
 })
 Object.assign(w,{gates,readDone:read,readBy,run:null,runs:[],finalDone:false,mockDone:false})
 return data
}
// A different tab can advance this course while the current tab still has an older round.
let lastSave=localStorage.getItem(key)
function stale(){
 if(!conflict&&localStorage.getItem(key)===lastSave)return false
 if(!conflict){
  conflict=true
  const box=document.createElement('dialog')
  box.innerHTML='<h2>Progress changed in another tab</h2><p>Reload to use the latest save. You can export this tab’s copy first.</p>'+btn('export','Export')+btn('reload','Reload','pri')
  box.oncancel=e=>e.preventDefault()
  document.body.append(box);box.showModal()
 }
 return true
}
window.addEventListener('storage',e=>{if(e.key===key)stale()})
function save(){
 if(stale())return
 sample();unsavedMs=0
 master.layout=layout
 master.version=COURSE.version
 OCProgress.snapshot(master,{sound,quiet})
 try{const raw=JSON.stringify(master);localStorage.setItem(key,raw);lastSave=raw;parent.dispatchEvent(new parent.Event('oc-save'));note('Saved on this device')}
 catch{storeOK=false;note('Storage full. Export progress before leaving.')}
}
function boot(){
 const data=JSON.parse(localStorage.getItem(key)||'null')
 if(data?.settings)({sound,quiet}=data.settings)
 loadDesk(data?stable(data):{...blankDB(),wifi:blankDB()})
 save();render();clockID=setInterval(tick,500)
}
function guard(){return `<div class="card"><h2>${sets[S.run.k]} · ${S.run.i+1}/${S.run.items.length}</h2><p>${S.run.timed?'Your exam clock is running.':'Finish the current round or end it to choose another set.'}</p>${primary('resume','Continue →')} ${btn('end',S.run.timed?'Submit early':'End round')}</div>`}
function drawIcon(k){return icon(k==='all'?'gem':k==='concept'?'list':'bolt')}

function drill(){
 if(S.run)return guard()
 return btn('tab:exam','Tests and mock exams','pri')+drillTools()+'<h2>Drill</h2>'+btn('start:quick:'+Math.min(10,Q.length),'Quick review · Misses and unseen first','pri')+['all','concept','numbers','weak'].filter(k=>pool(k).length).map(k=>`<button class="pickset" data-act="start:${k}:${pool(k).length}"><b>${drawIcon(k)}</b><span>${sets[k]}<small>${count(k)} of ${pool(k).length} cleared</small></span>→</button>`).join('')
}
function start(k,n,timed){
 if(S.run)return;
 let a=pool(k),ids;
 if(k==='final')ids=finalItems(examSize)
 else if(k==='lightning')ids=shuf(Q).sort((a,b)=>difficulty(a)-difficulty(b)).slice(0,5)
 else if(k==='revenge')ids=revengeList()
 else if(k==='retention')ids=shuf(recallList()).slice(0,n)
 else
 if(timed&&(k==='mixed'||k==='sprint'||k.startsWith('gate'))){
 let recent=new Set(S.runs.filter(r=>r.timed).slice(0,2).flatMap(r=>r.items.map(x=>x.id)))
 let fresh=a=>shuf(a).sort((a,b)=>Number(recent.has(a.i))-Number(recent.has(b.i)))
 if(k.startsWith('gate'))ids=bossItems(+k.slice(4))
 else{ids=wOrder.map(m=>fresh(pool(m))[0]);let rest=fresh(Q.filter(q=>!ids.includes(q)));ids=shuf(ids.concat(rest.slice(0,n-ids.length)))}
 }else if(lookup.has(k)){ids=a.some(q=>!done(q))?a.filter(q=>!done(q)):a}
 else if(k==='quick'){ids=shuf(a).sort((x,y)=>{let priority=q=>weak(q)?0:!st(q).last?1:2;return priority(x)-priority(y)}).slice(0,n)}

 else ids=(k==='practice'?a:shuf(a).sort((x,y)=>Number(!!st(x).last)-Number(!!st(y).last))).slice(0,n)
 if(!ids.length)return;
 S.run={version:2,k,timed,end:Date.now()+({mixed:examMinutes*60000,sprint:sprintSize*60000,final:examMinutes*60000,lightning:90000}[k]||(k.startsWith('gate')?360000:ids.length*75000)),i:0,streak:0,items:ids.map(q=>newItem(q,k))};
 if(!timed&&lookup.has(k)){
 const due=revengeList().find(q=>st(q).due!=null&&st(q).due<=S.turn&&!ids.includes(q))
 if(due)S.run.items.unshift({...newItem(due,k),revenge:true})
 }
 report=null;tab='play';save()
}
function record(x){
 let q=Q[x.id],a={...st(q)},ok=x.p===0;
 trackAttempt(x,q,a);if(!ok||x.g||x.helped){a.need=1;if(!ok)a.miss=(a.miss||0)+1;a.guess=x.g}
 else a.need=0;
 if(S.run?.version===2)a.reviewed=true;let oldRank=rank();let had=a.earned||a.last&&a.done;a.done=!a.need;a.earned=!!(had||a.done);x.points=a.done&&!had?20:0;a.last=Date.now();S.stats[x.id]=a;x.levelUp=rank()>oldRank?rank():0;gameRecord(x,S.run)
 logProgress('answer',q.id,{result:x.p,xp:x.points,flagged:!!x.g,assisted:!!x.helped})
}
let pendingAction=null;
function askInside(title,message,label,accept){
 const dlg=$('viewer');
 pendingAction=accept;
 dlg.innerHTML='<h2 id="promptTitle">'+title+'</h2><p>'+message+'</p><div class="row">'+btn('close','Cancel')+primary('accept',label)+'</div>';
 dlg.setAttribute('aria-labelledby','promptTitle');
 dlg.onclose=()=>{pendingAction=null;dlg.removeAttribute('aria-labelledby');dlg.onclose=null};
 dlg.showModal()
}
function finish(){
 let r=S.run;if(!r)return;
 if(r.k==='final'&&r.items.every(x=>x.p!==null))S.finalDone=true;
 if(r.k==='mixed'&&r.items.every(x=>x.p!==null))S.mockDone=true;
 if(r.timed){r.items.forEach(record);if(r.k.startsWith('gate')){S.gates??={};r.passed=r.items.filter(x=>x.p===0&&!x.helped&&!x.g).length>=Math.ceil(r.items.length*.8);if(r.passed)S.gates[r.k]=true}}else {
 const size=r.items.length;
 r.items=r.items.filter(x=>x.p!==null);
 r.partial=r.items.length<size;
 r.i=Math.max(0,r.items.length-1)
 }
 if(r.timed&&r.items.some(x=>x.p===0))fx(r.items.some(x=>x.levelUp)?'level':r.items.filter(x=>x.p===0).length*4>=3*r.items.length?'win':'tap')
 if(r.items.length){gameFinish(r);logProgress('finish',COURSE.id,{xp:r.extra||0})}S.run=null;report=r;tab='result';
 if(r.items.length){r.level=rank();r.date=Date.now();S.runs.unshift(r);S.runs.length=Math.min(30,S.runs.length)}else tab='home';
 save()
}
function tick(){
 let r=S.run;if(!r?.timed)return;
 if(r.end<=Date.now()){if($('viewer').open)$('viewer').close();finish();render();scrollTo(0,0);return}
 if($('clock'))$('clock').textContent=time(r)
}
function time(r){let n=Math.max(0,Math.ceil((r.end-Date.now())/1000));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}

function forItem(x){
 const round=tab==='result'?report:S.run
 if(x.seed!=null)return variant(Q[x.id],x.seed)

 return Q[x.id]
}
function question(x,reveal){
 let q=forItem(x);if(q.numeric)return wQuestion(q,x,reveal)
 return `<div class="tag">${S.run?.timed&&!reveal?'CHOOSE ONE':MODS[q.m]}</div><div class="q">${esc(q.q)}</div>${diagram(q.img)}<div class="opts">${x.o.map((o,i)=>`<button data-act="pick:${o}" ${reveal?'disabled':''} class="${reveal?o===0?'ok':x.p===o?'no':'':x.p===o?'sel':''}"><b>${'ABCD'[i]}</b><span>${esc(q.o[o])}${reveal?o===0?' ✓':o===x.p?' ✗':'':''}</span></button>`).join('')}</div>`
}
function unlock(x){
 const reward=styles.find(([l])=>l===x.levelUp)
 return x.levelUp?'<div class="rewardnote">Level '+Number(x.levelUp)+' reached! '+(reward?btn('rewards',reward[1]+' unlocked · Equip ↗'):'')+'</div>':''
}
function feedback(x){
 let q=forItem(x),ok=x.p===0;
 return `<div class="why ${ok?'':'wrong'}" role="status"><b class="${ok?'oktext':'bad'}">${ok?'Correct':x.p===null?'Unanswered':'Incorrect'}${x.helped?' · Assisted':x.g?' · Flagged':''}</b>${x.points===20?'<span class="xp">+20 XP</span>':''}
 ${unlock(x)}${gameFeedback(x)}${x.p>0?`<p><b>Your choice</b> · ${esc(q.numeric?String(x.value??'No entry'):q.o[x.p])}</p>${q.why?'<p>'+esc(q.why[x.p])+'</p>':''}`:''}
 <p><b>Answer</b> · ${esc(q.o[0])}</p><p>${esc(q.w)}</p></div>
 <details><summary>Review ${MODS[q.m]}</summary>${miniLessons[q.lesson].body}<p>${esc(miniLessons[q.lesson].refs)}</p></details>`
}
function coach(){
 const q=forItem(S.run.items[S.run.i])
 wDialog('First step','<div class="coach"><p>'+esc(q.clue||'Recall the key rule from '+miniLessons[q.lesson].title+'. Identify what the question asks before answering.')+'</p><p>Submit your answer to see the worked solution.</p></div>')
}
function play(){
 let r=S.run,x=r.items[r.i],n=r.items.length,ans=r.items.filter(y=>y.p!==null).length,show=!r.timed&&x.p!==null,last=r.i===n-1;
 return `<div class="row playbar"><b>${r.i+1} / ${n} · ${r.timed?ans+' answered':sets[r.k]}</b><strong class="tag ${r.timed?'':'combo'}" id="clock">${r.timed?time(r):r.streak+' in a row'}</strong></div>${meter(ans,n)}
 ${focusPanel(true)}<section class="card"><div class="helpbar">${show||r.timed?'':btn('coach:1',x.helped?'Stuck? · Assisted':'Stuck?','stuck')}</div>${x.revenge?'<div class="tag">REVENGE · Try this one again</div>':''}${question(x,show)}
 ${show?feedback(x):''}<div class="row gap">
 ${r.timed?btn('guess',x.g?'⚑ Unflag':'Flag for review',x.g?'flag':''):show?(x.g?'Flagged for review':x.retained?'Retained ✓':x.p===0?'Cleared ✓':'Queued for review'):(Q[x.id].numeric?'':'<span class="mut">Choose one answer · Keys 1–4</span>')}
 ${show?primary('next',last?'See results →':'Next →'):r.timed?primary(last?'submit':'next',last?'Submit':'Next →'):''}</div></section>
 ${r.timed?`<div class="row gap">${r.i?btn('prev','Previous'):''}${btn('submit','Submit exam')}</div><div class="numbers">${r.items.map((y,i)=>btn('jump:'+i,(i+1)+(y.g?'⚑':''),i===r.i?'pri':y.p!==null?'filled':'')).join('')}</div>`:`<div class="row gap">${btn('pause','Pause')}${btn('end','End round')}<span class="mut">Enter to advance</span></div>`}`
}
function result(){
 let step=lookup.get(report.k),up=step&&steps.find(t=>t.u===step.u&&!cleared(t));let a=report.items,n=a.length,helped=a.filter(y=>y.helped).length,ok=a.filter(x=>x.p===0).length,b=a.filter(x=>x.g||x.p!==0),other=a.filter(x=>!b.includes(x));
 return `<div class="card hero"><div class="tag">${report.timed?'MOCK EXAM':report.partial?'ROUND ENDED':'ROUND COMPLETE'} · ${sets[report.k]}</div><h2>${ok} / ${n} correct · ${pct(ok,n)}%</h2>${gameSummary(report)}<p class="tag">${a.filter(x=>x.points===20).length*20} XP earned · ${helped?helped+" assisted · ":""}Level ${Number(report.level)||rank()}</p><p>${b.length?b.length+' missed, blank or flagged. Review the deciding rule below.':'All correct with no flags. Take a short break or try the next topic.'}</p>${report.timed?a.map(unlock).join(''):''}${report.k.startsWith('gate')?'<h3>'+(report.passed?'Module boss passed ✓':'Try again for 80% unflagged')+'</h3>':''}${report.timed?primary('mock:'+report.k+':'+n,'Play again →'):step?(up?primary('lesson:'+up.key,'Continue →'):gate(step.u)):''} ${pool('weak').length?go('weak',Q.length,'Review flagged'):''} ${btn('tab:home','Back to path')}</div>
 <details><summary>Score by module</summary>${Object.keys(MODS).map(m=>{let l=a.filter(x=>Q[x.id].m===m);return l.length?`<p>${MODS[m]} · ${l.filter(x=>x.p===0).length}/${l.length}</p>`:''}).join('')}</details>
 ${b.map(x=>`<section class="card">${question(x,true)}${feedback(x)}</section>`).join('')}
 ${other.length?`<details><summary>Review correct answers (${other.length})</summary>${other.map(x=>`<section class="card">${question(x,true)}${feedback(x)}</section>`).join('')}</details>`:''}`
}
function progress(){
 return `${paceCard()}${readinessPanel()}<div class="card"><h2>${Q.filter(done).length} / ${Q.length} cleared</h2>${meter(Q.filter(done).length,Q.length)}<p>A second clean answer after five other questions or five minutes confirms retention.</p>
 <div class="tw"><table><tr><th>Module</th><th>Cleared</th><th>Revisit</th></tr>${Object.keys(MODS).map(k=>`<tr><td>${btn('set:'+k,k+' '+MODS[k])}</td><td>${count(k)}/${pool(k).length}</td><td>${pool(k).filter(weak).length}</td></tr>`).join('')}</table></div></div>
 <div class="card"><h2>Recent rounds</h2><p class="mut">Open a round to review the explanations. Up to 30 saved.</p>${S.runs.map((r,i)=>`<p>${btn('history:'+i,(r.timed?'Mock · ':'')+sets[r.k]+' · '+r.items.filter(x=>x.p===0).length+'/'+r.items.length+' · '+new Date(r.date).toLocaleDateString())}</p>`).join('')||'No rounds yet.'}</div>
 <div class="row gap">${''}${btn('export','Export')}${btn('import','Import')}${btn('reset','Reset progress')}</div>`
}
function render(){
 gameApply()
 $('hud').innerHTML=hud();$('hud').hidden=false;$('main').className=tab; if(typeof document.body!=='undefined')document.body.classList.toggle('quiet',quiet);
 $('hud').hidden=tab==='hub';let routing=true,playing=tab==='play';
 $('title').textContent=COURSE.title.split(' · ').at(-1);
 $('nav').innerHTML=[['home','Path','#009deb'],['drill','Drill','#8c5aed'],['exam','Tests','#eba314'],['notes','Notes','#16ad91'],['progress','Stats','#ef6683']].map(([t,l,c])=>`<button data-act="tab:${t}" style="--ink:${c}" class="${tab===t?'pri':''}">${icon(t)}${l}</button>`).join('');
 $('nav').hidden=tab==='hub'||playing;
 const prevMeter=playing&&document.querySelector('.play>.meter i')?.style?.width;
 $('main').innerHTML=({home,drill,exam:examPage,play,result,progress,notes})[tab]();
 if(prevMeter&&playing&&!quiet&&typeof requestAnimationFrame==='function'){const bar=document.querySelector('.play>.meter i');if(bar&&bar.style.width!==prevMeter){const target=bar.style.width;bar.style.width=prevMeter;requestAnimationFrame(()=>requestAnimationFrame(()=>bar.style.width=target))}}
 if(S.run&&!playing&&routing&& !['home','exam','drill','hub'].includes(tab))$('main').insertAdjacentHTML('afterbegin',guard());
}
function act(action){
 if(conflict&&!['export','reload'].includes(action))return;
 let [a,k,v]=action.split(':'),r=S.run,x=r?.items[r.i],pos=scrollY,stay=false;
 if(r?.timed&&r.end<=Date.now()){tick();return}
 if(gameAct(a,k,v)||focusAct(a,k,v))return
 switch(a){
 case 'shop':gameShop();return;case 'rewards':wDialog('Level rewards',rewards());return
 case 'wear':if(styles[k]&&styles[k][0]<=rank()){S.skin=+k;fx('hit');save();if(tab==='home')render();act('rewards')}return
 case 'coach':if(!r.timed&&x.p===null)coach(Math.min(2,+k));return;case 'unit':current=+k;if($('viewer').open)$('viewer').close();tab='home';break;
 case 'index':wDialog('Choose a unit','<div class="mocklist">'+tracks.map((t,i)=>btn('unit:'+i,(i+1)+' · '+t[0])).join('')+'</div>');return;
 case 'lesson':if(r){act('resume');return}openLesson(k);return
 case 'learn':tab='notes';render();$('lesson'+k).open=true;$('lesson'+k).scrollIntoView({block:'start'});return;
 case 'number':wInput($('decimal'));return;
 case 'close':leaveReading();$('viewer').close();return;case 'quiet':quiet=!quiet;try{localStorage.setItem(key+':quiet',quiet?'yes':'no')}catch{}stay=true;break;
 case 'sound':if(quiet){quiet=false;sound=true}else sound=!sound;try{localStorage.setItem(key+':sound',sound?'on':'off');localStorage.setItem(key+':quiet','no')}catch{}fx('tap');stay=true;break;
 case 'tab':if(['home','progress','exam','drill'].includes(k))stopPace();tab=k;break;
 case 'pause':stopPace();if($('decimal')){x.value=$('decimal').value.trim().replace(/[−–]/g,'-').replace(',','.');save()}tab='home';break;
 case 'resume':tab='play';break;
 case 'set':if(!r)start(k,pool(k).length,false);else tab='play';break;
 case 'mock':case 'start':
 if(readingKey){sample();if(readingKey===k){S.readDone??={};S.readDone[k]=true;const step=lookup.get(k);logProgress('lesson',COURSE.units[step.u].lessons[step.i].id)}readingKey=null;activeUntil=Date.now()+120000}
 if($('viewer').open)$('viewer').close();if(r){tab='play';break}fx('tap');start(k,+v,a==='mock');break;
 case 'pick':
 if(tab!=='play'||!x||(!r.timed&&x.p!==null))return
 x.p=+k
 if(r.timed){save();stay=true;break}
 x.g=false
 record(x);fx(x.levelUp?'level':x.p===0?'hit':'miss')
 r.streak=cleanAnswer(x)?r.streak+1:0;S.best=Math.max(S.best,r.streak)
 insertReview(r);save();stay=true;break
 case 'guess':if(!r.timed)return;x.g=!x.g;stay=true;save();break;
 case 'prev':r.i--;save();break;
 case 'jump':r.i=+k;save();break;
 case 'next':if(!r.timed&&x.p===null)return;if(r.i+1===r.items.length){if(r.items.filter(y=>y.p===0).length*4>=3*r.items.length)fx('win');finish();if(r.items.some(y=>y.p===0))victory()}else{fx('tap');r.i++}save();break;
 case 'accept':{
 const accept=pendingAction;pendingAction=null;$('viewer').close();if(accept)accept();return}
 case 'submit':case 'end':
 if(!r)return;
 if(r.timed){
 const blanks=r.items.filter(y=>y.p===null).length;
 askInside('Submit exam?',blanks?blanks+' unanswered. Each blank counts as a miss.':'All questions answered. Submit to see your results.','Submit exam',()=>{if(S.run===r){finish();render();scrollTo(0,0)}});
 return
 }
 finish();break;
 case 'history':report=S.runs[+k];tab='result';break;

 case 'reset':askInside('Reset progress?','This clears all progress for this course.','Reset progress',()=>{activeUntil=lastSample=unsavedMs=0;master.wifi=blankDB();master.journal=OCProgress.journal();logProgress('reset',COURSE.id);loadDesk(master);save();render();scrollTo(0,0)});return;
 case 'export':{sample();master.layout=layout;master.version=COURSE.version;let b=document.createElement('a');b.href=URL.createObjectURL(new Blob([JSON.stringify(OCProgress.pack(master,scope,{quiet,sound}))],{type:'application/json'}));b.download=COURSE.id+'-progress.json';b.click();setTimeout(()=>URL.revokeObjectURL(b.href),5000);return}
 case 'import':$('backup').click();return;
 case 'reload':location.reload();return;

 }
 if(a==='sound'||a==='quiet'){save();if(document.body)document.body.classList.toggle('quiet',quiet);$('hud').innerHTML=hud();return}
 render();if(stay){scrollTo(0,pos);if(a==='pick'&&!r.timed){let el=document.querySelector('.why');if(el?.getBoundingClientRect&&el.getBoundingClientRect().bottom>innerHeight-80)el.scrollIntoView({block:'nearest'})}}else scrollTo(0,0)
}
document.addEventListener('click',e=>{let b=e.target.closest('button[data-act]');if(b&&!b.disabled)act(b.dataset.act)});
document.addEventListener('keydown',e=>{
 if($('viewer').open||tab!=='play'||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
 let r=S.run,x=r.items[r.i];
 if(Q[x.id].numeric&&(x.p===null||r.timed)){if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!r.timed)act('number');else if(x.p!==null)act(r.i+1<r.items.length?'next':'submit')}return}
 if(e.key.toLowerCase()==='g'&&(x.p!==null||r.timed))act('guess');else if(/^[1-4]$/.test(e.key))act('pick:'+x.o[+e.key-1]);
 else if(e.key==='Enter'&&e.target.tagName!=='BUTTON'&&x.p!==null&&(!r.timed||r.i+1<r.items.length))act('next')
});
document.addEventListener('change',async e=>{
 if(e.target.id==='filter'){filter=e.target.value;render()}
 if(e.target.id==='backup'&&e.target.files.length){
 try{
 const file=e.target.files[0]
 if(file.size>20000000)throw Error()
 const incoming=JSON.parse(await file.text())
 if(Object.hasOwn(incoming,'format')){
  const data=OCProgress.unpack(incoming,scope,COURSE.id)
  const changed=JSON.stringify(data.layout)!==JSON.stringify(layout)
  const warning=changed?'Course structure changed. Keep matching answers and reset rounds.':'Restore progress, saved rounds, timer deadlines and preferences?'
  askInside('Replace local progress?',warning,'Restore',()=>{
   try{
    const restored=stable(data)
    restored.layout=layout;restored.version=COURSE.version
    if(stale())return
    const raw=JSON.stringify(restored);localStorage.setItem(key,raw);lastSave=raw
    activeUntil=lastSample=unsavedMs=0;readingKey=null
    ;({quiet,sound}=restored.settings)
    loadDesk(restored);save();render();scrollTo(0,0)
   }catch{alert('Could not restore this backup. Check available storage.')}
  })
  e.target.value=''
  return
 }
 if(incoming.courseId!==COURSE.id)throw Error()
 const source=incoming.wifi,clean=blankDB()
 const ids=incoming.layout.flatMap(u=>u[1].flatMap(l=>l[1]))
 if(!Array.isArray(ids)||!source.stats)throw Error()
 for(const q of Q){
  const a=source.stats[ids.indexOf(q.id)]
  if(!a)continue
  const v=clean.stats[q.i]={}
  for(const k of ['done','earned','mastered','guess','reviewed'])if(typeof a[k]==='boolean')v[k]=a[k]
  for(const k of ['last','need','miss','due','attempts'])if(Number.isSafeInteger(a[k])&&a[k]>=0)v[k]=a[k]
 }
 if(Number.isSafeInteger(source.best)&&source.best>=0)clean.best=source.best
 const game=source.game
 if(game){
  const g=clean.game={owned:{},equip:{},badges:{},paid:{},bonus:0}
  for(const [id,,kind] of gameCatalog){
   if(game.owned?.[id]===true)g.owned[id]=true
   if(game.equip?.[kind]===id)g.equip[kind]=id
  }
  if(Number.isSafeInteger(game.bonus)&&game.bonus>=0&&game.bonus<100000)g.bonus=game.bonus
  for(const q of Q)if(game.paid?.[ids.indexOf(q.id)]===true)g.paid[q.i]=true
 }
 layout.forEach(([id,lessons],i)=>{
  const old=incoming.layout.findIndex(x=>x[0]===id)
  if(old>=0&&source.gates?.['gate'+old]===true)(clean.gates??={})['gate'+i]=true
 })
 askInside('Import progress?','Replace question progress and shop items? Session history and active rounds will clear.','Import',()=>{loadDesk({...blankDB(),wifi:clean});save();render();scrollTo(0,0)})
 }catch{alert('Choose a valid progress file for this course.')}e.target.value=''
 }
})
boot()
window.cardStates=()=>S.srs||{}
window.reviewCard=(expected,id,state)=>{
 if(expected!==scope||stale())return false
 S.srs??={}
 S.srs[id]=structuredClone(state)
 save()
 return storeOK
}
