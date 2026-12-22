const $=id=>document.getElementById(id);
const kindLabels={law:'法律',ordinance:'省令',standard:'保安基準 PDF',detail:'細目告示',inspection:'審査事務規程（リンク）',appendix:'別添',other:'その他'};
const state={page:1,request:0,detailRequest:0,controller:null,detailController:null,terms:[],submitted:null};
const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n};
function highlight(node,value,terms){
  const text=String(value||'');const words=[...new Set(terms)].filter(x=>x&&x.length>=2).sort((a,b)=>b.length-a.length);
  if(!words.length){node.textContent=text;return;}
  const escape=x=>x.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
  const re=new RegExp(words.map(escape).join('|'),'giu');let end=0;
  for(const m of text.matchAll(re)){node.append(document.createTextNode(text.slice(end,m.index)),el('mark','',m[0]));end=m.index+m[0].length;}
  node.append(document.createTextNode(text.slice(end)));
}
function status(message,isError=false){$('status').textContent=message;$('status').classList.toggle('error',isError);}
function syncFilter(){
  document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===$('type').value)));
}
function meta(data){
  const excluded=data.excludedKinds||[];
  $('coverage').hidden=false;$('warnings').replaceChildren();
  for(const warning of data.warnings||[]) $('warnings').append(el('li','',warning));
  $('quarantine').hidden=!excluded.includes('ordinance');
  for(const kind of Object.keys(kindLabels)){
    const disabled=excluded.includes(kind);const option=[...$('type').options].find(o=>o.value===kind);const b=document.querySelector('[data-kind="'+kind+'"]');
    if(option)option.disabled=disabled;if(b){b.disabled=disabled;b.title=disabled?'誤収録のため現在は検索対象外':'';}
  }
  const count=data.searchableDocuments??(excluded.length?null:data.documents);
  status('DB接続済み ｜ '+(count==null?'収録範囲を確認中':'検索対象 '+Number(count).toLocaleString('ja-JP')+' 件')+' ｜ データ採録日：法令 '+(data.lawDate||'不明')+' / PDF '+(data.pdfDate||'不明')+'（施行日ではありません）');
}
async function get(path,signal){
  const res=await fetch('/api/'+path,{signal,headers:{Accept:'application/json'}});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw new Error(data?.error||'検索サービスに接続できません。時間をおいて再度お試しください。');
  return data;
}
function safeSource(url,parent){
  if(!url)return;
  try{
    const parsed=new URL(url);
    if(parsed.protocol!=='https:'||!['laws.e-gov.go.jp','www.mlit.go.jp','mlit.go.jp','www.naltec.go.jp'].includes(parsed.hostname))return;
    const a=el('a','',parsed.hostname==='www.naltec.go.jp'?'NALTEC公式PDF ↗':'公式資料 ↗');a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
  }catch{}
}
function empty(title,description){
  const box=el('div','empty');box.append(el('h3','',title),el('p','',description));$('results').replaceChildren(box);
}
function render(rows,snapshot,terms,suggestions=[]){
  $('results').replaceChildren();for(const r of rows){
    const card=el('article','result-card');const h=el('h3');highlight(h,r.ref+' '+(r.title||''),terms);
    const p=el('p');highlight(p,r.snippet,terms);
    card.append(el('span','kind kind-'+r.kind,kindLabels[r.kind]||r.kind),h,el('div','meta',r.source_name+(r.section?' / '+r.section:'')+' ｜ 採録日 '+(r.source_date||'不明')),p);
    if(r.note)card.append(el('div','note',r.note));
    const actions=el('div','result-actions');const button=el('button','open-doc',r.kind==='inspection'?'資料情報を見る':'本文・詳細を読む');button.type='button';button.addEventListener('click',()=>openDetail(r,snapshot,terms));actions.append(button);safeSource(r.source_url,actions);card.append(actions);$('results').append(card);
  }
  if(!rows.length){
    empty('該当資料が見つかりませんでした','別のキーワード、短い語句、または「すべての資料」でお試しください。未収録資料もあるため、基準が存在しないとは限りません。');
    if(suggestions.length){const box=el('div','suggestions');box.append(el('strong','','もしかして'));
      for(const term of suggestions){const button=el('button','suggestion',term);button.type='button';button.addEventListener('click',()=>{$('q').value=term;updateClear();search()});box.append(button)}
      $('results').firstElementChild?.append(box);
    }
  }
}
function recent(){
  try{return JSON.parse(localStorage.getItem('vehicle-search-recent-v1')||'[]').filter(x=>typeof x==='string').slice(0,5)}catch{return []}
}
function drawRecent(){
  const items=recent();$('recent-panel').hidden=!items.length;$('recent').replaceChildren();
  for(const query of items){const b=el('button','recent-button',query);b.type='button';b.addEventListener('click',()=>{$('q').value=query;updateClear();search()});$('recent').append(b)}
}
function remember(q){try{localStorage.setItem('vehicle-search-recent-v1',JSON.stringify([q,...recent().filter(x=>x!==q)].slice(0,5)))}catch{}drawRecent()}
function updateClear(){$('clear').hidden=!$('q').value}
function clearSearch(){
  state.controller?.abort();++state.request;state.submitted=null;$('q').value='';updateClear();
  $('results').setAttribute('aria-busy','false');$('result-count').textContent='';$('interpreted').hidden=true;$('pagination').hidden=true;
  const url=new URL(location.href);url.search='';history.replaceState({},'',url);empty('調べたい項目を入力してください','上の検索例からも検索できます。');$('q').focus();
}
async function search(page=1,restore=false){
  const current=restore&&state.submitted?state.submitted:{q:$('q').value.trim(),type:$('type').value,mode:$('exact').checked?'exact':'related'};
  if(!current.q)return;
  if(restore){$('q').value=current.q;$('type').value=current.type;$('exact').checked=current.mode==='exact';syncFilter();updateClear()}
  state.controller?.abort();state.controller=new AbortController();const id=++state.request;state.page=page;state.submitted=current;
  $('results').setAttribute('aria-busy','true');empty('検索しています…','');$('result-count').textContent='';$('pagination').hidden=true;$('interpreted').hidden=true;
  const params=new URLSearchParams({...current,page:String(page)});
  const url=new URL(location.href);url.search=params;history.replaceState({},'',url);
  try{
    const data=await get('search?'+params,state.controller.signal);
    if(id!==state.request)return;meta(data);state.terms=data.terms||[];render(data.results,data.snapshot,state.terms,data.suggestions||[]);
    const first=(page-1)*20+1,last=first+data.results.length-1;
    $('result-count').textContent=data.results.length?(page===1&&!data.hasMore?data.results.length+'件':first+'〜'+last+'件'+(data.hasMore?'・続きあり':'')):'0件';
    const interpretation=[];
    if(data.topics?.length)interpretation.push('主題：'+data.topics.join(' / '));
    if(data.intents?.length)interpretation.push('知りたい内容：'+data.intents.join(' / '));
    for(const x of data.interpreted||[])interpretation.push('検索語：'+x);
    const info=$('interpreted');info.replaceChildren();
    if(interpretation.length)info.append(el('div','intent-summary',interpretation.join(' ｜ ')));
    if(data.expanded?.length){
      const details=el('details','expansion');details.append(el('summary','','検索に使用した語を確認'));
      for(const e of data.expanded){const weak=new Set(e.related||[]),direct=e.terms.filter(t=>!weak.has(t));
        const line=el('div','expansion-line');line.append(el('strong','',e.input+' → '),document.createTextNode(direct.join('、')));
        if(weak.size)line.append(el('span','weak-terms','関連語（低優先）：'+[...weak].join('、')));
        details.append(line);
      }info.append(details);
    }
    info.hidden=!info.childElementCount;
    $('pagination').hidden=page===1&&!data.hasMore;$('prev').disabled=page===1;$('next').disabled=!data.hasMore||page>=100;$('page-number').textContent=page+' ページ';
    if(page===1)remember(current.q);
  }catch(err){
    if(id!==state.request||err.name==='AbortError')return;status(err.message,true);empty('検索できませんでした','時間をおいて再度お試しください。公式保安基準は画面上部のリンクから確認できます。');
  }finally{if(id===state.request)$('results').setAttribute('aria-busy','false')}
}
function renderRelated(related,snapshot,terms){
  const panel=$('doc-related'),list=$('related-list');list.replaceChildren();
  const rows=related?.documents||[];
  panel.hidden=!rows.length;if(!rows.length)return;
  $('related-title').textContent='同じ主題の資料（'+rows.length+'件）';
  for(const r of rows){
    const row=el('div','related-row');
    const button=el('button','related-button',r.ref+' '+r.title);button.type='button';
    button.addEventListener('click',()=>openDetail(r,snapshot,terms));
    const left=el('div','related-main');left.append(el('span','kind kind-'+r.kind,kindLabels[r.kind]||r.kind),button);
    row.append(left);safeSource(r.source_url,row);list.append(row);
  }
}
async function openDetail(r,snapshot,terms){
  const id=++state.detailRequest;state.detailController?.abort();state.detailController=new AbortController();
  $('doc-title').textContent=r.ref+' '+r.title;$('doc-meta').textContent=r.source_name;$('doc-source').replaceChildren();$('doc-note').textContent='';$('doc-body').textContent='本文を取得しています…';
  $('doc-related').hidden=true;$('related-list').replaceChildren();
  if(!$('dialog').open)$('dialog').showModal();
  try{
    const data=await get('document?'+new URLSearchParams({id:r.id,snapshot}),state.detailController.signal);
    if(id!==state.detailRequest||!$('dialog').open)return;const d=data.document;
    $('doc-title').textContent=d.ref+' '+d.title;$('doc-meta').textContent=d.source_name+(d.section?' / '+d.section:'')+' ｜ 採録日 '+(d.source_date||'不明');
    safeSource(d.source_url,$('doc-source'));$('doc-note').textContent=d.note||'適用条件・施行日は公式資料で確認してください。';$('doc-body').replaceChildren();highlight($('doc-body'),d.body,terms);
    renderRelated(data.related,snapshot,terms);
    $('dialog').scrollTop=0;
  }catch(err){if(id===state.detailRequest&&err.name!=='AbortError')$('doc-body').textContent=err.message;}
}
$('search-form').addEventListener('submit',e=>{e.preventDefault();search()});
$('q').addEventListener('input',updateClear);$('clear').addEventListener('click',clearSearch);
$('type').addEventListener('change',()=>{syncFilter();search()});$('exact').addEventListener('change',()=>search());
document.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{$('type').value=b.dataset.kind;syncFilter();search()}));
$('prev').addEventListener('click',()=>search(state.page-1,true));$('next').addEventListener('click',()=>search(state.page+1,true));
$('close').addEventListener('click',()=>$('dialog').close());$('dialog').addEventListener('close',()=>{++state.detailRequest;state.detailController?.abort()});
$('clear-recent').addEventListener('click',()=>{try{localStorage.removeItem('vehicle-search-recent-v1')}catch{}drawRecent()});
document.querySelectorAll('[data-query]').forEach(b=>b.addEventListener('click',()=>{$('q').value=b.dataset.query;updateClear();search()}));
if(location.hostname.endsWith('.vehicle-law-search.pages.dev')&&location.hostname!=='vehicle-law-search.pages.dev'){document.title+=' | 開発版';document.querySelector('.brand small').textContent='開発版';const robots=document.createElement('meta');robots.name='robots';robots.content='noindex';document.head.append(robots)}
const p=new URLSearchParams(location.search);$('q').value=(p.get('q')||'').slice(0,100);$('exact').checked=p.get('mode')==='exact';
if([...$('type').options].some(o=>o.value===p.get('type')))$('type').value=p.get('type');
updateClear();syncFilter();drawRecent();
if($('q').value)search(Math.max(1,Math.min(100,Math.floor(Number(p.get('page'))||1))));
else get('health').then(data=>{if(!state.request)meta(data)}).catch(err=>{if(!state.request)status(err.message,true)});
