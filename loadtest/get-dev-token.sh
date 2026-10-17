#!/usr/bin/env bash
# Lấy access token của admin dev (Auth Code + PKCE như SPA) để chạy load test. In token ra stdout.
# Đọc Seed__AdminPassword từ backend/.env; cookie và token tạm nằm trong thư mục tạm, xóa khi thoát.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
set -a; . "$ROOT/backend/.env"; set +a
IDENTITY=${IDENTITY_URL:-https://localhost:5001}
EMAIL=${ADMIN_EMAIL:-admin@profitbrain.local}
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
JAR=$TMP/jar.txt

V=$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')
C=$(printf %s "$V" | openssl dgst -sha256 -binary | base64 | tr '+/' '-_' | tr -d '=\n')
REDIRECT=http://localhost:5173/callback
AUTH="$IDENTITY/connect/authorize?client_id=profitbrain-spa&response_type=code&scope=openid%20api%20analysis&redirect_uri=http%3A%2F%2Flocalhost%3A5173%2Fcallback&code_challenge=$C&code_challenge_method=S256&state=lt"

LOGIN=$(curl -sk -c "$JAR" -b "$JAR" -o /dev/null -w '%{redirect_url}' "$AUTH")
PAGE=$(curl -sk -c "$JAR" -b "$JAR" "$LOGIN")
CSRF=$(echo "$PAGE" | grep -o '__RequestVerificationToken" type="hidden" value="[^"]*"' | sed 's/.*value="//;s/"$//')
RET=$(echo "$PAGE" | grep -o 'id="ReturnUrl" name="ReturnUrl" value="[^"]*"' | sed 's/.*value="//;s/"$//;s/&amp;/\&/g')
curl -sk -c "$JAR" -b "$JAR" -o /dev/null --data-urlencode "Input.Email=$EMAIL" \
  --data-urlencode "Input.Password=$Seed__AdminPassword" --data-urlencode "ReturnUrl=$RET" \
  --data-urlencode "__RequestVerificationToken=$CSRF" "$LOGIN"
CB=$(curl -sk -c "$JAR" -b "$JAR" -o /dev/null -w '%{redirect_url}' "$AUTH")
CODE=$(echo "$CB" | sed -n 's/.*[?&]code=\([^&]*\).*/\1/p')
[ -n "$CODE" ] || { echo "Không lấy được authorization code (sai mật khẩu hoặc Identity chưa chạy)" >&2; exit 1; }
curl -sk -d "grant_type=authorization_code&client_id=profitbrain-spa&code=$CODE&redirect_uri=$REDIRECT&code_verifier=$V" \
  "$IDENTITY/connect/token" |
  node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).access_token))"
