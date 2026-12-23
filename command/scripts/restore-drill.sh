#!/bin/sh
set -eu
BASE="${1:-http://127.0.0.1:8088}"
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
OWNER_PASS="$(tr -d '\n' < "$ROOT/secrets/owner_password")"
curl -fsS -c /tmp/command-drill.jar -H "Content-Type: application/json" \
  -d "{\"username\":\"mucci514\",\"password\":\"$OWNER_PASS\"}" \
  "$BASE/api/auth/login" >/dev/null
echo "== restore drill =="
curl -fsS -b /tmp/command-drill.jar -H "Content-Type: application/json" \
  -d '{}' "$BASE/api/backups/restore-drill"
echo
