"""Online SQLite backups and offline recovery into a NEW file only."""
import argparse
import os
from pathlib import Path
import sqlite3
from contextlib import closing

def copy(source, target, restore=False):
    if not source.is_file():
        raise ValueError("Missing source database")
    if any(Path(str(target)+s).exists() for s in ('-wal','-shm','-journal')):
        raise ValueError("Destination has outstanding SQLite sidecars")
    with closing(sqlite3.connect(source.resolve().as_uri()+'?mode=ro',uri=True)) as src:
        src.execute("PRAGMA trusted_schema=OFF")
        if not src.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='oc_users'").fetchone():
            raise ValueError("Expected OpenCourse database")
        os.close(os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600))
        try:
            with closing(sqlite3.connect(target)) as dest:
                dest.execute("PRAGMA trusted_schema=OFF")
                src.backup(dest)
                if restore:
                    with dest:
                        dest.execute('DELETE FROM oc_devices')
                        if dest.execute("SELECT 1 FROM sqlite_master WHERE name='oc_profile'").fetchone():
                            dest.execute('UPDATE oc_profile SET token=NULL,requested=0')
                if dest.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
                    raise ValueError('Snapshot failed integrity check')
                if dest.execute('PRAGMA foreign_key_check').fetchone():
                    raise ValueError('Broken foreign key')
                dest.execute('PRAGMA journal_mode=DELETE')
        except BaseException:
            target.unlink(missing_ok=True)
            raise

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('operation',choices=['backup','restore'])
    p.add_argument('source',type=Path)
    p.add_argument('destination',type=Path)
    args=p.parse_args()
    copy(args.source,args.destination,restore=args.operation=='restore')
    print('Verified '+str(args.destination))
