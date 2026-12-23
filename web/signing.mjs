// The trust anchor comes from the user, never from repository metadata.
import {check,digest} from './format.mjs'

function decode(value,length,label){
 check(typeof value==='string'&&value.length===4*Math.ceil(length/3)&&/^[a-zA-Z0-9+/]+=*$/.test(value),'Invalid '+label)
 const raw=atob(value)
 check(raw.length===length&&btoa(raw)===value,'Invalid '+label)
 return Uint8Array.from(raw,c=>c.charCodeAt(0))
}

export function message(revision,hash){
 check(Number.isSafeInteger(revision)&&revision>=1,'Invalid catalog revision')
 check(typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash),'Invalid catalog digest')
 return new TextEncoder().encode('OpenCourse catalog v1\n'+revision+'\n'+hash+'\n')
}

export async function verifyCatalog(bytes,proof,pin,lastRevision=0,lastHash=''){
 check(proof&&Object.keys(proof).sort().join(',')==='revision,signature','Invalid catalog signature file')
 const revision=proof.revision,hash=await digest(bytes)
 const payload=message(revision,hash)
 const raw=decode(pin,32,'publisher key'),signature=decode(proof.signature,64,'signature')
 let ok
 if(crypto.subtle){
  const key=await crypto.subtle.importKey('raw',raw,'Ed25519',false,['verify'])
  ok=await crypto.subtle.verify('Ed25519',key,signature,payload)
 }else ok=(await import('./browser-crypto.mjs')).verify(signature,payload,raw)
 check(ok,'Publisher signature mismatch. Previous catalog retained.')
 check(revision>lastRevision||revision===lastRevision&&hash===lastHash,'Rejected stale or conflicting signed catalog')
 return {revision,hash}
}
