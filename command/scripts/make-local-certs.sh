#!/bin/sh
# Create a local CA + server cert for COMMAND HTTPS on the LAN.
# iPad PWA install needs HTTPS. These certs are for home/dev only.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
CERT_DIR="$ROOT/certs"
mkdir -p "$CERT_DIR"

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to create local HTTPS certificates." >&2
  exit 2
fi

collect_ips() {
  if command -v hostname >/dev/null 2>&1; then
    hostname -I 2>/dev/null || true
  fi
  if command -v ipconfig >/dev/null 2>&1; then
    ipconfig 2>/dev/null | awk -F: '/IPv4/{gsub(/\r/,"",$2); gsub(/^ +/,"",$2); print $2}'
  fi
}

LAN_IPS="$(collect_ips)"
SAN="DNS:localhost,DNS:command.local,IP:127.0.0.1"
seen=" 127.0.0.1 "
for ip in $LAN_IPS; do
  case "$ip" in
    *:*) continue ;;
    ""|127.*) continue ;;
  esac
  case "$seen" in
    *" $ip "*) continue ;;
  esac
  SAN="$SAN,IP:$ip"
  seen="$seen$ip "
done

if [ ! -s "$CERT_DIR/ca.key" ] || [ ! -s "$CERT_DIR/ca.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes \
    -keyout "$CERT_DIR/ca.key" -out "$CERT_DIR/ca.pem" \
    -subj "/CN=MENES COMMAND Local CA"
fi

openssl req -newkey rsa:2048 -sha256 -nodes \
  -keyout "$CERT_DIR/key.pem" -out "$CERT_DIR/server.csr" \
  -subj "/CN=command.local"

cat > "$CERT_DIR/server.ext" <<EOF
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$SAN
EOF

openssl x509 -req -in "$CERT_DIR/server.csr" -CA "$CERT_DIR/ca.pem" -CAkey "$CERT_DIR/ca.key" \
  -CAcreateserial -out "$CERT_DIR/cert.pem" -days 825 -sha256 -extfile "$CERT_DIR/server.ext"

chmod 600 "$CERT_DIR/ca.key" "$CERT_DIR/key.pem"
chmod 644 "$CERT_DIR/ca.pem" "$CERT_DIR/cert.pem"
rm -f "$CERT_DIR/server.csr" "$CERT_DIR/server.ext"
echo "Local HTTPS certificates ready in $CERT_DIR"
echo "SAN=$SAN"
