#!/bin/sh
set -eu
BASE="${1:-http://127.0.0.1:8088}"
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
CURL="curl -fsS"
if [ "${BASE#https://}" != "$BASE" ]; then
  CURL="curl -fsS --cacert $ROOT/certs/ca.pem"
fi

echo "== GET $BASE/health =="
HEALTH="$($CURL "$BASE/health")"
echo "$HEALTH"
echo "$HEALTH" | grep -q '"application"' 
echo "$HEALTH" | grep -q '"ai"'
echo "$HEALTH" | grep -q '"agents"'
echo "$HEALTH" | grep -q '"status":"ok"' || echo "$HEALTH" | grep -q '"status": "ok"'

echo "== GET $BASE/ =="
$CURL "$BASE/" | grep -q "MENÈS COMMAND"

echo "== GET $BASE/manifest.webmanifest =="
$CURL "$BASE/manifest.webmanifest" | grep -q "MENÈS COMMAND"
$CURL "$BASE/manifest.webmanifest" | grep -q "standalone"

echo "== PWA icons =="
$CURL -I "$BASE/icons/apple-touch-icon.png" | grep -q "200"
$CURL -I "$BASE/icons/apple-touch-icon-ipad.png" | grep -q "200"
$CURL "$BASE/sw.js" | grep -q "menes-command-shell-v15"
$CURL "$BASE/api/docs" | grep -q '"endpoints"'

echo "== auth gate =="
if [ "${BASE#https://}" != "$BASE" ]; then
  code="$(curl -sS --cacert "$ROOT/certs/ca.pem" -o /tmp/command-session.json -w "%{http_code}" "$BASE/api/auth/session")"
else
  code="$(curl -sS -o /tmp/command-session.json -w "%{http_code}" "$BASE/api/auth/session")"
fi
echo "$code" | grep -q "401"
OWNER_PASS="$(cat "$ROOT/secrets/owner_password")"
$CURL -c /tmp/command-owner.jar -H "Content-Type: application/json" \
  -d "{\"username\":\"mucci514\",\"password\":\"$OWNER_PASS\"}" \
  "$BASE/api/auth/login" | grep -q '"username":"mucci514"'
$CURL -b /tmp/command-owner.jar "$BASE/api/dashboard" | grep -q '"application"'
$CURL -b /tmp/command-owner.jar "$BASE/api/auth/sessions" | grep -q '"sessions"'
$CURL -b /tmp/command-owner.jar "$BASE/api/jobs" | grep -q '"jobs"'
$CURL -b /tmp/command-owner.jar "$BASE/api/files" | grep -q '"files"'
$CURL -b /tmp/command-owner.jar "$BASE/api/ledger" | grep -q '"entries"'
$CURL -b /tmp/command-owner.jar "$BASE/api/ai" | grep -q '"monthlyUsdCap"'

echo "== local CA for iPad =="
$CURL "$BASE/local-ca.pem" | grep -q "BEGIN CERTIFICATE"

echo "== postgres must not listen on the host =="
if command -v ss >/dev/null 2>&1; then
  if ss -lnt | grep -E ':5432\s' >/dev/null 2>&1; then
    echo "FAIL: port 5432 is published on the host"
    exit 1
  fi
fi

echo "OK"
