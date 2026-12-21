# 動的検索プレビューのセットアップ（無料枠）
現在の GitHub Pages は変更せず、Cloudflare Pages の Preview 環境で確認する。Workers 単体の Git 連携を選んだ場合は、ここでは Pages を別プロジェクトとして作成する。

## 1. Cloudflare Pages（Git連携）
1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → Workers & Pages。
2. Pages プロジェクトが既にあれば選択。なければ Create application → Pages → GitHub の OJIMARU22/vehicle-law-search を選択。
3. Build settings: Framework preset **None**、Production branch **main**、Root directory は空欄（リポジトリルート）、Build command **exit 0**、Build output directory **docs**。Preview deployments を有効にし、feature/dynamic-search-foundation を対象にする。
4. Deployments に preview が表示される。既存 main は変更不要。新画面は preview URL の /dynamic.html。API は /api/health。初回は D1 未設定で 503 が正常。
5. Pages と Functions は同一オリジン。Static へのリクエストは docs/_routes.json により Functions を呼ばない設定。

## 2. Preview 専用 D1 データベース
1. Dashboard → Storage & databases → D1 → Create database。
2. 名前 **vehicle-law-search-preview**。Free のままにする。
3. Pages プロジェクト → Settings → Bindings → Preview → Add → D1 database → Variable name **DB**、Database **vehicle-law-search-preview**。
4. 保存して preview デプロイを再実行。Production 環境にはまだ binding を作らない。

## 3. 初回のデータ投入（PC）
GitHub と Cloudflare の権限を持つ本人が実行。秘密鍵、APIトークン、パスワードをチャットに送らない。Node.js 24 と Python 3、Git が必要。

    git clone -b feature/dynamic-search-foundation https://github.com/OJIMARU22/vehicle-law-search.git
    cd vehicle-law-search
    python3 scripts/seed.py --out seed.sql
    npx wrangler@4 login
    npx wrangler@4 d1 execute vehicle-law-search-preview --remote --file=seed.sql
    npx wrangler@4 d1 execute vehicle-law-search-preview --remote --command="SELECT s.id,s.document_count FROM snapshots s JOIN active_snapshot a ON a.snapshot_id=s.id"

修正後の初回データは 257 件（法令 7 件、PDF 250 件）。旧 1,410 件の投入済み環境は API で誤った省令 1,153 件を除外するため、直ちに再投入する必要はない。最後の SELECT が 1 行返ることを確認。別のアカウント・本番 DB に投入しないこと。大量ファイルは D1 ダッシュボードのコンソールへ貼らず CLI を使用する。GitHub Actions の d1-seed artifact から seed.sql を取得してもよい。

## 3b. スマートフォンから GitHub Actions で初回投入
- Cloudflare Dashboard の API Tokens でカスタムトークンを作成。権限は Account > D1 > Edit、自分の Cloudflare アカウントのみ、短い有効期限を設定。他の権限は追加しない。
- GitHub のリポジトリ Settings > Secrets and variables > Actions > New repository secret で `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を登録する。値をチャット、ソース、コミット、Issueに貼らない。
- `Seed preview D1` は、開発ブランチに明示的な `[seed-official-preview]` コミットを入れた時だけ起動（default branchに含まれる場合は手動実行も可）。本番ブランチや他のDBに投入しない。秘密情報が未設定ならエラーで中止。
- 投入後に Active Snapshot の件数とプレビュー /api/health を確認。初回投入だけならトークンをCloudflare側で失効させ、GitHub Secretsから削除するのがおすすめ。

初回投入の承認後は開発ブランチの Actions 実行結果（Import only preview database の SELECT）を確認し、成功後にプレビューの動作確認へ進む。

## 3c. 公式法令のプレビュー置換
検証済みの公式XMLを使い、本文・附則条文を抽出して従来PDFと結合する。`scripts/verify_egov.py` が法令ID・本文数・主要条文・候補と保存XMLの一致を検証する。CIで検索テストと仮登録/切替テストを実施。D1は新スナップショットを仮登録し、件数・索引・法令IDを確認してから有効版を切り替える。本番には反映しない。明示実行のみで、定期の自動公開は行わない。旧スナップショットは保持される。公式XML・監査レポートは Actions artifact に保存。

## 4. 確認
- preview の /api/health が JSON で ok:true と document_count 相当の documents:1410（旧投入済み環境）または 257（旧データ修正投入）を返し、searchableDocuments:257 を確認する。公式置換後は公式候補＋PDFの合計を返し、省令タブが選択できることを確認。
- /dynamic.html を開いてヘッドライト、車高、マフラー、ブレーキを検索。種類を変更して絞り込み、詳細を開いて原典リンクを確認。
- 無料枠超過・障害時はエラーと公式 e-Gov へのリンクを表示。誤った旧検索への誘導は行わない。
- Cloudflare Dashboard で Workers/D1 の利用量（特に rows read / written）を確認する。

## 5. e-Gov 取得チェック
scripts/check_egov.py は公式 e-Gov 法令 API v1 の現行 XML から法令 ID、本文・附則を抽出し、XML・候補 JSON・基準との差分レポートを生成する。既存 DB や GitHub Pages を書き換えない。
GitHub Actions の Dynamic search preview でテストおよび候補取得を実行する。schedule は main マージ後に毎日日本時間 05:23 頃に有効になる（GitHub の実行遅延あり）。候補は egov-review artifact。解析失敗時は公開データを維持。
API v2 の改正履歴・施行日、細目告示 / 別添 / NALTEC の最新取得と自動公開は別実装・安全性検証が必要。開発版では構造・主要条文・検索を検証してから明示的に投入する。図表・独立項の附則・別表・適用条件・改正履歴については原典照合を要し、正式公開はまだ行わない。

## 6. 現状の制約
- 既存 laws.json は道路運送車両法 7 条文と誤収録の 1,153 レコード。後者は検索・詳細および新規 seed から除外する。
- 旧データの法令ID 329M50000002023 は地方税法施行規則。正しい保安基準ID は 326M50000800067。ID の付け替えではなく公式 XML による置換と審査が必要。
- PDF は保安基準 75 件、細目告示 175 件、うち 21 件は元抽出本文が途中まで。別添本文は未収録。PDF URL と原典への対応は正式公開前に要照合。
- 検索は同義語・正規化・AND/OR・FTS5 trigram と短語の部分一致。自然文対応は限定的で、車検合否の判定はしない。
- 複数スナップショットを保持し、投入最後に件数チェックで有効版を切替。古いスナップショットの定期削除は未実装。容量を監視し、レビュー済みのものだけ投入する。
- Free は利用量制限がある。短い検索語ではテーブル走査になり得るため、Cloudflare実環境で D1 rows read、応答速度、利用量を測定する。
- Sources: [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/), [D1 bindings](https://developers.cloudflare.com/pages/functions/bindings/), [D1 import](https://developers.cloudflare.com/d1/best-practices/import-export-data/), [e-Gov API v1](https://laws.e-gov.go.jp/docs/law-data-basic/8529371-law-api-v1/), [e-Gov API v2](https://laws.e-gov.go.jp/api/2/swagger-ui/).
