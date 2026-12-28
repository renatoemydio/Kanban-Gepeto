"""CP7: arquivo preservado determinístico. Não acessa rede nem aplica alterações."""
import argparse
import hashlib
import json
import pathlib
import zipfile

MANIFEST = 'MANIFESTO-CP7.json'
def digest(data):
    return hashlib.sha256(data).hexdigest()

def sha(value, n):
    return isinstance(value,str) and len(value)==n and all(c in '0123456789abcdef' for c in value) and any(c!='0' for c in value)

def canonical(m):
    return (json.dumps(m,sort_keys=True,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf-8')

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def entries(m):
    require(isinstance(m,dict) and set(m)=={'schemaVersion','scopeRef','sourceRevision','files'} and m['schemaVersion']==1 and sha(m['sourceRevision'],40) and isinstance(m['scopeRef'],str) and bool(m['scopeRef']),'Manifesto inválido')
    require(isinstance(m['files'],list) and bool(m['files']),'Cópia fechada vazia')
    paths={}
    for row in m['files']:
        require(isinstance(row,dict) and set(row)=={'path','size','sha256'},'Entrada inválida')
        p=row['path']
        require(isinstance(p,str) and len(p)>0 and all(v not in ('','.','..') for v in p.split('/')) and not any(v in p for v in ('\\',':','\x00')) and not any(ord(v)<32 for v in p) and p!=MANIFEST and p not in paths and type(row['size']) is int and row['size']>=0 and sha(row['sha256'],64),'Caminho, tamanho ou digest inválido')
        paths[p]=row
    return dict(sorted(paths.items()))

def confirm(data,row):
    require(len(data)==row['size'] and digest(data)==row['sha256'],'Conteúdo não coincide com manifesto: '+row['path'])

def build(root,m,output):
    paths=entries(m)
    root=pathlib.Path(root)
    require(root.is_dir() and not root.is_symlink(),'Raiz inválida')
    output=pathlib.Path(output)
    require(not output.exists() and not output.is_symlink(),'Destino já existe: verificar em vez de sobrescrever')
    payload={}
    for p,row in paths.items():
        f=root
        for part in p.split('/'):
            f=f/part
            require(not f.is_symlink(),'Symlink não permitido')
        require(f.is_file(),'Arquivo faltante: '+p)
        b=f.read_bytes();confirm(b,row);payload[p]=b
    payload[MANIFEST]=canonical(m)
    with zipfile.ZipFile(output,'x',compression=zipfile.ZIP_STORED) as z:
        for p,b in sorted(payload.items()):
            info=zipfile.ZipInfo(p,(1980,1,1,0,0,0))
            info.create_system=3;info.external_attr=0o100644<<16
            z.writestr(info,b,compress_type=zipfile.ZIP_STORED)
    return verify(output,m,digest(output.read_bytes()))

def verify(archive,m,archive_sha):
    p=pathlib.Path(archive)
    paths=entries(m)
    require(sha(archive_sha,64) and digest(p.read_bytes())==archive_sha,'SHA-256 do ZIP divergente')
    with zipfile.ZipFile(p,'r') as z:
        names=z.namelist()
        require(len(names)==len(set(names)) and set(names)==set(paths)|{MANIFEST},'Itens extras, duplicados ou faltantes')
        require(z.read(MANIFEST)==canonical(m),'Bytes do manifesto divergentes')
        for name,row in paths.items():
            confirm(z.read(name),row)
    return {'files':len(paths),'payloadBytes':sum(x['size'] for x in paths.values()),'archiveSha256':archive_sha,'archiveBytes':p.stat().st_size,'manifestSha256':digest(canonical(m))}

def main():
    p=argparse.ArgumentParser()
    s=p.add_subparsers(dest='mode',required=True)
    b=s.add_parser('build');b.add_argument('--root',required=True);b.add_argument('--manifest',required=True);b.add_argument('--output',required=True)
    v=s.add_parser('verify');v.add_argument('--zip',required=True);v.add_argument('--manifest',required=True);v.add_argument('--archive-sha',required=True)
    a=p.parse_args();m=json.loads(pathlib.Path(a.manifest).read_text(encoding='utf8'))
    result=build(a.root,m,a.output) if a.mode=='build' else verify(a.zip,m,a.archive_sha)
    print(json.dumps(result,sort_keys=True))
if __name__=='__main__':
    main()
