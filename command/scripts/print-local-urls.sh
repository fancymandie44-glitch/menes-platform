#!/bin/sh
set -eu
HTTP_PORT="${COMMAND_HTTP_PORT:-8088}"
HTTPS_PORT="${COMMAND_HTTPS_PORT:-8443}"

echo "COMMAND local"
echo "  PC:    http://127.0.0.1:${HTTP_PORT}/"
echo "  Santé: http://127.0.0.1:${HTTP_PORT}/health"
echo "  Login: mucci514"
echo "  Mot de passe: command/secrets/owner_password"

collect_ips() {
  hostname -I 2>/dev/null || true
  if command -v ipconfig >/dev/null 2>&1; then
    ipconfig 2>/dev/null | awk -F: '/IPv4/{gsub(/\r/,"",$2); gsub(/^ +/,"",$2); print $2}'
  fi
}

seen=" "
for ip in $(collect_ips); do
  case "$ip" in
    *:*) continue ;;
    ""|127.*) continue ;;
    172.1[6-9].*|172.2[0-9].*|172.3[0-1].*) continue ;;
  esac
  case "$seen" in
    *" $ip "*) continue ;;
  esac
  seen="$seen$ip "
  echo "  iPad HTTP:  http://${ip}:${HTTP_PORT}/"
  echo "  iPad HTTPS: https://${ip}:${HTTPS_PORT}/"
  echo "  Certificat: http://${ip}:${HTTP_PORT}/local-ca.pem"
done

echo "iPad: même Wi-Fi que le PC, Safari → Partager → Sur l’écran d’accueil."
echo "Pour la PWA complète : installer /local-ca.pem, l’autoriser dans les réglages de confiance iOS, puis ouvrir l’URL HTTPS."
