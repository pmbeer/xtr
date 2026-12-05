#!/usr/bin/env bash
# Обновление уже установленного ИИ-маркетолога на VPS.
# Использование (из /root после распаковки архива):
#   bash update.sh
#   bash update.sh ваш.домен.ru
set -euo pipefail
cd "$(dirname "$0")"
[[ -f ./install.sh ]] || { echo 'Рядом должен лежать install.sh' >&2; exit 1; }
exec bash ./install.sh --update "$@"
