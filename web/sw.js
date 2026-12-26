import {files} from './shell.mjs'
const cache='opencourse-shell-community-4'
const shell=['/',...files.map(name=>'/'+name)]
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(shell)))
self.onactivate=e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('opencourse-shell-')&&name!==cache)await caches.delete(name)
 await self.clients.claim()
})())
self.onfetch=e=>{
 const url=new URL(e.request.url)
 if(url.origin===location.origin&&shell.includes(url.pathname)&&!url.search&&e.request.method==='GET')
  e.respondWith(caches.open(cache).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
}
