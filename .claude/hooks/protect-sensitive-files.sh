#!/bin/bash
# Claude Code PreToolUse hook (matcher: Read) — require approval before reading sensitive files.
# CLAUDE.md: no personal credentials, account IDs or private records in the repo, logs or AI tools.
#
# Claude Code passes JSON on stdin for the Read tool:
#   { "tool_name": "Read", "tool_input": { "file_path": "..." } }
# Block: print { "decision": "block", "reason": "..." }. Allow: print nothing and exit 0.

input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty' 2>/dev/null)

[ -z "$path" ] && exit 0

# Templates are safe to read.
case "$path" in
  *.env.example|*.env.sample|*.env.template) exit 0 ;;
esac

SENSITIVE_PATTERNS=(
  '(^|/)\.env($|\.)'                                  # environment files
  '(^|/)\.aws/'                                       # AWS CLI config and credentials
  '(^|/)(credentials|secrets?)(\.[A-Za-z0-9]+)?$'     # credentials / secrets files
  '\.(pem|key|p12|pfx)$'                              # private keys and certificates
  '(^|/)cdk\.context\.json$'                          # CDK context caches account IDs
)

for pattern in "${SENSITIVE_PATTERNS[@]}"; do
  if echo "$path" | grep -qE "$pattern"; then
    cat << JSON
{
  "decision": "block",
  "reason": "'$path' looks like a sensitive file (credentials, keys, env or account data). CLAUDE.md forbids personal credentials and account IDs in AI tools. State exactly what you need from it and why, then wait for the owner to say 'yes, go ahead'."
}
JSON
    exit 0
  fi
done

exit 0
