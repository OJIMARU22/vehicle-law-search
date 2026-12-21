# Cloudflare Pages / D1 運用

## 構成
- GitHub: OJIMARU22/vehicle-law-search、main が本番、feature/dynamic-search-foundation が開発。
- Pages: vehicle-law-search。Production branch main、Build command `exit 0`、Build output `docs`、Root directory 空欄。
- D1: DB バインディングを wrangler.toml で指定する。production と preview は異なるDBを使う。旧 Workers 単体アプリはこの構成の対象外。
- 公開画面は / と /dynamic.html、APIは /api/health, /api/search, /api/document。GitHub Pages旧入口はCloudflareへ転送する。

## 公式データ同期
`scripts/check_egov.py` がe-Gov現行法令XMLを取得し、法令ID・条文構造を検証。`scripts/verify_egov.py` で主要条文番号・タイトルとXMLとの一致を照合。`scripts/check_naltec.py` はNALTEC公式カタログの項目名・番号・PDF URLのみを確認し、PDF本文は取得・転載しない。e-Govは取得日、既存PDFは採録日を表示する。各資料の施行日・最新版保証ではない。

`Verified D1 data updates` が main で毎日05:23 JST頃に実行（GitHub Actionsの遅延あり）。公式法令とカタログを取得、検証、検索テストを実施し、内容が同じ場合は新しいスナップショットを作らない。異常な件数減少や検証失敗時は切り替えない。候補を別スナップショットに投入し、件数・インデックス・出典を確認後、アクティブポインタを切り替える。過去版は保持（容量監視が必要）。

## 設定
GitHub Settings > Secrets and variables > Actions に `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` を設定。Cloudflareトークンは対象アカウントのD1 Editのみ。期限切れ・失効時は更新処理が失敗し、従来データを保持する。期限前にローテーションし、秘密情報をチャット・ソース・ログに貼らない。新アカウントや有料プランへの変更は不要。無料枠のD1容量・rows read/written・Actions実行量を監視する。

## 手動操作
- preview の明示的な更新は開発ブランチでコミットメッセージ `[seed-official-preview]` または Actions の手動実行を使う。
- 本番データの準備は開発ブランチの明示的な `[prepare-production]` で分離DBを用意し投入を検証する。公開設定は別途 main へ反映する。
- main の手動実行は既存本番DBだけを更新し、previewは変更しない。
- GitHub Actionsの監査artifact・ステップ結果と公開 /api/health を確認。異常時は本番更新を停止し、旧スナップショットを確認する。

## 制約と出典
- 旧誤収録省令（地方税法施行規則1153件）は現在の検索・公開静的データから除外し、e-Gov公式ID 326M50000800067で置換。
- NALTECリンクは第7・8章を中心とする公式カタログの抽出対象。本文・画像、TRIAS全文は収録しない。サイトポリシーに沿い、リンク設定については運営者がNALTECへ一報を行う。
- 既存MLIT PDFは採録日2026-02-08。途中までの資料や未収録の細目告示、別添がある。検査の適合判断、車種/年式による適用基準の判定は行わない。
- データ取得だけでは改正施行日や経過措置を判別できないため、公式原典を優先する。
- [e-Gov API v1](https://laws.e-gov.go.jp/docs/law-data-basic/8529371-law-api-v1/)、[NALTEC審査事務規程](https://www.naltec.go.jp/publication/regulation/shinsajimukitei.html)、[NALTECサイトポリシー](https://www.naltec.go.jp/policy/)、[国土交通省保安基準関係一覧](https://www.mlit.go.jp/jidosha/jidosha_fr7_000007.html)、[Cloudflare Pages設定](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)。
