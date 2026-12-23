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
$CURL "$BASE/sw.js" | grep -q "menes-command-shell-v2"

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
