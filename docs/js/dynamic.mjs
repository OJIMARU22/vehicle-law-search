const $=id=>document.getElementById(id);
const kindLabels={law:'法律',ordinance:'省令',standard:'保安基準 PDF',detail:'細目告示',appendix:'別添',other:'その他'};
const state={page:1,request:0,detailRequest:0,controller:null};
const el=(tag,cls,text)=>{let n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
function status(message,isError=false){$('status').textContent=message;$('status').classList.toggle('error',isError)}
function meta(data){
  $('coverage').hidden=false;$('warnings').replaceChildren();
  for(const warning of data.warnings||[]) $('warnings').append(el('li','',warning));
  status('DB接続済み｜収録 '+Number(data.documents).toLocaleString('ja-JP')+' 件｜法令データ日付 '+(data.lawDate||'不明')+' / PDF '+(data.pdfDate||'不明')+'（施行日ではありません）');
}
async function get(path,signal){
  const res=await fetch('api/'+path,{signal,headers:{Accept:'application/json'}});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw new Error(data?.error||'APIに接続できません。Cloudflareの設定を確認してください。');
  return data;
}
function safeSource(url,parent){
  if(!url)return;
  try{
    const parsed=new URL(url);
    if(parsed.protocol!=='https:'||!['laws.e-gov.go.jp','www.mlit.go.jp','mlit.go.jp'].includes(parsed.hostname))return;
    const a=el('a','','公式資料を開く');a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
  }catch{}
}
function render(rows,snapshot){
  $('results').replaceChildren();
  for(const r of rows){
    const card=el('article','result-card');
    card.append(el('span','kind',kindLabels[r.kind]||r.kind),el('h3','',r.ref+' '+r.title),el('div','meta',r.source_name+(r.section?' / '+r.section:'')+' ｜ データ日付 '+(r.source_date||'不明')),el('p','',r.snippet||''));
    if(r.note)card.append(el('div','note',r.note));
    const button=el('button','open-doc','条文・資料の詳細を表示');button.type='button';button.addEventListener('click',()=>openDetail(r,snapshot));card.append(button);$('results').append(card);
  }
  if(!rows.length)$('results').append(el('p','help','該当する収録データがありません。別のキーワード・資料分類を試してください。未収録資料があるため、該当基準が存在しないとは限りません。'));
}
async function search(page=1){
  const query=$('q').value.trim();if(!query)return;
  state.controller?.abort();state.controller=new AbortController();
  const id=++state.request;state.page=page;
  $('results').replaceChildren(el('p','help','検索しています…'));$('result-count').textContent='';$('pagination').hidden=true;$('interpreted').hidden=true;
  const params=new URLSearchParams({q:query,type:$('type').value,page:String(page)});
  const url=new URL(location.href);url.search=params;history.replaceState({},'',url);
  try {
    const data=await get('search?'+params,state.controller.signal);
    if(id!==state.request)return;meta(data);render(data.results,data.snapshot);
    $('result-count').textContent='第 '+page+' ページ・'+data.results.length+' 件'+(data.hasMore?'（続きあり）':'');
    if(data.interpreted.length){$('interpreted').textContent='検索語として解釈：'+data.interpreted.join(' OR ')+'。適合可否の判定ではありません。';$('interpreted').hidden=false;}
    $('pagination').hidden=page===1&&!data.hasMore;$('prev').disabled=page===1;$('next').disabled=!data.hasMore||page>=100;$('page-number').textContent=String(page)+' ページ';
  }catch(err){
    if(id!==state.request||err.name==='AbortError')return;
    status(err.message,true);$('results').replaceChildren();
    const a=el('a','','従来の検索で調べる');a.href='./?'+new URLSearchParams({q:query});$('results').append(a);
  }
}
async function openDetail(r,snapshot){
  const id=++state.detailRequest;
  $('doc-title').textContent=r.ref+' '+r.title;$('doc-meta').textContent=r.source_name;$('doc-source').replaceChildren();$('doc-note').textContent='';$('doc-body').textContent='本文を取得しています…';
  $('dialog').showModal();
  try{
    const data=await get('document?'+new URLSearchParams({id:r.id,snapshot}));
    if(id!==state.detailRequest||!$('dialog').open)return;const d=data.document;
    $('doc-meta').textContent=d.source_name+(d.section?' / '+d.section:'')+' ｜ データ日付 '+(d.source_date||'不明');
    safeSource(d.source_url,$('doc-source'));$('doc-note').textContent=d.note||'適用条件・施行日は公式資料で確認してください。';$('doc-body').textContent=d.body;
  }catch(err){if(id===state.detailRequest)$('doc-body').textContent=err.message;}
}
$('search-form').addEventListener('submit',e=>{e.preventDefault();search()});
$('type').addEventListener('change',()=>search());
$('prev').addEventListener('click',()=>search(state.page-1));
$('next').addEventListener('click',()=>search(state.page+1));
$('close').addEventListener('click',()=>$('dialog').close());
document.querySelectorAll('[data-query]').forEach(b=>b.addEventListener('click',()=>{$('q').value=b.dataset.query;search()}));
const p=new URLSearchParams(location.search);$('q').value=p.get('q')||'';
if([...$('type').options].some(o=>o.value===p.get('type')))$('type').value=p.get('type');
if($('q').value)search(Math.max(1,Math.min(100,Math.floor(Number(p.get('page'))||1))));
else get('health').then(data=>{if(!state.request)meta(data)}).catch(err=>{if(!state.request)status(err.message,true)});
