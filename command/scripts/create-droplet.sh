#!/bin/sh
# Create the Phase 1 DigitalOcean droplet. Requires owner-approved spend
# and DIGITALOCEAN_ACCESS_TOKEN in the environment. Never prints the token.
set -eu

if [ -z "${DIGITALOCEAN_ACCESS_TOKEN:-}" ]; then
  echo "DIGITALOCEAN_ACCESS_TOKEN is missing. No droplet was created." >&2
  exit 2
fi

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
PUBKEY_FILE="${COMMAND_SSH_PUBKEY_FILE:-$HOME/.ssh/menes-command-prod.pub}"
REGION="${COMMAND_DO_REGION:-tor1}"
SIZE="${COMMAND_DO_SIZE:-s-2vcpu-4gb}"
IMAGE="${COMMAND_DO_IMAGE:-ubuntu-24-04-x64}"
NAME="${COMMAND_DO_NAME:-menes-command}"

if [ ! -f "$PUBKEY_FILE" ]; then
  echo "Missing SSH public key: $PUBKEY_FILE" >&2
  exit 2
fi

PUBKEY="$(cat "$PUBKEY_FILE")"
USER_DATA_FILE="$(mktemp)"
trap 'rm -f "$USER_DATA_FILE"' EXIT
# Pubkey is a single line; keep cloud-init intact otherwise.
awk -v key="$PUBKEY" '{gsub(/__COMMAND_SSH_PUBKEY__/, key); print}' \
  "$ROOT/deploy/cloud-init.yaml" > "$USER_DATA_FILE"

api() {
  method="$1"
  path="$2"
  data="${3:-}"
  if [ -n "$data" ]; then
    curl -sS -X "$method" "https://api.digitalocean.com/v2$path" \
      -H "Authorization: Bearer $DIGITALOCEAN_ACCESS_TOKEN" \
      -H "Content-Type: application/json" \
      -d "$data"
  else
    curl -sS -X "$method" "https://api.digitalocean.com/v2$path" \
      -H "Authorization: Bearer $DIGITALOCEAN_ACCESS_TOKEN"
  fi
}

echo "Checking existing droplet named $NAME..."
EXISTING="$(api GET "/droplets?per_page=50")"
if echo "$EXISTING" | NAME="$NAME" python3 -c '
import json, os, sys
name = os.environ["NAME"]
data = json.load(sys.stdin)
for d in data.get("droplets") or []:
    if d.get("name") == name:
        ip = ""
        for n in d.get("networks", {}).get("v4") or []:
            if n.get("type") == "public":
                ip = n.get("ip_address")
        print(d["id"], ip, d.get("status"))
        raise SystemExit(0)
raise SystemExit(1)
'; then
  echo "Droplet $NAME already exists. Refusing to create a second writer host."
  exit 0
fi

echo "Uploading SSH key if needed..."
KEY_ID="$(api GET /account/keys | PUBKEY="$PUBKEY" python3 -c '
import json, os, sys
pub = os.environ["PUBKEY"].strip()
data = json.load(sys.stdin)
for k in data.get("ssh_keys") or []:
    if k.get("public_key", "").strip() == pub:
        print(k["id"])
        raise SystemExit(0)
raise SystemExit(1)
' || true)"

if [ -z "${KEY_ID}" ]; then
  KEY_JSON="$(PUBKEY="$PUBKEY" python3 -c 'import json,os; print(json.dumps({"name":"menes-command-prod","public_key":os.environ["PUBKEY"]}))')"
  KEY_ID="$(api POST /account/keys "$KEY_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin)["ssh_key"]["id"])')"
fi

PAYLOAD="$(NAME="$NAME" REGION="$REGION" SIZE="$SIZE" IMAGE="$IMAGE" KEY_ID="$KEY_ID" USER_DATA_FILE="$USER_DATA_FILE" python3 - <<'PY'
import json, os
with open(os.environ["USER_DATA_FILE"], encoding="utf-8") as fh:
    user_data = fh.read()
print(json.dumps({
  "name": os.environ["NAME"],
  "region": os.environ["REGION"],
  "size": os.environ["SIZE"],
  "image": os.environ["IMAGE"],
  "ssh_keys": [int(os.environ["KEY_ID"])],
  "backups": False,
  "ipv6": True,
  "monitoring": True,
  "tags": ["menes-command", "phase1"],
  "user_data": user_data,
}))
PY
)"

echo "Creating droplet $NAME ($SIZE, $REGION, ~\$24 USD/month)..."
RESP="$(api POST /droplets "$PAYLOAD")"
echo "$RESP" | python3 -c '
import json,sys
data=json.load(sys.stdin)
if "droplet" not in data:
    print(data)
    raise SystemExit(1)
d=data["droplet"]
print("id", d["id"])
print("status", d["status"])
'
