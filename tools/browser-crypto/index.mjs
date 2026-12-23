export {sha256} from '@noble/hashes/sha2.js'
import {ed25519} from '@noble/curves/ed25519.js'
export function verify(signature,payload,key){
 return ed25519.verify(signature,payload,key,{zip215:false})
}
