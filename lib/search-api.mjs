const KINDS = new Set(['all','law','ordinance','standard','detail','appendix','inspection','other']);
const MAX_QUERY = 100;
export const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
// Curated search expansions, not legal equivalence or applicability judgments.
const extra = {
  'マフラー':['消音器','騒音防止装置','排気管','サイレンサー'],
  '消音器':['騒音防止装置','マフラー','サイレンサー'],
  '車高':['最低地上高','地上高','車両の高さ','全高'],
  'ローダウン':['最低地上高','地上高','車高'],
  '最低地上高':['地上高','最低離地高','ローダウン'],
  '高さ':['取付高さ','取付け高さ','取付位置','取り付け位置'],
  'はみ出し':['突出','突出量','外側'],
  'ハミタイ':['タイヤ','車輪','突出'],
  '光軸':['照射方向','照射方向調整装置'],
  '色':['灯光の色','灯色','色'],
  'スモーク':['可視光線透過率','光透過率'],
  'led':['発光ダイオード','LED'],
  'フォグランプ':['前部霧灯','後部霧灯','霧灯','フォグライト'],
  'ウィンカー':['方向指示器','ウインカー','方向指示灯'],
  'ブレーキパッド':['制動装置','摩擦材','ライニング'],
  '取付位置':['取り付け位置','取付け位置','取り付け高さ','取付高さ']
};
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
  const input = raw.normalize('NFKC').trim();
  if (!input || input.length > MAX_QUERY) throw new Error('検索語は1〜100文字で入力してください。');
  const aliasMap = new Map();
  for (const [key, values] of Object.entries(synonyms)) {
    if (!Array.isArray(values)) continue;
    const terms = [key,...values].map(normalize).filter(Boolean);
    for (const term of terms) {
      const existing = aliasMap.get(term) || new Set();
      for (const alt of terms) existing.add(alt);
      aliasMap.set(term,existing);
    }
  }
  for(const [key, values] of Object.entries(extra)) aliasMap.set(normalize(key),new Set(values.map(normalize)));
  const alternatives = input.split(/\s+OR\s+/i);
  if (alternatives.length > 4) throw new Error('ORのグループは4つまでです。');
  const interpreted = [], expanded=[];
  const groups = alternatives.map(part => {
    let phrase = part.trim().replace(/\s+AND\s+/gi,' ');
    const old = phrase;
    if(mode==='related'){
      phrase = phrase.replace(/(?:は|が)?(?:何センチ|何cm|何ミリ|何mm)(?:必要(?:ですか)?|ですか)?[?？。]*$/i,'')
        .replace(/(?:を下げても|を変えても|で)?車検に通る(?:の|か|んですか)?[?？。]*$/,'')
        .replace(/(?:は|が)?(?:基準は|基準を教えて|基準について|教えてください|ですか)[?？。]*$/,'')
        .trim().replace(/[?？。]+$/g,'');
      const known = [...aliasMap.keys()].sort((a,b)=>b.length-a.length);
      const n=phrase.toLowerCase();
      for(const a of known){
        if(n.startsWith(a)&&n.length>a.length){
          const rest=phrase.slice(a.length);
          if(/^(?:の|は|が|について)/.test(rest) || /^(?:高さ|色|取付|取り付け|明るさ|はみ出し|光軸|騒音|透過率)/.test(rest)){
            phrase=phrase.slice(0,a.length)+' '+rest.replace(/^(?:の|は|が|について)/,'');break;
          }
        }
      }
    }
    if (old!==phrase) interpreted.push(phrase);
    const words = phrase.split(/\s+/).map(normalize).filter(Boolean);
    if (!words.length || words.length>6) throw new Error('各グループは1〜6語で入力してください。');
    return words.map(word=>{
      const match=/^第?(\d+)条((?:の\d+)*)$/.exec(word);
      const sub=match?match[2].split('の').filter(Boolean).map(Number):[];
      const ref=match? '第'+Number(match[1])+'条'+sub.map(n=>'の'+n).join(''):null;
      const suffix=match?String(Number(match[1])).padStart(3,'0')+sub.map(n=>'-'+n).join(''):'';
      const terms=[...new Set([ref||word,...(match?['h'+suffix,'s'+suffix]:mode==='related'?(aliasMap.get(word)||[]):[])])].slice(0,16);
      if(terms.length>1)expanded.push({input:word,terms:terms.slice(1)});
      return terms;
    });
  });
  if (groups.flat(2).length>100) throw new Error('検索語を減らしてください。');
  return {groups, interpreted,expanded,terms:[...new Set(groups.flat(2))]};
}

