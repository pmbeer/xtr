#!/usr/bin/env bash
# Запуск с MacBook: ./deploy-from-mac.sh root@HOST DOMAIN
set -euo pipefail
cd "$(dirname "$0")"
[[ $# -ge 2 ]] || { echo "Использование: $0 root@VPS_HOST DOMAIN [--disable-broken-maket]" >&2; exit 1; }
VPS=$1
DOMAIN=$2
shift 2
EXTRA=("$@")
[[ ${#EXTRA[@]} -eq 0 ]] && EXTRA=(--disable-broken-maket)
chmod +x install.sh
scp -o StrictHostKeyChecking=accept-new install.sh "$VPS:/root/install-pivmaster.sh"
exec ssh -t "$VPS" "bash /root/install-pivmaster.sh $(printf %q "$DOMAIN") ${EXTRA[*]}"
