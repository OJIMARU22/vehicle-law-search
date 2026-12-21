"""Fetch current official XML, generate a review-only candidate and audit report.
No database updates or changes to existing repository data are performed.
"""
import argparse
import datetime
import hashlib
import json
import re
from pathlib import Path
import time
import urllib.request
import xml.etree.ElementTree as ET
from law_sources import official_id

ROOT=Path(__file__).resolve().parents[1]
BASE='https://laws.e-gov.go.jp/api/1/lawdata/'
MAX_BYTES=80*1024*1024
def download(law_id):
    for attempt in range(3):
        try:
            req=urllib.request.Request(BASE+law_id,headers={'User-Agent':'vehicle-law-search/preview (official law data check)'})
            with urllib.request.urlopen(req,timeout=60) as r:
                if not r.geturl().startswith('https://laws.e-gov.go.jp/'): raise ValueError('unexpected redirect')
                data=r.read(MAX_BYTES+1)
                if len(data)>MAX_BYTES: raise ValueError('response too large')
                return data
        except (OSError,ValueError):
            if attempt==2: raise
            time.sleep(3*(attempt+1))

def text(el):
    """Render source text without ruby readings; keep paragraph and table boundaries."""
    if el is None: return ''
    def visit(node):
        if node.tag == 'Rt': return ''
        if node.tag == 'Fig': return '［図は原典参照］'
        value=node.text or ''
        for child in node:
            value+=visit(child)+(child.tail or '')
            if child.tag in ('Sentence','Item','Subitem1','Subitem2','Subitem3','Subitem4','Subitem5','Subitem6','Subitem7','Subitem8','Subitem9','Subitem10','TableRow','TableHeaderRow','Paragraph','Remarks'):
                value+='\n'
            elif child.tag in ('TableColumn','TableHeaderColumn'):
                value+=' ｜ '
        return value
    return visit(el).strip()

def article_ref(num):
    # The XML standard permits ranges (e.g. consecutive repealed articles).
    parts=num.split(':')
    if len(parts)>2 or any(not re.fullmatch(r'[1-9][0-9]*(?:_[1-9][0-9]*)*',p) for p in parts):
        raise ValueError('invalid Article Num: '+repr(num))
    def one(value):
        base,*sub=value.split('_')
        return '第'+base+'条'+''.join('の'+n for n in sub)
    return '〜'.join(one(p) for p in parts)


def parse(data, old):
    root=ET.fromstring(data)
    assert root.findtext('./Result/Code')=='0', 'e-Gov nonzero response'
    app=root.find('ApplData')
    assert app is not None and app.findtext('LawId')==old['lawId'], 'law ID mismatch'
    law=app.find('./LawFullText/Law')
    assert law is not None, 'missing Law'
    lawbody=law.find('LawBody')
    assert lawbody is not None, 'missing LawBody'
    lawname=text(lawbody.find('LawTitle'))
    assert lawname and lawname==old['lawName'], f"law title mismatch: {old['lawId']} wanted={old['lawName']} got={lawname!r}"
    rows=[]
    blocks=[b for b in lawbody if b.tag in ('MainProvision','SupplProvision')]
    assert any(b.tag=='MainProvision' for b in blocks), 'missing main provision'
    for i,block in enumerate(blocks):
        section='本文' if block.tag=='MainProvision' else '附則 '+str(i)+' '+text(block.find('SupplProvisionLabel'))+' '+block.attrib.get('AmendLawNum','')
        for a in block.iter('Article'):
            if a.attrib.get('Delete','').lower()=='true' or a.attrib.get('Hide','').lower()=='true':
                continue
            title=text(a.find('ArticleCaption'))
            ref=article_ref(a.attrib.get('Num',''))
            original_ref=text(a.find('ArticleTitle'))
            assert original_ref, ('missing ArticleTitle',section,ref)
            paragraphs=[]
            for p in a.findall('Paragraph'):
                # XML text includes numbering, item labels, ruby, and tables; the
                # original XML is retained in the review artifacts for exact verification.
                content=text(p)
                if content: paragraphs.append({'paragraphNumber':p.attrib.get('Num',''),'content':content})
            body='\n'.join(x['content'] for x in paragraphs)
            assert ref and body, ('empty article',section,ref)
            rows.append({'articleNumber':ref,'originalArticleTitle':original_ref,'title':title,'section':section,'content':body,'paragraphs':paragraphs})
    assert len(rows)>=7, 'suspiciously few articles'
    main=[r for r in rows if r['section']=='本文']
    assert len({r['articleNumber'] for r in main})==len(main), 'duplicate main article'
    # The count of paragraph-only supplements and attachments is reflected in the audit;
    # those are deliberately not claimed as searchable full law.
    attachments=sum(1 for b in lawbody if b.tag.startswith('Appdx'))+sum(1 for block in blocks for b in block if b.tag.startswith('SupplProvisionAppdx'))
    standalone=sum(1 for block in blocks for b in block if b.tag=='Paragraph')
    coverage={'mainArticles':len(main),'supplementArticles':len(rows)-len(main),'standaloneParagraphsNotIndexed':standalone,'attachmentsNotIndexed':attachments}

    # A large reduction requires human investigation (legacy data may include more than the current law).
    digest=hashlib.sha256(ET.tostring(law,encoding='utf-8')).hexdigest()
    return {'lawId':old['lawId'],'lawName':lawname,'lawType':old['lawType'],'articles':rows,'coverage':coverage},digest

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,default=Path('egov-review'));args=ap.parse_args()
    baseline=json.loads((ROOT/'data/laws.json').read_text(encoding='utf-8'))
    now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()
    collected=[];report=[];raw={}
    for old in baseline['laws']:
        corrected={**old,'lawId':official_id(old)}
        data=download(corrected['lawId'])
        candidate,digest=parse(data,corrected)
        candidate['sourceDate']=now
        collected.append(candidate);raw[corrected['lawId']]=data
        prior={hashlib.sha256(a['content'].encode()).hexdigest() for a in old['articles']}
        current={hashlib.sha256(a['content'].encode()).hexdigest() for a in candidate['articles']}
        report.append({'lawId':corrected['lawId'],'legacyLawId':old['lawId'],'lawName':old['lawName'],'existingArticles':len(old['articles']),'excludedLegacyArticles':old.get('excludedLegacyCount',0),
          'candidateArticles':len(candidate['articles']),'coverage':candidate['coverage'],'candidateXmlSha256':digest,
          'matchingTextHashes':len(prior&current),'newOrChangedTextHashes':len(current-prior),
          'warning':'抽出形式が異なるため、ハッシュ差分は改正件数ではありません。現行法令の取得日であり、個別の施行日ではありません。'})
    args.out.mkdir(parents=True,exist_ok=True)
    for law_id,data in raw.items(): (args.out/(law_id+'.xml')).write_bytes(data)
    obj={'version':'egov-review-1','sourceKind':'egov-v1-current-review','lastUpdated':now,'laws':collected}
    (args.out/'laws.candidate.json').write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
    (args.out/'report.json').write_text(json.dumps({'checkedDate':now,'published':False,'laws':report,'notice':'レビュー候補のみ。現行DB・公開中データは変更していません。PDF・別添・審査事務規程は別工程。'},ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__': main()
