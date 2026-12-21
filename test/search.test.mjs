import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleApi,parseQuery,ftsCandidate,querySql,displayTitle } from '../lib/search-api.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(process.env.SEED_SQL||'/tmp/vehicle-seed.sql','utf8'));
const bindDB={
  prepare(sql){
    const stmt=db.prepare(sql);
    let args=[];
    return {bind(...p){args=p;return this},async first(){return stmt.get(...args)||null},
      async all(){return {results:stmt.all(...args)}}};
  }
};
async function call(path,env={DB:bindDB}) {
  const res=await handleApi(new Request('https://test.invalid'+path),env);
  return [res.status,await res.json()];
}
const s=db.prepare('SELECT s.* FROM snapshots s JOIN active_snapshot a ON a.snapshot_id=s.id').get();
const official=process.env.OFFICIAL_MANIFEST?JSON.parse(readFileSync(process.env.OFFICIAL_MANIFEST,'utf8')):null;
const count=db.prepare('SELECT COUNT(*) n FROM documents WHERE snapshot_id=?').get(s.id).n;
test('seed excludes misidentified ordinance and preserves remaining records',()=>{
  assert.equal(count,s.document_count);
  assert.equal(count,official?.documents||257);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM document_fts').get().n,count);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM documents WHERE kind='ordinance'").get().n,official?.kinds.ordinance||0);
  if(official) {
    assert.ok(official.kinds.law>=300&&official.kinds.ordinance>=150);
    assert.equal(s.id,official.snapshot);
    assert.ok(JSON.parse(s.warnings_json).some(w=>w.includes('e-Gov現行XML')));
    assert.equal(db.prepare("SELECT COUNT(*) n FROM documents WHERE id LIKE 'law:329M50000002023:%'").get().n,0);
    const actual=Object.fromEntries(db.prepare('SELECT kind,COUNT(*) n FROM documents GROUP BY kind').all().map(r=>[r.kind,r.n]));
    assert.deepEqual(actual,official.kinds);
  } else assert.ok(JSON.parse(s.warnings_json).some(w=>w.includes('1153件を除外')));
});
test('official main articles are searchable by exact ref and source', {skip:!official},async()=>{
  const [,health]=await call('/api/health');
  assert.deepEqual(health.excludedKinds,[]);
  assert.equal(health.searchableDocuments,official.documents);
  for(const [q,ref,title] of [['第3条','第3条','最低地上高'],['第30条','第30条','騒音防止装置'],['前照灯','第32条','前照灯']]){
    const [status,r]=await call('/api/search?type=ordinance&q='+encodeURIComponent(q));
    assert.equal(status,200);
    const hit=r.results.find(d=>d.ref===ref&&d.section==='本文'&&d.title.includes(title));
    assert.ok(hit,q+' main hit');
    const [st,d]=await call('/api/document?id='+encodeURIComponent(hit.id));
    assert.equal(st,200);assert.equal(d.document.source_url,'https://laws.e-gov.go.jp/law/326M50000800067');
    assert.ok(d.document.body.length>10);
  }
});
test('NALTEC catalog is link-only and searchable', {skip:!official?.kinds.inspection},async()=>{
  assert.ok(official.kinds.inspection>=120);
  const [status,r]=await call('/api/search?type=inspection&q='+encodeURIComponent('最低地上高'));
  assert.equal(status,200);
  const hit=r.results.find(d=>d.ref==='7-3、8-3');
  assert.ok(hit);
  assert.equal(hit.kind,'inspection');
  assert.match(hit.source_url,/^https:\/\/www\.naltec\.go\.jp\/publication\/regulation\/.*\.pdf$/i);
  const [st,d]=await call('/api/document?id='+encodeURIComponent(hit.id));
  assert.equal(st,200);assert.match(d.document.note,/本文・図表は未収録/);
  assert.ok(d.document.body.length<180);
});
test('health and no binding',async()=>{
  assert.equal((await call('/api/health'))[0],200);
  assert.equal((await call('/api/health',{}))[0],503);
});
test('query parsing AND, OR, normalization, phrase',()=>{
  const synonyms=JSON.parse(s.synonyms_json);
  assert.ok(parseQuery('ヘッドライトの高さは何センチ？',synonyms).groups[0].length===2);
  assert.equal(parseQuery('ＡＢＳ OR 車高',synonyms).groups.length,2);
  assert.equal(ftsCandidate([[['車高','最低地上高']]]),null);
});
test('representative Japanese search and detail, pagination, types',async()=>{
  for (const [q,expected] of [['ヘッドライト','前照灯'],['車高','最低地上高'],['マフラー','消音器'],['ブレーキ','制動装置'],['シートベルト','座席ベルト']]) {
    const [status,body]=await call('/api/search?q='+encodeURIComponent(q));
    assert.equal(status,200,q);
    assert.ok(body.results.length,q);
    assert.ok(body.results.slice(0,5).some(x=>x.title.includes(expected)||x.snippet.includes(expected)||x.title.includes(q)),q+' top 5');
    assert.ok(body.results.every(r=>!('body' in r)));
    const [status2,detail]=await call('/api/document?id='+encodeURIComponent(body.results[0].id)+'&snapshot='+body.snapshot);
    assert.equal(status2,200);assert.ok(detail.document.body.length);
    console.log(q,body.elapsedMs+'ms',body.results[0].title);
  }
  const [status,r]=await call('/api/search?q='+encodeURIComponent('車高')+'&type=detail');
  assert.equal(status,200); assert.ok(r.results.every(x=>x.kind==='detail'));
});
test('AND rejects partial term, OR returns either; FTS equals exact scan',async()=>{
  const synonyms=JSON.parse(s.synonyms_json);
  for (const query of ['ヘッドライト 高さ','ヘッドライト OR ブレーキ','前照灯','ブレーキランプ','車高','123xyz']) {
    const {groups}=parseQuery(query,synonyms);
    const {sql,params}=querySql(groups,'all',1,20,s.id);
    const normal=db.prepare(sql).all(...params).map(x=>x.id);
    const pureSql=sql.replace('AND d.rowid IN (SELECT rowid FROM document_fts WHERE document_fts MATCH ?6)','');
    const pure=db.prepare(pureSql).all(...params.slice(0,5)).map(x=>x.id);
    assert.deepEqual(normal,pure,query);
  }
});
test('invalid input, SQL injection, and no hit safely',async()=>{
  assert.equal((await call('/api/search?q='))[0],400);
  assert.equal((await call('/api/search?q=abc&page=0'))[0],400);
  assert.equal((await call('/api/search?q='+encodeURIComponent("' ; DROP TABLE documents; --")))[0],200);
  assert.equal((await call('/api/search?q=zzzzzzzzzz'))[1].results.length,0);
  assert.equal((await call('/api/document?id=missing'))[0],404);
  assert.equal((await call('/api/missing'))[0],404);
});

