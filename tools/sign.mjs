import {readFileSync,writeFileSync,realpathSync,existsSync,renameSync} from 'node:fs'
import {dirname,join,relative,sep,resolve,isAbsolute} from 'node:path'
import {generateKeyPairSync,createPrivateKey,createPublicKey,sign,randomUUID} from 'node:crypto'
import {manifest,validate,check,digest,summary} from '../web/format.mjs'
import {message,verifyCatalog} from '../web/signing.mjs'

const [command,file,folder]=process.argv.slice(2)
function publicPin(key){
 check(key.asymmetricKeyType==='ed25519','Expected Ed25519 private key')
 return Buffer.from(createPublicKey(key).export({format:'jwk'}).x,'base64url').toString('base64')
}
function outside(root,target){
 const path=relative(realpathSync(root),target)
 check(isAbsolute(path)||path.startsWith('..'+sep),'Store the private key outside this project and the course repository')
}
if(command==='keygen'&&file&&!folder){
 const target=join(realpathSync(dirname(resolve(file))),resolve(file).split(sep).at(-1))
 outside(import.meta.dirname,target)
 outside('.',target)
 const {privateKey}=generateKeyPairSync('ed25519')
 writeFileSync(file,privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'})
 console.log(publicPin(privateKey))
}else if(command==='sign'&&file&&folder){
 outside(import.meta.dirname,realpathSync(file))
 outside(folder,realpathSync(file))
 const key=createPrivateKey(readFileSync(file))
 const pin=publicPin(key)
 const bytes=readFileSync(join(folder,'repository.json'))
 check(bytes.length<=250000,'Catalog exceeds 250000 bytes')
 const data=manifest(JSON.parse(bytes))
 for(const entry of data.courses){
  const raw=readFileSync(join(folder,entry.id+'.json'))
  check(raw.length<=4000000&&await digest(raw)===entry.sha256,'Republish before signing '+entry.id)
  const item=JSON.parse(raw),stats=validate(item)
  check(JSON.stringify(summary(item))===JSON.stringify(summary(entry))&&stats.questions===entry.questions&&stats.minutes===entry.minutes,'Metadata mismatch for '+entry.id)
 }
 const path=join(folder,'signature.json')
 const previous=existsSync(path)?JSON.parse(readFileSync(path)).revision:0
 check(Number.isSafeInteger(previous)&&previous>=0,'Invalid previous revision')
 const revision=previous+1
 const signature=sign(null,message(revision,await digest(bytes)),key).toString('base64')
 const proof={revision,signature}
 await verifyCatalog(bytes,proof,pin)
 const temp=path+'.'+randomUUID()
 writeFileSync(temp,JSON.stringify(proof)+'\n',{flag:'wx'})
 renameSync(temp,path)
 console.log('Signed revision',revision,'with publisher key',pin)
}else throw Error('Use node sign.mjs keygen KEY_PATH or node sign.mjs sign KEY_PATH COURSE_DIRECTORY')
