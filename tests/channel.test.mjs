import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
test('release channels stay isolated',{skip:process.platform==='win32'},()=>{
 for(const [tag,preview,channel] of [['v0.0.1',false,'latest'],['0.0.1',false,'latest'],['v1.2.0',false,'latest'],['v1.3.0-beta.1',true,'beta'],['1.3.0-rc.2',true,'beta'],['v1.2.3',true],['v1.2.3-beta.1',false],['main',false],['v1.0.0\nBAD=1',false]]){
  const r=spawnSync('bash',['deploy/channel.sh'],{env:{...process.env,RELEASE_TAG:tag,PREVIEW:String(preview)},encoding:'utf8'})
  assert.equal(r.status,channel?0:1,tag)
  assert.equal(r.stdout,channel?'VERSION='+tag.replace(/^v/,'')+'\nCHANNEL='+channel+'\n':'')
 }
})
