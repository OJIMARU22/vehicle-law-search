"""Create or resolve the single intended production DB; no credentials printed."""
import json, os, re
from urllib.request import Request,urlopen
from urllib.parse import urlencode
from pathlib import Path

NAME='vehicle-law-search-production'
PREVIEW_ID='c51fa2cc-2bab-451f-93ed-6fcbfe64358f'
account=os.environ['CLOUDFLARE_ACCOUNT_ID'];token=os.environ['CLOUDFLARE_API_TOKEN']
assert re.fullmatch(r'[0-9a-f]{32}',account) and token
base=f'https://api.cloudflare.com/client/v4/accounts/{account}/d1/database'
def request(method,url,payload=None):
    req=Request(url,data=json.dumps(payload).encode() if payload else None,method=method,
                headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urlopen(req,timeout=45) as r:
        assert r.geturl().startswith(base), 'unexpected redirect'
        obj=json.load(r)
    assert obj['success'] is True, 'Cloudflare D1 request failed'
    return obj
matches=[]
page=1
while True:
    result=request('GET',base+'?'+urlencode({'name':NAME,'page':page,'per_page':100}))
    matches.extend(d for d in result['result'] if d['name']==NAME)
    if page>=result.get('result_info',{}).get('total_pages',1): break
    page+=1;assert page<=100
assert len(matches)<=1
db=matches[0] if matches else request('POST',base,{'name':NAME})['result']
uuid=db['uuid'];assert db['name']==NAME and re.fullmatch(r'[0-9a-f-]{36}',uuid) and uuid!=PREVIEW_ID
Path('/tmp/production-db-id').write_text(uuid)
print(json.dumps({'database_name':NAME,'database_id':uuid}))
