#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${0}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REF="${1:-HEAD}"

cd "${PROJECT_DIR}"

if ! git rev-parse --verify "${REF}" >/dev/null 2>&1; then
  echo "Missing branch or ref: ${REF}" >&2
  exit 2
fi

PRIVATE_PATTERN='OneDrive-POLITICO|/Users/|[A-Za-z]:\\Users\\|codex-session|codex-token-dashboard:jobs-cache|access token|refresh token|client secret|api key|secret'
GENERATED_PATTERN='(^|/)(dist|node_modules|logs|backups)(/|$)|(^|/)\.DS_Store$'

if git grep -n -E "${PRIVATE_PATTERN}" "${REF}" -- . ':(exclude)scripts/scan-public-safe.sh'; then
  echo "Potential private detail found in ${REF}." >&2
  exit 1
fi

if git ls-tree -r --name-only "${REF}" | /usr/bin/grep -E "${GENERATED_PATTERN}"; then
  echo "Generated/runtime files found in ${REF}." >&2
  exit 1
fi

echo "Public-safe scan passed: ${REF}"
