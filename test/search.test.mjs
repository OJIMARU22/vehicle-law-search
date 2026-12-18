import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleApi,parseQuery,ftsCandidate,querySql } from '../lib/search-api.mjs';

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
const count=db.prepare('SELECT COUNT(*) n FROM documents WHERE snapshot_id=?').get(s.id).n;
test('seed preserves all original records and FTS count',()=>{
  assert.equal(count,s.document_count);
  assert.equal(count,1410); // Fixture = current repository snapshot
  assert.equal(db.prepare('SELECT COUNT(*) n FROM document_fts').get().n,count);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM documents WHERE kind='ordinance'").get().n,1153);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM documents WHERE kind='ordinance' AND source_url='https://laws.e-gov.go.jp/law/326M50000800067'").get().n,1153);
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
