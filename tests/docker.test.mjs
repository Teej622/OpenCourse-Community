import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {files} from '../web/shell.mjs'

test('Docker build allowlist follows the shell',()=>{
 const rules=readFileSync('.dockerignore','utf8').trim().split(/\r?\n/)
 assert.equal(rules[0],'**')
 assert.deepEqual(rules.slice(rules.indexOf('!web/index.html')), [...files,'OFL.txt'].map(f=>'!web/'+f))
})

function python(script){
 const r=spawnSync('python3',['-c',script],{encoding:'utf8'})
 assert.equal(r.status,0,r.stderr)
}
test('SQLite online snapshot, recovery and overwrite protection',{skip:process.platform==='win32'},()=>python(`
from pathlib import Path
import runpy, sqlite3, tempfile
from contextlib import closing
copy=runpy.run_path('deploy/backup.py')['copy']
with tempfile.TemporaryDirectory() as d:
    source, snapshot, restored = [Path(d)/name for name in ['live.db','snapshot.db','restore.db']]
    with closing(sqlite3.connect(source)) as con:
        con.execute('PRAGMA journal_mode=WAL')
        con.execute('CREATE TABLE oc_users(id INTEGER)')
        con.execute('INSERT INTO oc_users VALUES (7)')
        con.commit()
        con.execute('CREATE TABLE oc_devices(id INTEGER)')
        con.execute('INSERT INTO oc_devices VALUES (42)')
        con.commit()
        copy(source,snapshot)
        con.execute('DELETE FROM oc_users')
        con.commit()
    copy(snapshot,restored,restore=True)
    assert restored.stat().st_mode & 0o077 == 0
    try: copy(source,restored)
    except FileExistsError: pass
    else: raise AssertionError("Overwrote database")
    with closing(sqlite3.connect(restored)) as con:
        assert not con.execute('SELECT * FROM oc_devices').fetchall()
        assert con.execute('SELECT id FROM oc_users').fetchall() == [(7,)]
    stale=Path(d)/'stale.db'
    Path(str(stale)+'-wal').touch()
    try: copy(snapshot,stale)
    except ValueError: pass
    else: raise AssertionError("Ignored WAL sidecar")
`))
