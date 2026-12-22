// Keep the original device-only keys intact when changing accounts.
const local=globalThis.localStorage
const selected=globalThis.document&&!document.documentElement.hasAttribute("data-hosted")?null:local?.getItem("oc.user")
export const userId=/^[0-9a-f-]{36}$/.test(selected)?selected:''
export const prefix=userId?'account:'+userId+':':''
export const storage=new Proxy({
 getItem:key=>local.getItem(prefix+key),
 setItem:(key,value)=>local.setItem(prefix+key,value),
 removeItem:key=>local.removeItem(prefix+key)
},{
 get:(obj,key)=>Object.hasOwn(obj,key)?obj[key]:obj.getItem(key),
 set:(obj,key,value)=>{obj.setItem(key,value);return true}
})
export function switchUser(id){
 if(id)local.setItem('oc.user',id)
 else local.removeItem('oc.user')
 location.reload()
}
if(typeof window!=='undefined'){
 window.addEventListener('storage',e=>{if(e.key==='oc.user'||e.key===null)location.reload()})
 window.addEventListener('pageshow',e=>{if(e.persisted&&local.getItem('oc.user')!==selected)location.reload()})
}
