// Search vocabulary only. These are retrieval hints, NOT legal equivalences.
export const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const entry=(title, aliases, related='')=>({title,aliases:aliases.split('|').filter(Boolean),related:related.split('|').filter(Boolean)});
// Direct aliases and weaker related topics are deliberately separated; no transitive expansion.
const CONCEPTS=[
entry('前照灯','前照灯等|ヘッドライト|ヘッドランプ|ヘッドランプユニット|ヘッドライトユニット|前照燈','走行用前照灯|すれ違い用前照灯'),
entry('走行用前照灯','ハイビーム|ハイビームランプ|遠目|上向きライト|走行用ヘッドライト','前照灯'),
entry('すれ違い用前照灯','ロービーム|ロービームランプ|近目|下向きライト|すれ違い用ヘッドライト','前照灯'),
entry('前部霧灯','フロントフォグ|フロントフォグランプ|前フォグ|前霧灯','霧灯'),
entry('後部霧灯','リアフォグ|リアフォグランプ|リヤフォグ|バックフォグ|後ろフォグ','霧灯'),
entry('霧灯','フォグ|フォグランプ|フォグライト|フォグ灯|霧ランプ','前部霧灯|後部霧灯'),
entry('方向指示器','ウインカー|ウィンカー|方向指示灯|ターンシグナル|方向指示ランプ|シーケンシャルウインカー|流れるウインカー|流れるウィンカー','補助方向指示器'),
entry('補助方向指示器','サイドウインカー|ミラーウインカー|サイドターンランプ|補助ウインカー','方向指示器'),
entry('非常点滅表示灯','ハザード|ハザードランプ|ハザードライト|非常点滅灯','方向指示器'),
entry('車幅灯','ポジションランプ|ポジションライト|スモールランプ|スモールライト|クリアランスランプ|車幅ランプ'),
entry('昼間走行灯','デイライト|デイタイムランニングライト|drl|デイランプ|昼間点灯'),
entry('尾灯','テールランプ|テールライト|テール灯|尾燈|リアテールランプ'),
entry('制動灯','ブレーキランプ|ブレーキライト|ストップランプ|ストップライト|制動ランプ'),
entry('補助制動灯','ハイマウントストップランプ|ハイマウント|ハイマウントブレーキランプ|補助ブレーキランプ','制動灯'),
entry('後退灯','バックランプ|バックライト|リバースランプ|リバースライト|後退ランプ'),
entry('番号灯','ナンバー灯|ナンバーランプ|ナンバーライト|ライセンスランプ|ライセンスプレートランプ|ナンバープレート灯'),
entry('側方灯','サイドマーカー|サイドマーカーランプ|側面マーカー|サイドランプ'),
entry('後部反射器','リアリフレクター|リヤリフレクター|後部反射板|リフレクター','反射器'),
entry('前部反射器','フロントリフレクター|前部反射板|前反射器','反射器'),
entry('反射器','反射板|反射材|リフレクタ','前部反射器|後部反射器'),
entry('その他の灯火等の制限','アンダーネオン|アンダーled|アンダーライト|イルミネーション|装飾灯|追加灯火','灯火'),
entry('光度','明るさ|光量|カンデラ|cd|照度','前照灯'),
entry('照射方向','光軸|光軸調整|照射方向調整|ヘッドライト光軸','前照灯'),
entry('配光','カットライン|カットオフライン|エルボー点|配光パターン','前照灯'),
entry('前照灯照射方向調整装置','オートレベリング|オートレベライザー|ヘッドライトレベライザー|光軸レベライザー','照射方向'),
entry('灯光の色','灯色|色温度|ケルビン|発光色','灯火|色'),
entry('発光ダイオード','led|ledバルブ|led球|ledランプ','灯火'),
entry('最低地上高','地上高|最低離地高|ローダウン|シャコタン|車高短|地面との間隔|最低地上高不足','地面との間げき'),
entry('長さ、幅及び高さ','全長|全幅|全高|車体寸法|車両寸法|車両の高さ|車幅','車高|最低地上高'),
entry('車高','車高変更|リフトアップ|車高アップ','最低地上高|車両の高さ|全高|長さ、幅及び高さ'),
entry('突出','はみ出し|突出量|ハミ出し|はみだし|はみ出る|外側突出','車体'),
entry('車輪','タイヤ|ホイール|車輪部品|タイヤホイール','走行装置|空気入ゴムタイヤ|接地部'),
entry('車輪の突出','ハミタイ|はみタイ|タイヤはみ出し|タイヤのはみ出し|タイヤ突出|ホイール突出|ホイールはみ出し','車枠及び車体|車輪|突出'),
entry('空気入ゴムタイヤ','空気タイヤ|エアタイヤ|ゴムタイヤ|タイヤ本体','車輪'),
entry('溝の深さ','タイヤ溝|残り溝|残溝|スリップサイン|溝深さ|タイヤの溝','接地部|車輪'),
entry('速度計','スピードメーター|スピードメータ|車速計|速度メーター|メーター誤差','走行装置|車輪'),
entry('走行距離計','オドメーター|オドメータ|積算距離計|距離メーター'),
entry('制動装置','ブレーキ|主ブレーキ|フットブレーキ|常用ブレーキ|フット制動|制動機','主制動装置'),
entry('駐車制動装置','サイドブレーキ|パーキングブレーキ|ハンドブレーキ|駐車ブレーキ|電動パーキングブレーキ','制動装置'),
entry('制動力','ブレーキ力|ブレーキ効き|制動力不足|ブレーキの効き','制動装置'),
entry('ブレーキパッド','ブレーキシュー|パッド|ブレーキライニング|摩擦材','制動装置|ライニング'),
entry('制動液','ブレーキ液|ブレーキフルード|ブレーキオイル','制動装置'),
entry('アンチロックブレーキ','abs|abs装置|アンチロックブレーキシステム','アンチロック|制動装置'),
entry('横滑り防止装置','esc|esp|vsc|vsa|横すべり防止装置|横滑り防止','車両安定性'),
entry('緩衝装置','サスペンション|ショックアブソーバー|ショック|ダンパー|ショックアブソーバ','懸架装置'),
entry('懸架装置','スプリング|コイルスプリング|リーフスプリング|サス|バネ','緩衝装置'),
entry('車高調整装置','車高調|車高調整式サスペンション|エアサス|エアサスペンション|ハイトコントロール','緩衝装置|最低地上高'),
entry('操縦装置','ハンドル|ステアリング|ステアリングホイール|操縦系','かじ取装置'),
entry('かじ取装置','かじ取り装置|操舵装置|ステアリング機構|ステアリングラック','操縦装置'),
entry('動力操縦装置','パワステ|パワーステアリング|電動パワステ|eps','かじ取装置'),
entry('騒音防止装置','マフラー|サイレンサー|消音器|純正マフラー|社外マフラー|直管マフラー|排気音','騒音|排気管'),
entry('排気管','エキゾースト|エキゾーストパイプ|排気パイプ|テールパイプ|排気系','騒音防止装置'),
entry('騒音','ノイズ|車外騒音|排気騒音|音量|デシベル|db','騒音防止装置'),
entry('排出ガス','排ガス|排気ガス|廃ガス|エミッション|黒煙','発散防止装置'),
entry('触媒装置','触媒|三元触媒|キャタライザー|キャタリスト|触媒コンバーター','排出ガス'),
entry('原動機','エンジン|モーター|電動機|原動機型式|エンジン型式'),
entry('動力伝達装置','ミッション|トランスミッション|ギアボックス|変速機|駆動系'),
entry('燃料装置','燃料タンク|ガソリンタンク|フューエルタンク|燃料系統|燃料配管'),
entry('過給機','ターボ|タービン|ターボチャージャー|スーパーチャージャー'),
entry('蓄電池','バッテリー|バッテリ|電池|車載バッテリー|鉛蓄電池'),
entry('電気装置','電装|電装品|配線|電気配線|ハーネス'),
entry('窓ガラス','ウインドウ|ウィンドウ|ウインドガラス|ガラス'),
entry('前面ガラス','フロントガラス|風防ガラス|フロントウインドウ|フロントウィンドウ','窓ガラス'),
entry('側面ガラス','サイドガラス|サイドウインドウ|ドアガラス','窓ガラス'),
entry('可視光線透過率','透過率|光透過率|ガラス透過率|スモークフィルム|カーフィルム|スモーク|ウインドウフィルム','窓ガラス'),
entry('窓ふき器','ワイパー|ウインドウワイパー|フロントワイパー|ウィンドウワイパー','窓ふき器等'),
entry('洗浄液噴射装置','ウォッシャー|ウオッシャー|ウォッシャー液|ウォッシャーノズル','窓ふき器'),
entry('後写鏡','バックミラー|ルームミラー|インナーミラー|サイドミラー|ドアミラー|リヤビューミラー'),
entry('後方等確認装置','バックカメラ|リアカメラ|リヤビューカメラ|リアビューカメラ|バックモニター','後写鏡'),
entry('警音器','ホーン|クラクション|警笛|エアホーン'),
entry('非常信号用具','発炎筒|発煙筒|非常信号灯|led発炎筒|非常用信号灯'),
entry('停止表示器材','三角表示板|三角停止板|停止表示板|停止表示灯|三角反射板'),
entry('座席','シート|運転席|助手席|後部座席|リアシート'),
entry('座席ベルト','シートベルト|安全ベルト|シートベルト装置|シートベルト警告'),
entry('頭部後傾抑止装置','ヘッドレスト|ヘッドレスト装置|頭部拘束装置'),
entry('年少者用補助乗車装置','チャイルドシート|ジュニアシート|幼児用座席','拘束装置'),
entry('チャイルドシート固定装置','isofix|アイソフィックス|isofixアンカー|チャイルドシートアンカー','年少者用補助乗車装置'),
entry('エアバッグ','エアバック|srs|補助拘束装置|サイドエアバッグ'),
entry('乗降口','ドア|出入口|スライドドア|乗降ドア'),
entry('施錠装置','ドアロック|扉施錠|ドア施錠|ロック機構','乗降口'),
entry('車枠及び車体','車体|ボディ|ボディー|ボディ加工|オーバーフェンダー|フェンダー|エアロ|エアロパーツ','車輪の突出'),
entry('車枠','フレーム|シャシー|シャーシ|ラダーフレーム'),
entry('連結装置','ヒッチ|ヒッチメンバー|トレーラーヒッチ|カプラー|けん引装置'),
entry('巻込防止装置','巻き込み防止装置|サイドガード|巻き込み防止柵'),
entry('突入防止装置','アンダーランプロテクター|アンダーラン防止|突入防止柵'),
entry('物品積載装置','荷台|キャリア|ルーフキャリア|積載装置|荷物台'),
entry('乗車定員','定員|乗員数|最大乗員数|乗車人数'),
entry('最大積載量','積載量|荷重|ペイロード|最大積載'),
entry('車両総重量','総重量|gvw|総車両重量'),
entry('車両重量','車重|自重|空車重量'),
entry('軸重','車軸荷重|アクスル荷重|前軸重|後軸重'),
entry('軸距','ホイールベース|軸間距離'),
entry('輪距','トレッド|ホイールトレッド'),
entry('最小回転半径','旋回半径|小回り|回転半径'),
entry('運行記録計','タコグラフ|デジタコ|デジタルタコグラフ|運行記録装置'),
entry('速度抑制装置','スピードリミッター|速度リミッター|速度制限装置'),
entry('衝突被害軽減制動制御装置','自動ブレーキ|衝突軽減ブレーキ|aeb|自動緊急ブレーキ'),
entry('車線逸脱警報装置','車線逸脱警報|ldw|レーンデパーチャーワーニング'),
entry('取付高さ','取り付け高さ|取付け高さ|装着高さ|高さ','取付位置|取付け位置|取り付け位置'),
entry('取付位置','取り付け位置|取付け位置|装着位置','取付高さ|取付け高さ|取り付け高さ'),
entry('点滅','点滅回数|点滅周期|点滅速度|フラッシュ|ハイフラ','点滅表示'),
entry('警報装置','警告灯|警告ランプ|ウォーニングランプ','警報'),
];
const map=new Map();
for(const c of CONCEPTS) for(const a of [c.title,...c.aliases]){
  const key=normalize(a); if(!map.has(key))map.set(key,[]);map.get(key).push(c);
}
export const dictionaryStats={concepts:CONCEPTS.length,words:map.size};
export function vocabulary(legacy){
  const lookup=new Map(map);
  // Keep existing coverage for unfamiliar vocabulary; never let a legacy grouping
  // override curated concepts, or expand through another concept's alias.
  for(const [title,aliases] of Object.entries(legacy||{})){
    if(!Array.isArray(aliases))continue;
    const group={title,aliases,related:[]};
    for(const term of [title,...aliases]){
      const key=normalize(term);if(key&&!lookup.has(key))lookup.set(key,[group]);
    }
  }
  return lookup;
}
const intentPatterns=[
  ['寸法・数値','(?:何センチ|何cm|何ミリ|何mm|何メートル|何m|何度|何db|何パーセント|何%|何カンデラ|いくつ|どれくらい|どのくらい|何個|何回)'],
  ['適合条件','(?:車検に通る|車検に受かる|車検は通る|車検通る|車検ok|車検対応|車検|適合する|違法になる|違法|合法|保安基準適合|大丈夫)'],
  ['基準・要件','(?:基準|規定|条件|規制|要件|ルール|制限)'],
  ['検査方法','(?:検査方法|測定方法|測り方|測定位置|検査の仕方|検査手順)']
];
export function stripQuestion(raw){
  let s=raw.trim().replace(/[?？。！!]+$/gu,'').trim();
  const intents=[];
  for(let i=0;i<4;i++){
    let before=s;
    // Only remove a recognized conversational ending, not material numbers/units,
    // negation, a section number, or a term inside a query.
    s=s.replace(/(?:を)?(?:教えてください|教えて|知りたい|確認したい|調べたい|について)$/u,'')
      .replace(/(?:なのですか|なんですか|でしょうか|ですか|ますか|なのか|のか|です|かな)$/u,'');
    for(const [intent,pattern] of intentPatterns){
      const re=new RegExp('(?:は|が|の|について|で)?'+pattern+'(?:必要|以上|以下|まで|から|必要か|か|なの|の)?$','iu');
      if(re.test(s)){let next=s.replace(re,'').trim().replace(/[はがのをで]$/u,'');if(next){s=next;intents.push(intent);break}}
    }
    if(s===before)break;
  }
  return {text:s||raw,intents:[...new Set(intents)]};
}
const connectors=/^(?:について|における|に関する|および|及び|の|は|が|を|と|で|に)(?=.)/u;
export function tokenize(text,lookup){
  // Match longest known terms at a boundary, preserving unknown fragments, numerals,
  // conjunctions and literal section references rather than silently discarding them.
  const known=[...lookup.keys()].filter(k=>k.length>=2).sort((a,b)=>b.length-a.length);
  const words=[];
  for(const chunk of text.trim().split(/\s+/u)){
    let rest=normalize(chunk);
    if(['ハミタイ','はみタイ','タイヤはみ出し','タイヤのはみ出し','タイヤ突出','ホイール突出','ホイールはみ出し','車輪の突出'].map(normalize).includes(rest)){
      words.push('車輪','突出');continue;
    }
    while(rest){
      const key=known.find(k=>rest.startsWith(k));
      if(!key){words.push(rest);break}
      let tail=rest.slice(key.length);
      if(tail){
        const separated=tail.replace(connectors,'');
        if(separated===tail&&!known.some(k=>tail.startsWith(k))&&!/^\d/u.test(tail)){
          words.push(rest);break;
        }
        tail=separated;
      }
      words.push(key);rest=tail;
    }
  }
  return words;
}
export function alternatives(word,lookup){
  const ref=/^第?(\d+)条((?:の\d+)*)$/.exec(word);
  if(ref){
    const sub=ref[2].split('の').filter(Boolean).map(Number);
    const canonical='第'+Number(ref[1])+'条'+sub.map(n=>'の'+n).join('');
    const suffix=String(Number(ref[1])).padStart(3,'0')+sub.map(n=>'-'+n).join('');
    // S and H are separate numbering systems, not a legal link.
    return {terms:[canonical,'h'+suffix,'s'+suffix],weights:[100,95,65],topic:null,reference:true};
  }
  const concepts=lookup.get(word)||[];
  const weighted=new Map([[word,100]]);
  function add(value,w){const key=normalize(value);if(key)weighted.set(key,Math.max(weighted.get(key)||0,w))}
  for(const c of concepts){add(c.title,95);for(const a of c.aliases)add(a,80);for(const a of c.related)add(a,35)}
  const top=[...weighted.entries()].sort((a,b)=>b[1]-a[1]).slice(0,16);
  return {terms:top.map(x=>x[0]),weights:top.map(x=>x[1]),topic:concepts[0]?.title||null,reference:false};
}
export function relatedTopic(title){
  // Only propose a heading-derived subject, not equivalence of any article/notice numbers.
  const clean=normalize(title).replace(/[（）()]/gu,'').replace(/^自動車の/u,'');
  return CONCEPTS.filter(c=>clean===normalize(c.title)||clean===normalize(c.title)+'等'||c.aliases.some(a=>clean===normalize(a))).map(c=>c.title)[0]||null;
}

// Suggest an edit only after zero results. Never silently rewrite the query.
function distance(a,b){
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(previous[j]+1,next[j-1]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    previous=next;
  }return previous[b.length];
}
export function suggest(raw,legacy){
  const q=normalize(raw);if(q.length<4||q.length>18||/[0-9]|\s|第.*条|[?？]/u.test(raw))return [];
  const lookup=vocabulary(legacy);if(lookup.has(q))return [];
  const matches=[];
  for(const k of map.keys()){
    if(Math.abs(q.length-k.length)>1||k.length<4)continue;
    if(distance([...q],[...k])===1)matches.push(k);
  }
  return [...new Set(matches)].sort((a,b)=>a.localeCompare(b,'ja')).slice(0,3);
}
