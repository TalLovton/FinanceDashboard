#!/usr/bin/env bash
# Build one zip per Lambda function under build/lambda/ and print their sizes. Uploads NOTHING (D11).
# Target: Python 3.12, arm64. boto3/botocore are provided by the Lambda runtime and are left out.
# Needs network only to download wheels from the package index (no AWS involved).
set -euo pipefail
cd "$(dirname "$0")/.."
# --no-fixtures: real-data zips (build/lambda-prod): the synthetic fixtures are NOT shipped (MOCK_MODE=false refuses them).
OUT=build/lambda
FIXTURES_ITEM="fixtures"
if [ "${1:-}" = "--no-fixtures" ]; then OUT=build/lambda-prod; FIXTURES_ITEM=""; fi
rm -rf "$OUT" && mkdir -p "$OUT"

# function -> third-party packages (transitives resolved by uv) and first-party code it ships (bash 3.2 compatible)
pkgs() { case "$1" in owner) echo "fastapi mangum openpyxl python-multipart";; ingest) echo "openpyxl";; *) echo "";; esac; }
COMMON="services/__init__.py services/config.py services/runtime.py services/domain services/imports services/adapters services/ingest $FIXTURES_ITEM"
code() { case "$1" in owner) echo "$COMMON services/owner";; ingest) echo "$COMMON";; *) echo "$COMMON services/bank_sync";; esac; }

for fn in owner ingest bank_sync; do
  dir="$OUT/$fn"; mkdir -p "$dir"
  if [ -n "$(pkgs "$fn")" ]; then
    # shellcheck disable=SC2046
    uv pip install --quiet --target "$dir" --python-version 3.12 --python-platform aarch64-manylinux2014 \
      --only-binary :all: $(pkgs "$fn")
  fi
  for item in $(code "$fn"); do
    mkdir -p "$dir/$(dirname "$item")"; cp -R "$item" "$dir/$(dirname "$item")/"
  done
  find "$dir" -name '__pycache__' -type d -prune -exec rm -rf {} + ; find "$dir" -name '*.dist-info' -type d -prune -exec rm -rf {} +
  rm -rf "$dir"/boto3* "$dir"/botocore* "$dir"/s3transfer* "$dir"/bin
  (cd "$dir" && zip -q -r -X "../$fn.zip" .)
done

echo "Lambda packages (arm64, python3.12; boto3 comes from the runtime):"
for fn in owner ingest bank_sync; do
  printf '  %-10s %s bytes zip, %s unzipped\n' "$fn" "$(wc -c < "$OUT/$fn.zip" | tr -d ' ')" "$(du -sk "$OUT/$fn" | cut -f1)K"
done
