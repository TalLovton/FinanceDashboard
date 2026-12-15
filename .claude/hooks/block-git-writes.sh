#!/bin/bash
# Claude Code PreToolUse hook — block destructive git commands without explicit approval
# PROJECT_RULES §7: git write commands require explicit developer approval.
#
# Claude Code passes JSON on stdin:
#   { "tool_name": "Bash", "tool_input": { "command": "..." } }
# Respond with JSON on stdout:
#   Block: { "decision": "block", "reason": "..." }. Allow: print nothing and exit 0.

input=$(cat)
command=$(echo "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)

if [ -z "$command" ]; then
  # allow: no output
  exit 0
fi

PATTERN='^git[[:space:]]+(commit|push|merge|rebase|reset|stash|tag)([[:space:]]|$)|^git[[:space:]]+checkout[[:space:]]+-b|^git[[:space:]]+branch[[:space:]]+-[dD]'

if echo "$command" | grep -qE "$PATTERN"; then
  cat << 'EOF'
{
  "decision": "block",
  "reason": "⛔ PROJECT RULE §7: This git write command requires explicit developer approval. Per PROJECT_RULES §7, the following commands must never run automatically: commit, push, merge, rebase, reset, stash, tag, checkout -b, branch -d. State the intended command and wait for the developer to say 'go ahead' or instruct you to run it."
}
EOF
  exit 0
fi

# allow: no output
exit 0
