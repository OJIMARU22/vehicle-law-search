const KINDS = new Set(['all','law','ordinance','standard','detail','appendix','inspection','other']);
const MAX_QUERY = 100;
import { normalize, vocabulary, stripQuestion, tokenize, alternatives, relatedTopic, dictionaryStats, suggest } from './search-v2.mjs';
export { normalize };
const LEGACY_SNAPSHOT='232cf50efacf76e5023b';
const isQuarantined=s=>s.id===LEGACY_SNAPSHOT||JSON.parse(s.warnings_json||'[]').some(w=>w.includes('旧法令ID 329M50000002023'));
export function displayTitle(row) {
  // Only use a heading explicitly attached to the matching article in the first PDF lines.
  const m=/^[HS](\d+)(?:-(\d+))?$/i.exec(row.ref);
  if(m && ['standard','detail'].includes(row.kind)) {
    const num=String(Number(m[1])), sub=m[2]?String(Number(m[2])):null;
    for(const line of String(row.body||'').split(/\r?\n/).slice(0,10)){
      const h=/^第\s*(\d+)\s*条(?:\s*の\s*(\d+))?\s*[（(]([^）)]+)[）)]\s*$/.exec(line.normalize('NFKC').trim());
      if(h && h[1]===num && (h[2]||null)===sub) return '（'+h[3]+'）';
    }
  }
  return row.title;
}
export function parseQuery(raw, synonyms, mode='related') {
  const input=raw.normalize('NFKC').trim();
  if (!input || input.length>MAX_QUERY) throw new Error('検索語は1〜100文字で入力してください。');
  const lookup=vocabulary(synonyms);
  const sourceMatch=/^(道路運送車両法|道路運送車両の保安基準|保安基準|省令|細目告示|審査事務規程)\s*(第?\d+条(?:の\d+)*|[78]-\d+(?:-\d+)?)$/u.exec(input);
  const sourceKinds={'道路運送車両法':'law','道路運送車両の保安基準':'ordinance','保安基準':'ordinance','省令':'ordinance','細目告示':'detail','審査事務規程':'inspection'};
  const sourceKind=sourceMatch?sourceKinds[sourceMatch[1]]:null;
  const branches=(sourceMatch?sourceMatch[2]:input).split(/\s+OR\s+/i);
  if(branches.length>4)throw new Error('ORのグループは4つまでです。');
  const interpreted=sourceMatch?['資料指定：'+sourceMatch[1]]:[],expanded=[],intents=[],topics=[],weights=[];
  const groups=branches.map(part=>{
    let phrase=part.trim().replace(/\s+AND\s+/gi,' ');
    const old=phrase;
    if(mode==='related'){
      const stripped=stripQuestion(phrase);phrase=stripped.text;intents.push(...stripped.intents);
      // Recognized shorthand: keep both concepts rather than OR-ing tire and protrusion.
      phrase=phrase.replace(/(タイヤ|ホイール|車輪)(?:が|の)?はみ出(?:している|してる|していて|す|し)(?=$|\s)/gu,'$1 突出');
    }
    const words=mode==='related'?tokenize(phrase,lookup):phrase.split(/\s+/u).map(normalize).filter(Boolean);
    if(!words.length||words.length>6) throw new Error('各グループは1〜6語で入力してください。');
    if(old!==phrase||words.join(' ')!==normalize(old)) if(old!==words.join(' '))interpreted.push(words.join(' '));
    const priorities=[],branchTopics=[];
    const branch=words.map(word=>{
      const found=alternatives(word,lookup);
      const indices=found.terms.map((_,i)=>i).filter(i=>words.length===1||found.weights[i]>=50);
      const terms=mode==='exact'&&!found.reference?[word]:indices.map(i=>found.terms[i]);
      const termWeights=mode==='exact'&&!found.reference?[100]:indices.map(i=>found.weights[i]);
      priorities.push(termWeights);
      branchTopics.push(found.topic);if(mode==='related'&&found.topic)topics.push(found.topic);
      if(terms.length>1)expanded.push({input:word,terms:terms.filter(x=>x!==word),related:terms.filter((_,i)=>termWeights[i]<50)});
      return terms;
    });
    if(mode==='related'&&branch.length>1){
      const modifiers=new Set(['取付高さ','取付位置','照射方向','配光','光度','灯光の色','可視光線透過率','突出','点滅','騒音','制動力','溝の深さ']);
      if(branchTopics.some(t=>modifiers.has(t)))for(let i=0;i<branchTopics.length;i++)
        if(branchTopics[i]&&!modifiers.has(branchTopics[i]))priorities[i]=priorities[i].map(w=>Math.round(w*1.8));
    }
    weights.push(priorities);return branch;
  });
  if(groups.flat(2).length>100)throw new Error('検索語を減らしてください。');
  return {groups,weights,sourceKind,interpreted:[...new Set(interpreted)],expanded,intents:[...new Set(intents)],topics:[...new Set(topics)],terms:[...new Set(groups.flat(2))]};
}