export function ftsCandidate(groups) {
  // Trigram cannot match 1–2 character tokens. Only use it if every OR branch
  // has at least one AND group that can be safely narrowed without losing matches.
  const branches=groups.map(branch => branch.filter(alts=>alts.every(t=>[...t].length>=3))
    .map(alts=>'('+alts.map(t=>'"'+t.replaceAll('"','""')+'"').join(' OR ')+')'));
  if(branches.some(b=>!b.length)) return null;
  return branches.map(b=>'('+b.join(' AND ')+')').join(' OR ');
}
export function querySql(groups, kind, page, size, snapshot, quarantine=false) {
  const fts=ftsCandidate(groups);
  const params=[JSON.stringify(groups), snapshot, kind, size+1, (page-1)*size];
  if(fts) params.push(fts);
  // Exact AND within an OR branch; Unicode-normalized substring matching preserves short Japanese terms.
  const matched=`NOT EXISTS(SELECT 1 FROM json_each(b.value) g WHERE NOT EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,t.value)>0))`;
  const sql=`SELECT d.id,d.kind,d.source_name,d.ref,d.title,d.body,d.source_url,d.source_date,d.section,d.note,
  (SELECT MAX((SELECT SUM(
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_title,t.value)>0)
        THEN 180 ELSE 0 END +
      CASE WHEN instr(d.search_title,json_extract(g.value,'\$[0]'))>0 THEN 75 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(substr(d.search_text,1,220),t.value)>0) THEN 60 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE lower(d.ref)=t.value OR (d.kind='inspection' AND instr('、'||lower(d.ref)||'、','、'||t.value||'、')>0)) THEN 300 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_keywords,t.value)>0)
        THEN 25 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,t.value)>0)
        THEN 10 ELSE 0 END
    ) FROM json_each(b.value) g)) FROM json_each(?1) b WHERE ${matched}) AS score
  FROM documents d WHERE d.snapshot_id=?2 AND (?3='all' OR d.kind=?3)
  ${quarantine?"AND d.kind<>'ordinance'":''}
  ${fts?'AND d.rowid IN (SELECT rowid FROM document_fts WHERE document_fts MATCH ?6)':''}
  AND EXISTS(SELECT 1 FROM json_each(?1) b WHERE NOT EXISTS(
    SELECT 1 FROM json_each(b.value) g WHERE NOT EXISTS(
      SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,t.value)>0
    )))
  ORDER BY score DESC, CASE WHEN d.section LIKE '附則%' THEN 1 ELSE 0 END, CASE d.kind WHEN 'ordinance' THEN 0 WHEN 'standard' THEN 1 WHEN 'detail' THEN 2 ELSE 3 END, d.id
  LIMIT ?4 OFFSET ?5`;
  return {sql,params};
}
function snippet(body, terms) {
  // The normalized index determines matching. Find an original substring for preview
  // without per-character normalization on the limited Workers CPU budget.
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
function response(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff'
  }});
}
async function snapshot(db) {
  return db.prepare('SELECT s.* FROM snapshots s JOIN active_snapshot a ON a.snapshot_id=s.id WHERE a.singleton=1').first();
}
const publicMeta=s=>({snapshot:s.id,documents:s.document_count,searchableDocuments:isQuarantined(s)?(s.id===LEGACY_SNAPSHOT?257:null):s.document_count,excludedKinds:(isQuarantined(s)||JSON.parse(s.warnings_json).some(w=>w.includes('旧データ')&&w.includes('329M50000002023')))?['ordinance']:[],lawDate:s.law_date,pdfDate:s.pdf_date,warnings:[...(isQuarantined(s)?['旧省令データは地方税法施行規則の混入が判明したため検索・詳細から除外しています。公式資料で確認してください。']:[]),...JSON.parse(s.warnings_json)]});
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
      return doc?response({document:{...doc,title:displayTitle(doc)},snapshot:requestedSnapshot}):response({error:'資料が見つかりません。'},404);
    }
    const mode=u.searchParams.get('mode')||'related';
    if(!['related','exact'].includes(mode))return response({error:'検索モードが無効です。'},400);
    let parsed;
    try {parsed=parseQuery(u.searchParams.get('q')||'',JSON.parse(s.synonyms_json),mode);}
    catch(e) {return response({error:e.message},400);}
    const kind=u.searchParams.get('type')||'all';
    const page=Number(u.searchParams.get('page')||'1');
    if(!KINDS.has(kind)||!Number.isInteger(page)||page<1||page>100) return response({error:'分類またはページ番号が無効です。'},400);
    const size=20;
    const {sql,params}=querySql(parsed.groups,kind,page,size,s.id,isQuarantined(s));
    const t=Date.now();
    const result=await env.DB.prepare(sql).bind(...params).all();
    const rows=result.results||[];
    const results=rows.slice(0,size).map(({body,...r})=>({...r,title:displayTitle({...r,body}),snippet:snippet(body,parsed.terms)}));
    return response({results,page,hasMore:rows.length>size,interpreted:parsed.interpreted,expanded:parsed.expanded,terms:parsed.terms,mode,
      ...publicMeta(s),elapsedMs:Date.now()-t});
  } catch(err) {
    console.error('search API error', err?.message);
    return response({error:'検索DBに接続できません。公式資料をご確認いただくか、時間をおいてお試しください。',code:'DB_UNAVAILABLE'},503);
  }
}
