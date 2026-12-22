// Build a clean, platform-independent static directory from the PWA's allowlist.
import {files} from '../web/shell.mjs'
import {copyFile,mkdir,lstat} from 'node:fs/promises'
import {join} from 'node:path'
const [target,binary]=process.argv.slice(2)
if(!target)throw Error('Usage: node deploy/package.mjs NEW_DIRECTORY [binary]')
await mkdir(target)
await mkdir(join(target,'public'))
for(const name of [...files,'OFL.txt']){
 if(!/^[\w.-]+$/.test(name)||!(await lstat(join('web',name))).isFile())throw Error('Invalid public file '+name)
 await copyFile(join('web',name),join(target,'public',name))
}
if(binary){
 await copyFile(binary,join(target,process.platform==='win32'?'opencourse.exe':'opencourse'))
 for(const name of ['README.md','backup.py'])await copyFile(join('deploy',name),join(target,name))
}
