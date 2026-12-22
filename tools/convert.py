"""Convert a trusted local Course Studio JSON export into a data-only package."""
import argparse, hashlib, html, json, re, subprocess
from pathlib import Path

def stable(prefix, text):
    return prefix + hashlib.sha256(text.encode()).hexdigest()[:16]

def convert(source, directory, version, description, level):
    c=json.loads(source.read_text())
    if not re.fullmatch('[a-z][a-z0-9-]{0,62}', c['id']):
        raise ValueError('Use a lowercase course ID starting with a letter')
    c.update(format=1, version=version, description=description or c.get('description',c['title']),
             level=level or c.get('level','Intermediate'))
    for k,v in [('icon','book'),('accent','green'),('buddy','bird')]:
        c.setdefault(k,v)
    for u in c['units']:
        u.setdefault('id',stable('u',u['name']))
        for l in u['lessons']:
            l.setdefault('id',stable('l',u['id']+' '+l['name']))
            l['body']=html.unescape(re.sub(r'</?(?:p|strong|b|i|em|ol|ul|li|br|code|sub|sup) */?>','',l['body'].replace('</p>','\n\n').replace('<li>','\n• ').replace('<br>','\n'))).strip()
            for q in l['questions']:
                q.setdefault('id',stable('q',q['q']))
    directory.mkdir(parents=True, exist_ok=True)
    out=directory/(c['id']+'.json')
    if out.exists():
        raise FileExistsError('Choose an empty staging folder. Existing packages are never overwritten.')
    out.write_text(json.dumps(c,indent=2,ensure_ascii=False)+'\n')
    subprocess.run(['node',str(Path(__file__).with_name('publish.mjs')),str(directory)],check=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path)
    p.add_argument('directory',type=Path)
    p.add_argument('--version',default='1.0.0')
    p.add_argument('--description')
    p.add_argument('--level')
    convert(**vars(p.parse_args()))
