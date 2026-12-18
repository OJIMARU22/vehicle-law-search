const KINDS = new Set(['all','law','ordinance','standard','detail','appendix','other']);
const MAX_QUERY = 100;
export const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const extra = {
  '最低地上高':['車高','ローダウン','最低地上高'],
  '消音器':['マフラー','サイレンサー'],
  '取付位置':['取り付け位置','取付け位置','取り付け高さ','取付高さ']
};
export function parseQuery(raw, synonyms) {
  const input = raw.normalize('NFKC').trim();
  if (!input || input.length > MAX_QUERY) throw new Error('検索語は1〜100文字で入力してください。');
  const aliasMap = new Map();
  for (const [key, values] of [...Object.entries(synonyms),...Object.entries(extra)]) {
    if (!Array.isArray(values)) continue;
    const terms = [key,...values].map(normalize).filter(Boolean);
    for (const term of terms) {
      const existing = aliasMap.get(term) || new Set();
      for (const alt of terms) existing.add(alt);
      aliasMap.set(term,existing);
    }
  }
  // Only known natural-language patterns are simplified; unsupported questions remain literal.
  const alternatives = input.split(/\s+OR\s+/i);
  if (alternatives.length > 4) throw new Error('ORのグループは4つまでです。');
  const interpreted = [];
  const groups = alternatives.map(part => {
    let phrase = part.trim().replace(/\s+AND\s+/gi,' ');
    const old = phrase;
    phrase = phrase.replace(/(?:は|が)?(?:何センチ|何cm|何ミリ|何mm)(?:必要(?:ですか)?|ですか)?[?？。]*$/i,'')
      .replace(/(?:を下げても|を変えても)?車検に通る(?:の)?[?？。]*$/,'').trim()
      .replace(/[?？。]+$/g,'');
    // Split Japanese possessive after a recognized equipment term: "ヘッドライトの高さ".
    const known = [...aliasMap.keys()].sort((a,b)=>b.length-a.length);
    const n = phrase.normalize('NFKC').toLowerCase();
    for (const a of known) {
      if (n.startsWith(a+'の') && n.length > a.length+1) {
        phrase = phrase.slice(0,a.length)+' '+phrase.slice(a.length+1); break;
      }
    }
    if (old!==phrase) interpreted.push(phrase);
    const words = phrase.split(/\s+/).map(normalize).filter(Boolean);
    if (!words.length || words.length>6) throw new Error('各グループは1〜6語で入力してください。');
    return words.map(word=>[...new Set([word,...(aliasMap.get(word)||[])])].slice(0,16));
  });
  if (groups.flat(2).length>100) throw new Error('検索語を減らしてください。');
  return {groups, interpreted, terms:[...new Set(groups.flat(2))]};
}

export function ftsCandidate(groups) {
  // Trigram cannot match 1–2 character tokens. Only use it if every OR branch
  // has at least one AND group that can be safely narrowed without losing matches.
  const branches=groups.map(branch => branch.filter(alts=>alts.every(t=>[...t].length>=3))
    .map(alts=>'('+alts.map(t=>'"'+t.replaceAll('"','""')+'"').join(' OR ')+')'));
  if(branches.some(b=>!b.length)) return null;
  return branches.map(b=>'('+b.join(' AND ')+')').join(' OR ');
}
export function querySql(groups, kind, page, size, snapshot) {
  const fts=ftsCandidate(groups);
  const params=[JSON.stringify(groups), snapshot, kind, size+1, (page-1)*size];
  if(fts) params.push(fts);
  // Exact AND within an OR branch; Unicode-normalized substring matching preserves short Japanese terms.
  const sql=`SELECT d.id,d.kind,d.source_name,d.ref,d.title,d.body,d.source_url,d.source_date,d.section,d.note,
  (SELECT MAX((SELECT SUM(
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_title,t.value)>0)
        THEN 100 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_keywords,t.value)>0)
        THEN 30 ELSE 0 END +
      CASE WHEN EXISTS(SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,t.value)>0)
        THEN 10 ELSE 0 END
    ) FROM json_each(b.value) g)) FROM json_each(?1) b) AS score
  FROM documents d WHERE d.snapshot_id=?2 AND (?3='all' OR d.kind=?3)
  ${fts?'AND d.rowid IN (SELECT rowid FROM document_fts WHERE document_fts MATCH ?6)':''}
  AND EXISTS(SELECT 1 FROM json_each(?1) b WHERE NOT EXISTS(
    SELECT 1 FROM json_each(b.value) g WHERE NOT EXISTS(
      SELECT 1 FROM json_each(g.value) t WHERE instr(d.search_text,t.value)>0
    )))
  ORDER BY score DESC, CASE d.kind WHEN 'ordinance' THEN 0 WHEN 'standard' THEN 1 WHEN 'detail' THEN 2 ELSE 3 END, d.id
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
const publicMeta=s=>({snapshot:s.id,documents:s.document_count,lawDate:s.law_date,pdfDate:s.pdf_date,warnings:JSON.parse(s.warnings_json)});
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
      const doc=await env.DB.prepare('SELECT id,kind,source_name,ref,title,body,source_url,source_date,section,note FROM documents WHERE snapshot_id=? AND id=?').bind(requestedSnapshot,id).first();
      return doc?response({document:doc,snapshot:requestedSnapshot}):response({error:'資料が見つかりません。'},404);
    }
    let parsed;
    try {parsed=parseQuery(u.searchParams.get('q')||'',JSON.parse(s.synonyms_json));}
    catch(e) {return response({error:e.message},400);}
    const kind=u.searchParams.get('type')||'all';
    const page=Number(u.searchParams.get('page')||'1');
    if(!KINDS.has(kind)||!Number.isInteger(page)||page<1||page>100) return response({error:'分類またはページ番号が無効です。'},400);
    const size=20;
    const {sql,params}=querySql(parsed.groups,kind,page,size,s.id);
    const t=Date.now();
    const result=await env.DB.prepare(sql).bind(...params).all();
    const rows=result.results||[];
    const results=rows.slice(0,size).map(({body,...r})=>({...r,snippet:snippet(body,parsed.terms)}));
    return response({results,page,hasMore:rows.length>size,interpreted:parsed.interpreted,terms:parsed.terms,
      ...publicMeta(s),elapsedMs:Date.now()-t});
  } catch(err) {
    console.error('search API error', err?.message);
    return response({error:'検索DBに接続できません。旧サイトをご利用いただくか、時間をおいてお試しください。',code:'DB_UNAVAILABLE'},503);
  }
}
