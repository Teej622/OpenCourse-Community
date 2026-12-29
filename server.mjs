import {files} from './web/shell.mjs'
// Loopback companion serving only the browser bundle.
import http from 'node:http'
import {readFile} from 'node:fs/promises'
const port=Number(process.env.PORT||3910),host='127.0.0.1:'+port
const types={json:'application/json',html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',ttf:'font/ttf',png:'image/png',webmanifest:'application/manifest+json'}
http.createServer(async(req,res)=>{
 function end(status,msg){res.statusCode=status;res.end(msg)}
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src data:; font-src 'self' data:; frame-src 'self'; frame-ancestors 'self'; worker-src 'self'; connect-src 'self' https:; base-uri 'none'; object-src 'none'; form-action 'none'; manifest-src 'self'")
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Cache-Control','no-store')
 if(req.headers.host!==host||req.method!=='GET'||(req.headers.origin&&req.headers.origin!=='http://'+host))return end(403,'Forbidden')
 try{
  const file=req.url==='/'?'index.html':req.url.slice(1)
  if(files.includes(file)){
   res.setHeader('Content-Type',types[file.split('.').pop()]+'; charset=utf-8')
   return end(200,await readFile(new URL('web/'+file,import.meta.url)))
  }
  end(404,'Unavailable')
 }catch{end(502,'Source unavailable')}
}).listen(port,'127.0.0.1',()=>console.log('OpenCourse http://'+host))
