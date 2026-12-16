#!/bin/bash
# Claude Code PreToolUse hook (matchers: Read, Bash, Grep, Glob) — protect sensitive files.
# CLAUDE.md: no personal credentials, account IDs or private records in the repo, logs or AI tools.
#
# Stdin examples:
#   Read : { "tool_name": "Read" , "tool_input": { "file_path": "..." } }
#   Bash : { "tool_name": "Bash" , "tool_input": { "command": "..." } }
#   Grep : { "tool_name": "Grep" , "tool_input": { "pattern": "<content regex>", "path": "...", "glob": "..." } }
#   Glob : { "tool_name": "Glob" , "tool_input": { "pattern": "<path glob>", "path": "..." } }
# Deny format: https://code.claude.com/docs/en/hooks. Allow: print nothing and exit 0.
#
# Limitation: a Grep with no path/glob that searches the whole tree cannot be judged from its input.

input=$(cat)
tool=$(echo "$input" | jq -r '.tool_name // empty' 2>/dev/null)

case "$tool" in
  Bash) target=$(echo "$input" | jq -r '.tool_input.command // empty') ;;
  Read) target=$(echo "$input" | jq -r '.tool_input.file_path // empty') ;;
  Grep) target=$(echo "$input" | jq -r '[.tool_input.path // empty, .tool_input.glob // empty] | join("\n")') ;;
  Glob) target=$(echo "$input" | jq -r '[.tool_input.pattern // empty, .tool_input.path // empty] | join("\n")') ;;
  *)    target=$(echo "$input" | jq -r '[.tool_input.file_path // empty, .tool_input.path // empty, .tool_input.command // empty] | join("\n")') ;;
esac
[ -z "$target" ] && exit 0

# Templates are safe: drop them from the string before matching.
target=$(echo "$target" | sed -E 's/[^[:space:]"'"'"']*\.env\.(example|sample|template)//g')

B='(^|[/[:space:]"'"'"'=:<>(])'   # path-token boundary (works for a bare path and inside a command string)
E='($|[[:space:]"'"'"'|;&)<>])'    # token end
SENSITIVE_PATTERNS=(
  "${B}\.env(\$|[^A-Za-z0-9_])"                       # .env, .env.local, .env.prod
  "${B}\.envrc${E}"
  "${B}\.aws(/|${E})"                                 # AWS CLI config and credentials
  "(/|^)(credentials|secrets?)(\.[A-Za-z0-9]+)?${E}"  # .../credentials, secrets.json
  "${B}(credentials|secrets?)\.(json|ya?ml|ini|toml|txt|csv)${E}"
  "\.(pem|key|p12|pfx)${E}"                           # private keys and certificates
  "cdk\.context\.json"                                # CDK context caches account IDs
  "(^|/|[[:space:]\"'=:<>(])(private|real-data)/"     # private records
)

for pattern in "${SENSITIVE_PATTERNS[@]}"; do
  if echo "$target" | grep -qE -- "$pattern"; then
    jq -n --arg reason "A sensitive file or folder (credentials, keys, env, account data, private/ or real-data/) is involved in this $tool call. CLAUDE.md forbids personal credentials, account IDs and private records in AI tools. State exactly what you need and why, then wait for the owner to say 'yes, go ahead'." \
      '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$reason}}'
    exit 0
  fi
done
exit 0
