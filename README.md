# vehicle-law-search
道路運送車両法・保安基準の検索アプリケーション | Vehicle law and safety standards search application

## 動的検索プレビュー
Cloudflare Pages Functions + D1 に対応した開発版です。既存の静的検索はそのまま維持します。
- [Cloudflare初期設定・動作確認](CLOUDFLARE_SETUP.md)
- [動的化の移行計画](DYNAMIC_MIGRATION_PLAN.md)
- [検索API実装](lib/search-api.mjs)
- [プレビュー画面](docs/dynamic.html)

ローカルテスト: `python3 scripts/seed.py --out /tmp/vehicle-seed.sql` → `node --test test/search.test.mjs` → `python3 -m unittest discover -s test -p 'test_*.py'`（Node.js 24）。
