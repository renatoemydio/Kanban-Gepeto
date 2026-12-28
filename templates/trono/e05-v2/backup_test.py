import copy
import tempfile
import unittest
import pathlib
import zipfile
from backup import build,verify,digest,MANIFEST

class CP7(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.src=self.root/'source';self.src.mkdir()
        (self.src/'a').write_bytes(b'alpha');(self.src/'b').write_bytes(b'')
        self.m={'schemaVersion':1,'scopeRef':'SYN','sourceRevision':'a'*40,'files':[{'path':'a','size':5,'sha256':digest(b'alpha')},{'path':'b','size':0,'sha256':digest(b'')}]}
    def tearDown(self):
        self.tmp.cleanup()
    def test_deterministic(self):
        a,b=self.root/'a.zip',self.root/'b.zip'
        r=build(self.src,self.m,a);self.assertEqual(r,build(self.src,self.m,b));self.assertEqual(a.read_bytes(),b.read_bytes())
        self.assertEqual(r,verify(a,self.m,r['archiveSha256']));self.assertEqual(r['files'],2)
        with self.assertRaises(ValueError):build(self.src,self.m,a)
    def test_reject_path_and_duplicate(self):
        for path in ['../a','/a','a\\b','a','MANIFESTO-CP7.json','a//b']:
            m=copy.deepcopy(self.m);m['files'][1]['path']=path
            with self.assertRaises(ValueError):build(self.src,m,self.root/'x.zip')
    def test_missing_wrong_content_symlink(self):
        (self.src/'a').write_bytes(b'other')
        with self.assertRaises(ValueError):build(self.src,self.m,self.root/'x.zip')
        (self.src/'a').unlink()
        with self.assertRaises(ValueError):build(self.src,self.m,self.root/'x.zip')
        (self.src/'a').symlink_to(self.src/'b')
        with self.assertRaises(ValueError):build(self.src,self.m,self.root/'x.zip')
    def test_readback(self):
        a=self.root/'a.zip';r=build(self.src,self.m,a)
        with self.assertRaises(ValueError):verify(a,self.m,'f'*64)
        with zipfile.ZipFile(a,'a') as z:z.writestr('extra',b'bad')
        with self.assertRaises(ValueError):verify(a,self.m,digest(a.read_bytes()))
    def test_wrong_manifest(self):
        a=self.root/'a.zip';r=build(self.src,self.m,a)
        m=copy.deepcopy(self.m);m['scopeRef']='OTHER'
        with self.assertRaises(ValueError):verify(a,m,r['archiveSha256'])
