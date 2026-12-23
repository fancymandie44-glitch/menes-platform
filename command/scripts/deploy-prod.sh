#!/bin/sh
# Deploy COMMAND to the always-on host. Does not create paid resources.
set -eu

HOST="${1:-}"
if [ -z "$HOST" ]; then
  echo "Usage: $0 user@host" >&2
  exit 2
fi

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
KEY="${COMMAND_SSH_KEY:-$HOME/.ssh/menes-command-prod}"
SSH="ssh -i $KEY -o StrictHostKeyChecking=accept-new"
REMOTE_DIR="${COMMAND_REMOTE_DIR:-/opt/menes-command}"

if [ ! -f "$KEY" ]; then
  echo "Missing SSH private key: $KEY" >&2
  exit 2
fi

$SSH "$HOST" "mkdir -p '$REMOTE_DIR'"
tar -C "$ROOT" --exclude secrets --exclude .env -czf - . \
  | $SSH "$HOST" "tar -C '$REMOTE_DIR' -xzf -"

$SSH "$HOST" "REMOTE_DIR='$REMOTE_DIR' bash -s" <<'EOF'
set -eu
cd "$REMOTE_DIR"
mkdir -p secrets
chmod 700 secrets
for name in pg_password redis_password session_secret; do
  if [ ! -s "secrets/$name" ]; then
    openssl rand -hex 24 > "secrets/$name"
    chmod 600 "secrets/$name"
  fi
done
if [ ! -f .env ]; then
  cat > .env <<'ENV'
COMMAND_DOMAIN=command.mymenes.com
AI_MONTHLY_USD_CAP=25
JARVIS_URL=http://jarvis:8083
WORKER_URL=http://worker:8081
SCHEDULER_URL=http://scheduler:8082
MONITOR_URL=http://monitor:9090
OLLAMA_URL=
ENV
fi
docker compose up -d --build
docker compose ps
EOF

echo "Deployed to $HOST. Point command.mymenes.com at this host, then check https://command.mymenes.com/health"
