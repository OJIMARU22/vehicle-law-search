"""Index public NALTEC catalog metadata and links only, never PDF text."""
import argparse, datetime, hashlib, json, re, unicodedata
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

SOURCE='https://www.naltec.go.jp/publication/regulation/shinsajimukitei.html'
MAX=8*1024*1024

def clean(s):
    s=unicodedata.normalize('NFKC',s)
    s=re.sub(r'\s+',' ',s).strip()
    return re.sub(r'\s*\(\s*[\d,.]+\s*(?:KB|MB|B)\s*\)$','',s,flags=re.I).strip()

def pdf_url(href):
    u=urlsplit(urljoin(SOURCE,href))
    if u.scheme=='https' and u.netloc=='www.naltec.go.jp' and re.fullmatch(r'/publication/regulation/[A-Za-z0-9_./-]+\.pdf',u.path,re.I) and not u.query and not u.fragment and '..' not in u.path:
        return u.geturl()

class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links=[]; self.anchor=None; self.heading=None; self.last_heading=''
    def handle_starttag(self,tag,attrs):
        if tag=='a': self.anchor=[dict(attrs).get('href',''),[]]
        if tag in ('h2','h3','h4'): self.heading=[tag,[]]
    def handle_data(self,data):
        if self.anchor is not None: self.anchor[1].append(data)
        if self.heading is not None: self.heading[1].append(data)
    def handle_endtag(self,tag):
        if tag=='a' and self.anchor is not None:
            href,parts=self.anchor;self.links.append((href,clean(''.join(parts)),self.last_heading));self.anchor=None
        if self.heading and tag==self.heading[0]:
            self.last_heading=clean(''.join(self.heading[1]));self.heading=None

def parse(html):
    parser=Links();parser.feed(html)
    rows={}
    for href,label,heading in parser.links:
        url=pdf_url(href)
        if not url: continue
        m=re.fullmatch(r'7-(\d+(?:の\d+)*)(?:、|,|，)\s*8-(\d+(?:の\d+)*)\s+(.+)',label)
        if m and m[1]==m[2]:
            ref='7-'+m[1]+'、8-'+m[2];title=m[3];section='第7・8章'
        else:
            m=re.fullmatch(r'(別添|別表)(\d+(?:の\d+)*)\s+(.+)',label)
            if m and '欠番' not in m[3]:
                ref=m[1]+m[2];title=m[3];section=m[1]
            else:
                m=re.fullmatch(r'第(\d+)章\s+(.+)',heading)
                if label.replace(' ','')=='PDF閲覧' and m and m[1] not in ('7','8'):
                    ref='第'+m[1]+'章';title=m[2];section='章'
                else: continue
        if not title or len(title)>160 or '欠番' in title: continue
        row={'ref':ref,'title':title,'section':section,'url':url}
        assert ref not in rows or rows[ref]==row, ('ambiguous NALTEC item',ref)
        rows[ref]=row
    entries=list(rows.values())
    # Fail closed if page redesign/download changes cause a partial index.
    pairs=[r for r in entries if r['section']=='第7・8章']
    assert len(pairs)>=120, ('too few NALTEC topics',len(pairs))
    for ref,title in [('7-3、8-3','最低地上高'),('7-44、8-44','座席ベルト'),('7-56、8-56','騒音防止装置')]:
        assert ref in rows and title in rows[ref]['title'], ('missing anchor',ref,title)
    return entries

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,required=True);a=ap.parse_args()
    req=Request(SOURCE,headers={'User-Agent':'vehicle-law-search/1.0 (catalog metadata)'})
    with urlopen(req,timeout=45) as r:
        assert r.geturl()==SOURCE, 'unexpected source redirect'
        data=r.read(MAX+1); charset=r.headers.get_content_charset() or 'utf-8'
    assert len(data)<=MAX, 'oversized catalog'
    entries=parse(data.decode(charset))
    date=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()
    obj={'source':SOURCE,'retrieved':date,'entries':entries,'mode':'official-links-only'}
    a.out.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'checked':date,'entries':len(entries),'sections':{s:sum(r['section']==s for r in entries) for s in sorted({r['section'] for r in entries})},'source':SOURCE,'sha256':hashlib.sha256(data).hexdigest()},ensure_ascii=False))
if __name__=='__main__': main()
