"""Build a deterministic SQL snapshot from existing repo data; does not contact Cloudflare."""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import re
import unicodedata
from law_sources import official_id
from check_naltec import pdf_url,SOURCE

ROOT = Path(__file__).resolve().parents[1]
def norm(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', s).lower())

def sql(s):
    if s is None: return 'NULL'
    if isinstance(s, int): return str(s)
    if '\x00' in s: raise ValueError('NUL in source')
    return "'" + s.replace("'", "''") + "'"

def read(path): return json.loads(path.read_text(encoding='utf-8'))
def shorturl(url):
    return url if isinstance(url,str) and re.fullmatch(r'https://(?:www\.)?mlit\.go\.jp/[^\s<>"\']+', url) else None

def build(laws_file, out, activation_out=None, manifest_out=None, naltec_file=None):
    raw = {k: read(p) for k,p in {'laws':laws_file,'pdf':ROOT/'data/pdf_content.json',
        'meta':ROOT/'data/pdf_metadata.json','synonyms':ROOT/'data/synonyms.json'}.items()}
    if naltec_file: raw['naltec']=read(naltec_file)
    records=[]; warnings=[]
    def add(id,kind,source,ref,title,body,url,date,section,note,keywords=''):
        assert isinstance(body,str) and body.strip(), (id, 'missing text')
        records.append((id,kind,source,ref,title or '',body,url,date,section,note,keywords))
    l=raw['laws']; p=raw['pdf']; meta=raw['meta']
    assert l['laws'] and p['standards'] and p['details'] and raw['synonyms']
    for law in l['laws']:
        assert re.fullmatch(r'[A-Z0-9]{15}',law['lawId']),law['lawId']
        law_id=official_id(law)
        if law_id!=law['lawId']:
            warnings.append(f"{law['lawName']}: 旧データ {law.get('excludedLegacyCount',len(law['articles']))}件を除外（法令ID {law['lawId']} と公式ID {law_id} の不一致）。")
            continue
        articles=law['articles']
        assert articles
        counts=collections.Counter(a['articleNumber'] for a in articles)
        seen=collections.Counter()
        for a in articles:
            ref=a['articleNumber']; seen[ref]+=1
            section=a.get('section')
            duplicate=counts[ref]>1 and not section
            note='同番号の条文が複数あります。附則等の区別・適用関係は原典で確認してください。' if duplicate else None
            if l.get('sourceKind')=='egov-v1-current-review':
                note='e-Gov現行法令XMLの抽出テキストです。図表・改正履歴・適用条件は原典で確認してください。'
                if section and section.startswith('附則'):
                    note+=' 附則であり、本文とは適用関係が異なる場合があります。'
            # Source excerpt duplicates are kept, never overwritten.
            key=f"law:{law_id}:{ref}:{seen[ref]}"
            add(key,'law' if law['lawType']=='法律' else 'ordinance',law['lawName'],ref,a.get('title',''),a['content'],
                'https://laws.e-gov.go.jp/law/'+law_id,law.get('sourceDate') or l.get('lastUpdated'),section,note)
        if any(v>1 for v in counts.values()):
            warnings.append(f"{law['lawName']}: 本文と附則などで同番号の条文があります。区分・改正法令番号を確認してください。")
    metadata={item['id']:item for key in ('details','appendices') for item in meta.get(key,[])}
    truncated=0
    for group,kind,label in [('standards','standard','保安基準（PDF）'),('details','detail','細目告示'),('appendices','appendix','別添'),('other','other','その他資料')]:
        for pdf in p.get(group,[]):
            pid=pdf['id']; body=pdf['content']
            url=shorturl(metadata.get(pid,{}).get('url'))
            if not url and re.fullmatch(r'[SHB][0-9]+(?:-[0-9]+)*',pid):
                url='https://www.mlit.go.jp/jidosha/content/'+pid+'.pdf'
            cut=pdf.get('fullTextLength',len(body))>len(body)
            truncated+=cut
            note='既存PDF抽出テキストの一部です。全文・図表は原典で確認してください。' if cut else 'PDF抽出テキストです。図表・適用時期は原典で確認してください。'
            add(f'pdf:{kind}:{pid}',kind,label,pid,pdf.get('title',''),body,url,p.get('lastUpdated'),None,note,' '.join(pdf.get('keywords',[])))
    if naltec_file:
        n=raw['naltec']
        assert n['source']==SOURCE and n['mode']=='official-links-only'
        assert sum(r['section']=='第7・8章' for r in n['entries'])>=120
        for item in n['entries']:
            url=pdf_url(item['url']); assert url==item['url']
            ref=item['ref'];title=item['title'];section=item['section']
            assert len(ref)<=64 and 0<len(title)<=160
            # Metadata only: no NALTEC PDF is downloaded or reproduced.
            add('naltec:'+ref,'inspection','NALTEC 審査事務規程',ref,title,
                '審査事務規程の公式PDFへの案内です。検査方法・適用条件・数値などはリンク先で確認してください。',url,n['retrieved'],section,
                '公式資料リンク（項目名・番号検索のみ。本文・図表は未収録）。')
        warnings.append(f"NALTEC審査事務規程: 公式PDFリンク {len(n['entries'])}件（本文転載なし）。確認日 {n['retrieved']}。改正情報は公式サイトで確認。")
    warnings.append(f'PDF本文が途中までの資料: {truncated}件。国交省別添・審査事務規程の本文を網羅していません。')
    if not l.get('sourceKind'):
        warnings.append('既存の道路運送車両法は抜粋です。法令・PDFの収録データ日付は施行日ではありません。')
    else:
        warnings.append('e-Gov現行XMLの本文・条文形式の附則を抽出。条文形式でない附則・別表・添付図表・施行履歴は未収録または不完全です。原典をご確認ください。')
        for law in l['laws']:
            c=law.get('coverage',{})
            if c:
                warnings.append(f"{law['lawName']}: 本文 {c['mainArticles']}件、附則条文 {c['supplementArticles']}件。非収録の附則独立項 {c['standaloneParagraphsNotIndexed']}件、別表等 {c['attachmentsNotIndexed']}件。")
    ids=[r[0] for r in records]; assert len(ids)==len(set(ids)), 'duplicate record ID'
    # Identical content on another retrieval day uses the same snapshot ID;
    # daily review must not fill D1 with unchanged copies.
    identity=json.loads(json.dumps(raw,ensure_ascii=False))
    if l.get('sourceKind')=='egov-v1-current-review':
        identity['laws'].pop('lastUpdated',None)
        for law in identity['laws']['laws']: law.pop('sourceDate',None)
    if 'naltec' in identity: identity['naltec'].pop('retrieved',None)
    snap=hashlib.sha256(json.dumps(['schema5-official-links',identity],ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:20]
    f=out.open('w',encoding='utf-8')
    def emit(statement):
        if len(statement.encode())>99000: raise ValueError('SQL statement exceeds D1 limit')
        f.write(statement+';\n')
    # Repeating the same snapshot is safe; no deletion of current or past datasets.
    f.write((ROOT/'migrations/0001_search.sql').read_text(encoding='utf-8')+'\n')
    for id,kind,source,ref,title,body,url,date,section,note,kw in records:
        st=norm(' '.join([title,source,ref,section or '',body,kw]))
        values=[snap,id,kind,source,ref,title,url,date,section,note,norm(title+' '+ref),norm(kw)]
        cols='snapshot_id,id,kind,source_name,ref,title,source_url,source_date,section,note,search_title,search_keywords'
        emit(f"INSERT OR IGNORE INTO documents({cols}) VALUES({','.join(map(sql,values))})")
        # Keep large text fields separate to respect D1's 100KB statement limit.
        where=f'snapshot_id={sql(snap)} AND id={sql(id)}'
        for column,value in [('body',body),('search_text',st)]:
            # Split by UTF-8 bytes, not characters; append in bounded statements.
            chunks=[]; chunk=[]; size=0
            for ch in value:
                n=len(ch.encode())+(1 if ch=="'" else 0)
                if size+n>70000:
                    chunks.append(''.join(chunk)); chunk=[]; size=0
                chunk.append(ch); size+=n
            chunks.append(''.join(chunk))
            for i,part in enumerate(chunks):
                expression=(column+' || ' if i else '')+sql(part)
                emit(f'UPDATE documents SET {column}={expression} WHERE {where}')
    emit(f"INSERT OR REPLACE INTO document_fts(rowid,search_text) SELECT rowid,search_text FROM documents WHERE snapshot_id={sql(snap)}")
    vals=[snap,l.get('lastUpdated') or '',p.get('lastUpdated') or '',len(records),
          json.dumps(raw['synonyms'],ensure_ascii=False),json.dumps(warnings,ensure_ascii=False)]
    emit(f"INSERT OR REPLACE INTO snapshots VALUES({','.join(map(sql,vals))})")
    # Guard activation by the expected record and indexed record counts.
    activation=f"""INSERT INTO active_snapshot(singleton,snapshot_id)
    SELECT 1,{sql(snap)} WHERE (SELECT COUNT(*) FROM documents WHERE snapshot_id={sql(snap)} AND body<>'' AND search_text<>'')={len(records)}
    AND (SELECT COUNT(*) FROM document_fts JOIN documents d ON d.rowid=document_fts.rowid WHERE d.snapshot_id={sql(snap)})={len(records)}
    ON CONFLICT(singleton) DO UPDATE SET snapshot_id=excluded.snapshot_id"""
    if activation_out:
        activation_out.write_text(activation+';\n',encoding='utf-8')
    else:
        emit(activation)
    f.close()
    manifest={'snapshot':snap,'documents':len(records),'kinds':dict(collections.Counter(r[1] for r in records)),'warnings':warnings,'lawDate':l.get('lastUpdated')}
    if manifest_out:
        manifest_out.write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf-8')
    print(json.dumps(manifest,ensure_ascii=False))
    return snap

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--laws',type=Path,default=ROOT/'data/laws.json')
    a.add_argument('--out',type=Path,default=Path('seed.sql'))
    a.add_argument('--activation-out',type=Path,help='Write activation separately; stage import leaves active data untouched')
    a.add_argument('--manifest-out',type=Path)
    a.add_argument('--naltec',type=Path)
    args=a.parse_args(); build(args.laws,args.out,args.activation_out,args.manifest_out,args.naltec)
