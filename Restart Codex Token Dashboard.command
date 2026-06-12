#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")"

pkill -f "codex-token-dashboard|server/server.js" || true
exec node scripts/launch-local-app.js
