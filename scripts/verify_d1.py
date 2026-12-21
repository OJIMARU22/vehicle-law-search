"""Build/read a remote D1 verification query for the specific staged snapshot."""
import argparse
import json
import re
import sys
from pathlib import Path

def check(manifest, payload, active=False):
    assert isinstance(payload,list) and len(payload)==1 and payload[0]['success'] is True, 'invalid Wrangler response'
    rows=payload[0]['results']; assert len(rows)==1, 'missing count summary'
    row=rows[0]
    assert row['declared']==manifest['documents']==row['documents']==row['with_text']==row['indexed'], ('record count mismatch',row)
    assert json.loads(row['kinds'])==manifest['kinds'], ('kind mismatch',row)
    assert row['incorrect_laws']==0, 'unexpected law source'
    assert row['incorrect_inspection']==0, 'unexpected inspection source'
    if active: assert row['active']==manifest['snapshot'], 'activation did not take effect'
    print(json.dumps({'verified':True,'active':row['active'],'snapshot':manifest['snapshot'],'documents':row['documents'],'kinds':manifest['kinds']},ensure_ascii=False))

def query(m):
    sid=m['snapshot']; assert re.fullmatch(r'[0-9a-f]{20}',sid)
    return f"""SELECT
    (SELECT document_count FROM snapshots WHERE id='{sid}') AS declared,
    (SELECT COUNT(*) FROM documents WHERE snapshot_id='{sid}') AS documents,
    (SELECT COUNT(*) FROM documents WHERE snapshot_id='{sid}' AND body<>'' AND search_text<>'') AS with_text,
    (SELECT COUNT(*) FROM document_fts f JOIN documents d ON f.rowid=d.rowid WHERE d.snapshot_id='{sid}') AS indexed,
    (SELECT json_group_object(kind,n) FROM (SELECT kind,COUNT(*) n FROM documents WHERE snapshot_id='{sid}' GROUP BY kind)) AS kinds,
    (SELECT COUNT(*) FROM documents WHERE snapshot_id='{sid}' AND kind IN ('law','ordinance') AND (source_url IS NULL OR NOT (
       (kind='law' AND substr(id,1,20)='law:326AC0000000185:' AND source_url='https://laws.e-gov.go.jp/law/326AC0000000185') OR
       (kind='ordinance' AND substr(id,1,20)='law:326M50000800067:' AND source_url='https://laws.e-gov.go.jp/law/326M50000800067')
    ))) AS incorrect_laws,
    (SELECT COUNT(*) FROM documents WHERE snapshot_id='{sid}' AND kind='inspection' AND (source_url IS NULL OR NOT (substr(id,1,7)='naltec:' AND substr(source_url,1,48)='https://www.naltec.go.jp/publication/regulation/' AND lower(substr(source_url,-4))='.pdf'))) AS incorrect_inspection,
    (SELECT snapshot_id FROM active_snapshot WHERE singleton=1) AS active"""

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('manifest',type=Path);ap.add_argument('--check',type=Path);ap.add_argument('--active',action='store_true')
    args=ap.parse_args();m=json.loads(args.manifest.read_text())
    if args.check: check(m,json.loads(args.check.read_text()),args.active)
    else: print(query(m))
