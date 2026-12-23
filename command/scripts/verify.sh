#!/bin/sh
set -eu
BASE="${1:-http://127.0.0.1:8088}"

echo "== GET $BASE/health =="
HEALTH="$(curl -fsS "$BASE/health")"
echo "$HEALTH"
echo "$HEALTH" | grep -q '"application"' 
echo "$HEALTH" | grep -q '"ai"'
echo "$HEALTH" | grep -q '"agents"'
echo "$HEALTH" | grep -q '"status":"ok"' || echo "$HEALTH" | grep -q '"status": "ok"'

echo "== GET $BASE/ =="
curl -fsS "$BASE/" | grep -q "MENÈS COMMAND"

echo "== GET $BASE/manifest.webmanifest =="
curl -fsS "$BASE/manifest.webmanifest" | grep -q "MENÈS COMMAND"

echo "== postgres must not listen on the host =="
if command -v ss >/dev/null 2>&1; then
  if ss -lnt | grep -E ':5432\s' >/dev/null 2>&1; then
    echo "FAIL: port 5432 is published on the host"
    exit 1
  fi
fi

echo "OK"
