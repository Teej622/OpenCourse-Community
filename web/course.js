if(window.parent!==window){
 document.documentElement.classList.add('embedded')
 const brand=document.querySelector('header .brand')
 const pickerButton=document.createElement('button')
 pickerButton.className='course-switch'
 pickerButton.setAttribute('aria-label','Choose course')
 pickerButton.innerHTML=brand.innerHTML+'<span aria-hidden="true">▾</span>'
 if(COURSE.icon==='network'){
  pickerButton.querySelector('svg').innerHTML='<path fill="none" stroke="white" stroke-width="2.4" d="M12 6v7M4 18v-5h16v5"/><path fill="white" d="M8 2h8v7H8zM0 16h8v6H0zm16 0h8v6h-8z"/>'
 }
 brand.replaceWith(pickerButton)
 pickerButton.onclick=()=>parent.postMessage({picker:true},'*')
 const viewer=document.getElementById('viewer')
 const announce=()=>parent.postMessage({page:tab,modal:viewer.open},'*')
 const observer=new MutationObserver(announce)
 observer.observe(viewer,{attributes:true,attributeFilter:['open']})
 observer.observe(document.getElementById('main'),{attributes:true,attributeFilter:['class']})
 window.addEventListener('message',event=>{
  const target=event.data?.studyTab
  if(event.source!==parent||viewer.open||tab==='play'||!['home','drill','exam','notes','progress'].includes(target))return
  act('tab:'+target)
  window.scrollTo(0,0)
 })
 announce()
}