test('curated title ranking, article references, exact mode and PDF heading',async()=>{
  for(const [q,title] of [['マフラー','騒音防止装置'],['ヘッドライト','前照灯'],['最低地上高','最低地上高'],['第30条','騒音防止装置']]){
    const [status,b]=await call('/api/search?q='+encodeURIComponent(q));
    assert.equal(status,200,q);assert.ok(b.results.slice(0,3).some(r=>r.title.includes(title)),q);
  }
  const exact=parseQuery('マフラー',JSON.parse(s.synonyms_json),'exact');
  assert.deepEqual(exact.groups,[[['マフラー']]]);
  assert.ok(parseQuery('ヘッドライト高さ',JSON.parse(s.synonyms_json)).groups[0].length===2);
  assert.equal(displayTitle({ref:'H031',kind:'standard',body:'第31条（排出ガスの発散防止装置）',title:'のでなければならない。'}),'（排出ガスの発散防止装置）');
  assert.equal(displayTitle({ref:'H031',kind:'standard',body:'第30条（騒音防止装置）',title:'原題'}),'原題');
});
test('already deployed contaminated snapshot is blocked in both search and detail',async()=>{
  const old='232cf50efacf76e5023b';
  db.prepare('INSERT INTO snapshots VALUES(?,?,?,?,?,?)').run(old,s.law_date,s.pdf_date,1410,s.synonyms_json,JSON.stringify(['旧法令ID 329M50000002023']));
  db.prepare("INSERT INTO documents(snapshot_id,id,kind,source_name,ref,title,body,search_text,search_title,search_keywords) VALUES(?,?,?,?,?,?,?,?,?,?)").run(old,'rogue','ordinance','誤収録','第1条','地方税','地方税','地方税','地方税','');
  db.exec("INSERT INTO document_fts(rowid,search_text) SELECT rowid,search_text FROM documents WHERE id='rogue'");
  db.prepare('UPDATE active_snapshot SET snapshot_id=? WHERE singleton=1').run(old);
  try{
    const [,health]=await call('/api/health');assert.deepEqual(health.excludedKinds,['ordinance']);assert.equal(health.searchableDocuments,257);
    const [status,body]=await call('/api/search?q='+encodeURIComponent('地方税'));assert.equal(status,200);assert.equal(body.results.length,0);
    assert.equal((await call('/api/document?id=rogue'))[0],404);
  }finally{db.prepare('UPDATE active_snapshot SET snapshot_id=? WHERE singleton=1').run(s.id)}
  assert.equal((await call('/api/document?id=rogue&snapshot='+old))[0],404);
});
