"""Remote verification must work under D1's short LIKE-pattern limit."""
import sqlite3
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from verify_d1 import query,check

class VerifyTest(unittest.TestCase):
    def test_valid_sources_and_invalid_url(self):
        m={'snapshot':'a'*20,'documents':3,'kinds':{'law':1,'ordinance':1,'inspection':1}}
        db=sqlite3.connect(':memory:')
        db.row_factory=sqlite3.Row
        db.executescript((Path(__file__).resolve().parents[1]/'migrations/0001_search.sql').read_text())
        for kind,id,url in [
            ('law','law:326AC0000000185:第1条:1','https://laws.e-gov.go.jp/law/326AC0000000185'),
            ('ordinance','law:326M50000800067:第3条:1','https://laws.e-gov.go.jp/law/326M50000800067'),
            ('inspection','naltec:7-3、8-3','https://www.naltec.go.jp/publication/regulation/example.pdf')]:
            cur=db.execute('INSERT INTO documents(snapshot_id,id,kind,source_name,ref,title,body,search_text,source_url) VALUES(?,?,?,?,?,?,?,?,?)',
                (m['snapshot'],id,kind,'source','ref','title','body','text',url))
            db.execute('INSERT INTO document_fts(rowid,search_text) VALUES(?,?)',(cur.lastrowid,'text'))
        db.execute("INSERT INTO snapshots VALUES(?,?,?,3,'{}','[]')",(m['snapshot'],'',''))
        db.execute('INSERT INTO active_snapshot VALUES(1,?)',(m['snapshot'],))
        sql=query(m)
        self.assertNotIn('LIKE',sql)
        def payload(): return [{'success':True,'results':[dict(db.execute(sql).fetchone())]}]
        check(m,payload(),True)
        db.execute("UPDATE documents SET source_url=NULL WHERE kind='inspection'")
        self.assertEqual(payload()[0]['results'][0]['incorrect_inspection'],1)
        with self.assertRaises(AssertionError): check(m,payload(),True)
