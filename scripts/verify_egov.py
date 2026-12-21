"""Reject incomplete, misidentified or structurally inconsistent XML candidates.

This is an engineering validation, not a legal determination of applicability.
"""
import argparse
import hashlib
import json
from pathlib import Path
from check_egov import parse
from law_sources import OFFICIAL_IDS

# Expected main provisions / known headings serve as a conservative corruption
# guard, not a claim that the current law must retain exactly these counts.
EXPECT = {
    '道路運送車両法': ('法律', 60, 300, {'第1条':'目的','第41条':'自動車の装置'}),
    '道路運送車両の保安基準': ('省令', 45, 150, {'第1条':'', '第3条':'最低地上高','第12条':'制動装置','第30条':'騒音防止装置','第32条':'前照灯'}),
}

def validate(folder):
    d=json.loads((folder/'laws.candidate.json').read_text())
    assert d['sourceKind']=='egov-v1-current-review'
    laws=d['laws']
    assert len(laws)==len(EXPECT) and {l['lawName'] for l in laws}==set(EXPECT), 'unexpected law set'
    result=[]
    for l in laws:
        name=l['lawName']
        kind, minimum_main, minimum_total, anchors=EXPECT[name]
        assert l['lawId']==OFFICIAL_IDS[name] and l['lawType']==kind, 'law identification mismatch'
        assert l['sourceDate']==d['lastUpdated'], 'acquisition date mismatch'
        xml=(folder/(l['lawId']+'.xml')).read_bytes()
        parsed,digest=parse(xml,l)
        assert l['articles']==parsed['articles'] and l['coverage']==parsed['coverage'], 'candidate differs from stored XML'
        main={a['articleNumber']:a for a in l['articles'] if a['section']=='本文'}
        assert len(main)>=minimum_main and len(l['articles'])>=minimum_total, ('suspicious article count',name,len(main),len(l['articles']))
        for ref, title in anchors.items():
            assert ref in main and (not title or title in main[ref]['title']), ('missing anchor',name,ref,title)
        result.append({'lawId':l['lawId'],'lawName':name,'articles':len(l['articles']),
                       'coverage':l['coverage'],'xmlSha256':digest,
                       'anchors':{r:main[r]['title'] for r in anchors}})
    print(json.dumps({'validated':True,'laws':result},ensure_ascii=False))
    return result

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('folder',type=Path)
    validate(ap.parse_args().folder)
