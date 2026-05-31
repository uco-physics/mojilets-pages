#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

patterns='api[_-]?key|secret|password|passwd|bearer|private[_-]?key|gho_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+'
if rg -n -i "$patterns" \
  --glob '!README.md' \
  --glob '!package.json' \
  --glob '!package-lock.json' \
  --glob '!scripts/check-secrets.sh' \
  .; then
  echo "Potential secret-like string found." >&2
  exit 1
fi

if find . -type f -size +2M -not -path './.git/*' -print | rg .; then
  echo "Unexpected large file found." >&2
  exit 1
fi

echo "secret check passed"
