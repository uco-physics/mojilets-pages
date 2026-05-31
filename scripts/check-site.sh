#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

required=(index.html styles.css app.js worker.js text-tools.js README.md)
for file in "${required[@]}"; do
  test -s "$file" || {
    echo "Missing required file: $file" >&2
    exit 1
  }
done

urls="$(rg --no-filename -o 'https?://[^"'"'"'[:space:]<>]+' index.html styles.css app.js worker.js text-tools.js README.md || true)"
if [ -n "$urls" ]; then
  unexpected="$(printf '%s\n' "$urls" \
    | grep -v '^https://github.com/uco-physics/mojilets-pages' \
    | grep -v '^https://uco-physics.github.io/mojilets-pages/' \
    | grep -v '^http://www.w3.org/2000/svg' \
    || true)"
  if [ -n "$unexpected" ]; then
    printf '%s\n' "$unexpected" >&2
    echo "Unexpected external URL found." >&2
    exit 1
  fi
fi

node --check app.js
node --check worker.js
node --check text-tools.js

echo "site check passed"
