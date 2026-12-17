#!/usr/bin/env bash
# Fails when src/models/api.ts is stale against docs/contracts/owner-api.openapi.json.
set -eu
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
npx --no-install openapi-typescript ../docs/contracts/owner-api.openapi.json -o "$TMP/api.ts" >/dev/null
if ! diff -q "$TMP/api.ts" src/models/api.ts >/dev/null; then
  echo "✗ src/models/api.ts is stale: run 'npm run gen:api' and commit the result"
  exit 1
fi
echo "check:api ok"
