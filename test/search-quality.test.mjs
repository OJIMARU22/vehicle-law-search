import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleApi,parseQuery} from '../lib/search-api.mjs';
import {dictionaryStats} from '../lib/search-v2.mjs';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(process.env.SEED_SQL||'/tmp/vehicle-seed.sql','utf8'));
const D1={prepare(sql){const s=db.prepare(sql);let p=[];return {bind(...v){p=v;return this},async first(){return s.get(...p)||null},async all(){return {results:s.all(...p)}}}}};
const call=async(q,type='all',mode='related',api=handleApi)=>{
 const res=await api(new Request('https://test.invalid/api/search?'+new URLSearchParams({q,type,mode})),{DB:D1});return [res.status,await res.json()];
};
const snapshot=db.prepare('SELECT s.* FROM snapshots s JOIN active_snapshot a ON a.snapshot_id=s.id').get();
const synonyms=JSON.parse(snapshot.synonyms_json);
// Labeled subject retrieval benchmark, not advice about applicable standards. Labels are
// heading fragments from the existing indexed official-source corpus (not generated answers).
const groups=[
 ['前照灯',['ヘッドライト','ヘッドランプ','ヘッドライトの高さは何センチ？','ヘッドライトの光軸調整','ヘッドライト高さ','ヘッドライトユニット']],
 ['最低地上高',['最低地上高','ローダウン','シャコタン','車高短','最低地上高は何センチ？','地上高']],
 ['騒音防止装置',['マフラー','社外マフラー','直管マフラー','サイレンサー','マフラーの音量','マフラーは車検に通る？']],
 ['制動灯',['ブレーキランプ','ストップランプ','ブレーキライト','制動灯']],
 ['方向指示器',['ウインカー','ウィンカー','流れるウインカー 車検','シーケンシャルウインカー','ターンシグナル']],
 ['車幅灯',['ポジションランプ','スモールライト','クリアランスランプ','車幅灯']],
 ['尾灯',['テールランプ','テールライト','リアテールランプ','尾灯']],
 ['後退灯',['バックランプ','リバースライト','後退ランプ','後退灯']],
 ['番号灯',['ナンバー灯','ライセンスランプ','ナンバープレート灯','ナンバーライト']],
 ['前部霧灯',['フロントフォグ','フロントフォグランプ','前フォグ']],
 ['後部霧灯',['リアフォグ','バックフォグ','後ろフォグ']],
 ['非常点滅表示灯',['ハザード','ハザードランプ','非常点滅灯']],
 ['補助制動灯',['ハイマウント','ハイマウントストップランプ','補助ブレーキランプ']],
 ['後写鏡',['バックミラー','サイドミラー','ドアミラー','ルームミラー']],
 ['窓ガラス',['可視光線透過率','フロントガラスのスモークフィルムは車検に通る？','ガラス透過率','カーフィルム','スモーク']],
 ['窓ふき器',['ワイパー','フロントワイパー','ウィンドウワイパー']],
 ['警音器',['ホーン','クラクション','エアホーン','警笛']],
 ['座席ベルト',['シートベルト','安全ベルト','シートベルト装置']],
 ['制動装置',['ブレーキ','フットブレーキ','駐車制動装置','ブレーキフルード']],
 ['緩衝装置',['ダンパー','ショックアブソーバー','サスペンション']],
 ['操縦装置|かじ取装置',['ハンドル','ステアリング','ステアリングホイール']],
 ['速度計',['スピードメーター','スピードメータ','速度メーター','メーター誤差']],
 ['車枠及び車体|車体|車輪|走行装置',['ハミタイ','タイヤ はみ出し','ホイールはみ出し','オーバーフェンダー']],
 ['連結装置',['ヒッチメンバー','トレーラーヒッチ','ヒッチ']],
 ['燃料装置',['燃料タンク','ガソリンタンク','フューエルタンク']],
 ['原動機及び動力伝達装置',['エンジン','ギアボックス','トランスミッション']],
 ['非常信号用具',['発炎筒','発煙筒','非常信号灯']],
 ['停止表示器材',['三角停止板','三角表示板','停止表示板']],
 ['長さ、幅及び高さ',['全長','全幅','全高','車両寸法']],
 ['運行記録計',['タコグラフ','デジタコ','運行記録装置']],
 ['乗車定員|乗車装置',['最大乗員数','乗車人数','定員']],
 ['巻込防止装置',['巻き込み防止装置','サイドガード']],
 ['突入防止装置',['アンダーランプロテクター','突入防止柵']],
 ['最小回転半径',['最小回転半径','回転半径','小回り']],
];
test('subject retrieval benchmark (all labels and misses reported)',async()=>{
 const candidate=process.env.BASELINE_MODULE?(await import(process.env.BASELINE_MODULE)).handleApi:null;
 const expected=groups.flatMap(([labels,queries])=>queries.map(q=>({q,label:labels.split('|')})));
 let top1=0,top3=0,zero=0,baseline1=0,baseline3=0,baselineZero=0;
 for(const {q,label} of expected){
  const [status,r]=await call(q);assert.equal(status,200,q);
  const rank=r.results.findIndex(d=>label.some(x=>d.title.includes(x)))+1;
  top1+=rank===1;top3+=rank>=1&&rank<=3;zero+=!r.results.length;
  if(rank!==1)console.log('REVIEW',q,'rank',rank||'not found',r.results.slice(0,3).map(d=>d.title).join(' / '));
  if(candidate){const [,b]=await call(q,'all','related',candidate);const found=(b.results||[]).findIndex(d=>label.some(x=>d.title.includes(x)))+1;baseline1+=found===1;baseline3+=found>=1&&found<=3;baselineZero+=!(b.results||[]).length;}
 }
 const summary={cases:expected.length,top1,top3,zero,top1Rate:top1/expected.length,top3Rate:top3/expected.length};
 console.log('QUALITY_SUMMARY',JSON.stringify(summary));
 if(candidate)console.log('BASELINE_SUMMARY',JSON.stringify({cases:expected.length,top1:baseline1,top3:baseline3,zero:baselineZero}));
 assert.ok(expected.length>=100);
 // Release guard on the curated development benchmark.
 assert.ok(top1/expected.length>=0.85,'top-1 regression');
 assert.ok(top3/expected.length>=0.95,'top-3 regression');
 assert.ok(zero/expected.length<=0.02,'zero-hit regression');
});
test('direct aliases distinguish component and lamp; weak terms never satisfy another AND term',()=>{
 assert.ok(dictionaryStats.words>=500);
 let p=parseQuery('ブレーキランプ',synonyms);
 assert.ok(p.groups[0][0].includes('制動灯'));assert.ok(!p.groups[0][0].includes('制動装置'));
 p=parseQuery('ヘッドライトの光軸調整',synonyms);
 assert.equal(p.groups[0].length,2);assert.ok(!p.groups[0][1].includes('前照灯'));
 p=parseQuery('ハミタイ',synonyms);assert.equal(p.groups[0].length,2);
 p=parseQuery('ヘッドライト 90mm',synonyms);assert.deepEqual(p.groups[0][1],['90mm']);
 p=parseQuery('ヘッドライト OR ブレーキ',synonyms);assert.equal(p.groups.length,2);
 p=parseQuery('マフラーの音量',synonyms,'exact');assert.deepEqual(p.groups,[[['マフラーの音量']]]);
});
test('typo suggestions are optional, no automatic rewrite; unrelated inputs stay empty',async()=>{
 let [status,r]=await call('ヘットライト');assert.equal(status,200);assert.equal(r.results.length,0);
 assert.ok(r.suggestions.includes('ヘッドライト'));
 [,r]=await call('ヘットライト','all','exact');assert.deepEqual(r.suggestions,[]);
 [,r]=await call('zzzzzzzzzz');assert.equal(r.results.length,0);assert.deepEqual(r.suggestions,[]);
});
test('related material cards use same topic, different source and valid actual record',async()=>{
 const [,r]=await call('最低地上高','standard');
 const doc=r.results.find(d=>d.ref==='H003');assert.ok(doc);
 const response=await handleApi(new Request('https://test.invalid/api/document?'+new URLSearchParams({id:doc.id,snapshot:r.snapshot})),{DB:D1});
 assert.equal(response.status,200);const d=await response.json();
 assert.equal(d.related.topic,'最低地上高');
 assert.ok(d.related.documents.some(x=>x.kind==='detail'&&x.title.includes('最低地上高')));
 assert.ok(d.related.documents.every(x=>x.kind!==doc.kind&&x.title.includes('最低地上高')));
 if(process.env.OFFICIAL_MANIFEST)assert.ok(d.related.documents.some(x=>x.kind==='inspection'));
});

test('source-qualified article lookup never equates notice and ordinance numbers',async()=>{
 const [status,r]=await call('細目告示第30条');
 assert.equal(status,200);assert.ok(r.results.length);
 assert.equal(r.results[0].kind,'detail');assert.equal(r.results[0].ref,'S030');
 assert.ok(r.results.every(x=>x.kind==='detail'));
 if(process.env.OFFICIAL_MANIFEST){
  const [st,o]=await call('保安基準第30条');assert.equal(st,200);assert.equal(o.results[0].kind,'ordinance');assert.ok(o.results[0].title.includes('騒音防止装置'));
  const [i,b]=await call('審査事務規程7-3');assert.equal(i,200);assert.ok(b.results.some(x=>x.ref==='7-3、8-3'));
 }
});
