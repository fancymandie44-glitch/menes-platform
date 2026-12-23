#!/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/secrets"
chmod 700 "$ROOT/secrets" 2>/dev/null || true

make_secret() {
  file="$ROOT/secrets/$1"
  if [ ! -s "$file" ]; then
    if command -v openssl >/dev/null 2>&1; then
      openssl rand -hex 24 > "$file"
    else
      head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$file"
      echo >> "$file"
    fi
    chmod 600 "$file"
  fi
}

make_secret pg_password
make_secret redis_password
make_secret session_secret
make_secret owner_password

if [ ! -f "$ROOT/.env" ]; then
  cp "$ROOT/.env.example" "$ROOT/.env"
fi

python3 "$ROOT/scripts/write-icons.py"
sh "$ROOT/scripts/make-local-certs.sh"
echo "COMMAND secrets, certs and .env are ready in $ROOT"
