#!/usr/bin/env bash
set -euo pipefail
DB="${1:?database name required}"
case "$DB" in vehicle-law-search-preview|vehicle-law-search-production) ;; *) echo "Invalid target DB"; exit 1;; esac
WRANGLER=/tmp/vehicle-wrangler/node_modules/.bin/wrangler
MANIFEST=/tmp/official-manifest.json
test -n "${CLOUDFLARE_API_TOKEN:-}" && test -n "${CLOUDFLARE_ACCOUNT_ID:-}"
# Ensure schema exists, then evaluate active snapshot before any import.
"$WRANGLER" d1 execute "$DB" --remote --file=migrations/0001_search.sql --yes
"$WRANGLER" d1 execute "$DB" --remote --command="SELECT s.id, s.document_count FROM active_snapshot a JOIN snapshots s ON s.id=a.snapshot_id WHERE a.singleton=1" --json >/tmp/current-d1.json
CURRENT="$(python3 - <<'PY'
import json
r=json.load(open('/tmp/current-d1.json'))
assert len(r)==1 and r[0]['success'] is True
rows=r[0]['results']; assert len(rows)<=1
print(rows[0]['id'] if rows else '')
PY
)"
CANDIDATE="$(python3 -c 'import json;print(json.load(open("/tmp/official-manifest.json"))["snapshot"])')"
QUERY="$(python3 scripts/verify_d1.py "$MANIFEST" | tr '\n' ' ')"
query_remote() {
  local sql="$1" result="$2"
  if ! "$WRANGLER" d1 execute "$DB" --remote --command="$sql" --json > "$result"; then
    cat "$result" >&2
    return 1
  fi
}
if [[ "$CURRENT" == "$CANDIDATE" ]]; then
  query_remote "$QUERY" /tmp/activated.json
  python3 scripts/verify_d1.py "$MANIFEST" --check /tmp/activated.json --active
  echo "No content changes; D1 unchanged."
  exit 0
fi
# On scheduled runs, reject unexpectedly large reductions from the active data.
if [[ "${GITHUB_EVENT_NAME:-}" == schedule ]]; then
  python3 - <<'PY'
import json
r=json.load(open('/tmp/current-d1.json'))[0]['results']
m=json.load(open('/tmp/official-manifest.json'))
assert r and m['documents']>=r[0]['document_count']*0.90, 'suspicious reduction; review required'
PY
fi
"$WRANGLER" d1 execute "$DB" --remote --file=/tmp/official-stage.sql --yes
query_remote "$QUERY" /tmp/staged.json
python3 scripts/verify_d1.py "$MANIFEST" --check /tmp/staged.json
"$WRANGLER" d1 execute "$DB" --remote --file=/tmp/official-activate.sql --yes
query_remote "$QUERY" /tmp/activated.json
python3 scripts/verify_d1.py "$MANIFEST" --check /tmp/activated.json --active
