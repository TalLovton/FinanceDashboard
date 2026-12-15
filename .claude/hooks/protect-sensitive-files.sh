#!/bin/bash
# Claude Code PreToolUse hook — require approval before reading sensitive files
# PROJECT_RULES §3: sensitive files require explicit developer confirmation.
#
# Claude Code passes JSON on stdin for the Read tool:
#   { "tool_name": "Read", "tool_input": { "path": "..." } }
# Respond with JSON on stdout:
#   { "decision": "allow" } or { "decision": "block", "reason": "..." }

input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.path // empty' 2>/dev/null)

if [ -z "$path" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Sensitive file patterns (PROJECT_RULES §3)
SENSITIVE_PATTERNS=(
  '\.env($|\.)'
  'Secrets\.swift$'
  'GoogleService-Info\.plist$'
  '\.entitlements$'
  'firestore\.rules$'
  'Package\.resolved$'
)

for pattern in "${SENSITIVE_PATTERNS[@]}"; do
  if echo "$path" | grep -qE "$pattern"; then
    cat << EOF
{
  "decision": "block",
  "reason": "⚠️ PROJECT RULE §3: '$path' is a sensitive file. You must state exactly what you intend to read or change and why, then wait for the developer to say 'yes, go ahead' before proceeding. Sensitive files: GoogleService-Info.plist, *.entitlements, Info.plist, firestore.rules, Package.resolved, .env, Secrets.swift, CHANGELOG.md."
}
EOF
    exit 0
  fi
done

echo '{"decision":"allow"}'
exit 0