export function ftsCandidate(groups) {
  // Trigram cannot match 1–2 character tokens. Only use it if every OR branch
  // has at least one AND group that can be safely narrowed without losing matches.
  const branches=groups.map(branch => branch.filter(alts=>alts.every(t=>[...t].length>=3))
    .map(alts=>'('+alts.map(t=>'"'+t.replaceAll('"','""')+'"').join(' OR ')+')'));
  if(branches.some(b=>!b.length)) return null;
  return branches.map(b=>'('+b.join(' AND ')+')').join(' OR ');
}
export function querySql(groups, kind, page, size, snapshot, quarantine=false, weights=null) {
  const fts=ftsCandidate(groups);
  const weighted=groups.map((branch,i)=>{
    const tire=branch.findIndex(terms=>terms.includes('車輪')&&terms.includes('タイヤ'));
    const protrusion=branch.findIndex(terms=>terms.includes('突出')&&terms.includes('はみ出し'));
    const headingHint=tire>=0&&protrusion>=0&&tire!==protrusion?'車枠及び車体':null;
    return branch.map((alts,j)=>alts.map((term,k)=>({t:term,w:weights?.[i]?.[j]?.[k]??(k===0?100:80),h:j===tire?headingHint:null})));
  });
  const params=[JSON.stringify(weighted),snapshot,kind,size+1,(page-1)*size];
  if(fts)params.push(fts);
  const term="json_extract(t.value,'$.t')", weight="json_extract(t.value,'$.w')";
  const matched=`NOT EXISTS(SELECT 1 FROM json_each(b.value) g WHERE NOT EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,${term})>0))`;
  // Score each AND concept only once. Direct matches in the actual heading outrank generic
  // body mentions and weak related words; explicit reference is strongest. No term-frequency
  // inflation or automatic cross-document article-number equivalence.
  const sql=`SELECT d.id,d.kind,d.source_name,d.ref,d.title,d.body,d.source_url,d.source_date,d.section,d.note,
  (SELECT MAX((SELECT SUM((SELECT MAX(
      CASE
        WHEN lower(d.ref)=${term} OR (d.kind='inspection' AND instr('、'||lower(d.ref)||'、','、'||${term}||'、')>0) THEN 800+${weight}
        WHEN instr(d.search_title,${term})>0 THEN 5*${weight}+90
        WHEN instr(substr(d.search_text,1,240),${term})>0 THEN 3*${weight}+50
        WHEN instr(d.search_keywords,${term})>0 THEN 2*${weight}+15
        WHEN instr(d.search_text,${term})>0 THEN ${weight}
        ELSE 0 END + CASE WHEN json_extract(t.value,'$.h') IS NOT NULL
        AND (instr(d.search_title,json_extract(t.value,'$.h'))>0 OR instr(substr(d.search_text,1,240),json_extract(t.value,'$.h'))>0) THEN 600 ELSE 0 END
      ) FROM json_each(g.value) t)) FROM json_each(b.value) g)) FROM json_each(?1) b WHERE ${matched}) AS score
  FROM documents d WHERE d.snapshot_id=?2 AND (?3='all' OR d.kind=?3)
  ${quarantine?"AND d.kind<>'ordinance'":''}
  ${fts?'AND d.rowid IN (SELECT rowid FROM document_fts WHERE document_fts MATCH ?6)':''}
  AND EXISTS(SELECT 1 FROM json_each(?1) b WHERE ${matched})
  ORDER BY score DESC, CASE WHEN d.section LIKE '附則%' THEN 1 ELSE 0 END,
  CASE d.kind WHEN 'ordinance' THEN 0 WHEN 'standard' THEN 1 WHEN 'detail' THEN 2 WHEN 'inspection' THEN 3 ELSE 4 END, d.id
  LIMIT ?4 OFFSET ?5`;
  return {sql,params};
}
function snippet(body, terms) {
  // The normalized index determines matching. Find an original substring for preview
  // without per-character normalization on the limited Workers CPU budget.
  body=String(body||'').replace(/\s+/gu,' ').trim();
  const lower=body.toLowerCase();
  let index=Infinity;
  for(const term of terms) {
    const position=lower.indexOf(term);
    if(position>=0) index=Math.min(index,position);
  }
  const start=Number.isFinite(index)?Math.max(0,index-70):0;
  const end=Math.min(body.length,start+260);
  return (start?'…':'')+body.slice(start,end)+(end<body.length?'…':'');
}
// Heading-based related materials, not a legal cross-reference or applicability determination.
// Fetch only a bounded set of candidates; verify the actual displayed heading before linking.
async function relatedDocuments(db,doc,snap,quarantine){
  const topic=relatedTopic(displayTitle(doc));if(!topic)return {topic:null,documents:[]};
  const key=normalize(topic), fts=[...key].length>=3;
  const sql=`SELECT id,kind,source_name,ref,title,substr(body,1,900) AS body,source_url,section
  FROM documents WHERE snapshot_id=?1 AND kind<>?2 AND kind IN ('ordinance','standard','detail','inspection')
  AND (section IS NULL OR section NOT LIKE '附則%') ${quarantine?"AND kind<>'ordinance'":''}
  ${fts?'AND rowid IN (SELECT rowid FROM document_fts WHERE document_fts MATCH ?4)':''}
  AND (instr(search_title,?3)>0 OR instr(substr(search_text,1,240),?3)>0)
  ORDER BY CASE kind WHEN 'ordinance' THEN 0 WHEN 'standard' THEN 1 WHEN 'detail' THEN 2 ELSE 3 END,id LIMIT 80`;
  const params=[snap,doc.kind,key];if(fts)params.push('"'+key.replaceAll('"','""')+'"');
  const found=await db.prepare(sql).bind(...params).all();
  const counts={},documents=[];
  for(const row of found.results||[]){
    const title=displayTitle(row);
    if(relatedTopic(title)!==topic||(counts[row.kind]||0)>=3)continue;
    counts[row.kind]=(counts[row.kind]||0)+1;
    const {body,...record}=row;documents.push({...record,title});
  }
  return {topic,documents};
}
function response(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff'
  }});
}
async function snapshot(db) {
  return db.prepare('SELECT s.* FROM snapshots s JOIN active_snapshot a ON a.snapshot_id=s.id WHERE a.singleton=1').first();
}
const publicMeta=s=>({snapshot:s.id,searchVersion:'2.0',dictionary:dictionaryStats,documents:s.document_count,searchableDocuments:isQuarantined(s)?(s.id===LEGACY_SNAPSHOT?257:null):s.document_count,excludedKinds:(isQuarantined(s)||JSON.parse(s.warnings_json).some(w=>w.includes('旧データ')&&w.includes('329M50000002023')))?['ordinance']:[],lawDate:s.law_date,pdfDate:s.pdf_date,warnings:[...(isQuarantined(s)?['旧省令データは地方税法施行規則の混入が判明したため検索・詳細から除外しています。公式資料で確認してください。']:[]),...JSON.parse(s.warnings_json)]});
export async function handleApi(request,env) {
  const u=new URL(request.url);
  if(request.method!=='GET') return response({error:'GETのみ対応しています。'},405);
  const route=u.pathname.replace(/\/$/,'');
  if(!['/api/health','/api/search','/api/document'].includes(route)) return response({error:'Not found'},404);
  if(!env.DB) return response({error:'D1バインディング DB が未設定です。',code:'DB_NOT_BOUND'},503);
  try {
    const s=await snapshot(env.DB);
    if(!s) return response({error:'検索データがまだ投入されていません。',code:'NO_DATA'},503);
    if(route==='/api/health') return response({ok:true,...publicMeta(s)});
    if(route==='/api/document') {
      const id=u.searchParams.get('id')||'';
      const requestedSnapshot=u.searchParams.get('snapshot')||s.id;
      if(id.length>250||!id||!/^[a-f0-9]{20}$/.test(requestedSnapshot)) return response({error:'IDが無効です。'},400);
      const requestedMeta=requestedSnapshot===s.id?s:await env.DB.prepare('SELECT * FROM snapshots WHERE id=?').bind(requestedSnapshot).first();
      if(!requestedMeta)return response({error:'資料が見つかりません。'},404);
      const doc=await env.DB.prepare('SELECT id,kind,source_name,ref,title,body,source_url,source_date,section,note FROM documents WHERE snapshot_id=? AND id=?').bind(requestedSnapshot,id).first();
      if(doc&&doc.kind==='ordinance'&&isQuarantined(requestedMeta))return response({error:'誤った旧省令データのため公開対象外です。'},404);
      if(!doc)return response({error:'資料が見つかりません。'},404);
      let related={topic:relatedTopic(displayTitle(doc)),documents:[]};
      try{related=await relatedDocuments(env.DB,doc,requestedSnapshot,isQuarantined(requestedMeta));}
      catch(err){console.warn('related materials unavailable',err?.message);}
      return response({document:{...doc,title:displayTitle(doc)},snapshot:requestedSnapshot,related});
    }
    const mode=u.searchParams.get('mode')||'related';
    if(!['related','exact'].includes(mode))return response({error:'検索モードが無効です。'},400);
    let parsed;
    try {parsed=parseQuery(u.searchParams.get('q')||'',JSON.parse(s.synonyms_json),mode);}
    catch(e) {return response({error:e.message},400);}
    let kind=u.searchParams.get('type')||'all';
    if(parsed.sourceKind){
      if(kind!=='all'&&kind!==parsed.sourceKind)return response({error:'検索語の資料指定と絞り込みが異なります。資料の種類を「すべて」に変更してください。'},400);
      kind=parsed.sourceKind;
    }
    const page=Number(u.searchParams.get('page')||'1');
    if(!KINDS.has(kind)||!Number.isInteger(page)||page<1||page>100) return response({error:'分類またはページ番号が無効です。'},400);
    const size=20;
    const {sql,params}=querySql(parsed.groups,kind,page,size,s.id,isQuarantined(s),parsed.weights);
    const t=Date.now();
    const result=await env.DB.prepare(sql).bind(...params).all();
    const rows=result.results||[];
    const results=rows.slice(0,size).map(({body,...r})=>({...r,title:displayTitle({...r,body}),snippet:snippet(body,parsed.terms)}));
    return response({results,page,hasMore:rows.length>size,interpreted:parsed.interpreted,expanded:parsed.expanded,terms:parsed.terms,topics:parsed.topics,intents:parsed.intents,suggestions:mode==='related'&&!rows.length&&page===1?suggest(u.searchParams.get('q')||'',JSON.parse(s.synonyms_json)):[],searchVersion:'2.0',mode,
      ...publicMeta(s),elapsedMs:Date.now()-t});
  } catch(err) {
    console.error('search API error', err?.message);
    return response({error:'検索DBに接続できません。公式資料をご確認いただくか、時間をおいてお試しください。',code:'DB_UNAVAILABLE'},503);
  }
}
