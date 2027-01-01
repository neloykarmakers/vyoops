#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if [[ "${1:-}" == "--dev" ]]; then
  exec python3 run.py --dev
fi

exec python3 run.py --prod "$@"
