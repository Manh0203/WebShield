#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
host=${1:?Usage: bash cloud-deployment/scripts/deploy.sh web.example.edu}
[[ "$host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]+$ ]] || exit 2
cert=cloud-deployment/certs
test -s "$cert/fullchain.pem" && test -s "$cert/privkey.pem" || { echo "Missing TLS files in $cert"; exit 1; }
openssl x509 -in "$cert/fullchain.pem" -noout -checkend 0 -checkhost "$host" | grep -q 'does match' || exit 1
if [[ ! -e .env.cloud ]]; then
  {
    echo POSTGRES_DB=webshield_db
    echo POSTGRES_USER=webshield
    for key in POSTGRES_PASSWORD SECRET_KEY GATEWAY_KEY; do
      value=$(openssl rand -hex 32)
      echo "$key=$value"
    done
    echo "SERVER_NAME=$host"
  } > .env.cloud
fi
grep -Fxq "SERVER_NAME=$host" .env.cloud || { echo "Check SERVER_NAME in .env.cloud"; exit 1; }
unset POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB SECRET_KEY GATEWAY_KEY SERVER_NAME TLS_CERT_DIR GATEWAY_TLS_PORT
dc=(docker compose --env-file .env.cloud -p webshieldcloud -f docker-compose.yml -f cloud-deployment/docker-compose.prod.yml)
"${dc[@]}" config -q
"${dc[@]}" up -d --build --wait --wait-timeout 180
curl --fail --silent --show-error --resolve "$host:443:127.0.0.1" "https://$host/api/health"
echo
if [[ "$("${dc[@]}" exec -T db psql -U webshield -d webshield_db -Atc "select count(*) from users where role='admin'")" == 0 ]]; then
  "${dc[@]}" exec backend python -m app.bootstrap_admin
fi
