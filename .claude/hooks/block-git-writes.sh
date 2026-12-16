#!/bin/bash
# Claude Code PreToolUse hook — block destructive git commands without explicit approval
# CLAUDE.md: git write commands require explicit owner approval.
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
  "reason": "⛔ This git write command requires explicit owner approval. The following commands must never run automatically: commit, push, merge, rebase, reset, stash, tag, checkout -b, branch -d. State the intended command and wait for the owner to say 'go ahead' or instruct you to run it."
}
EOF
  exit 0
fi

# allow: no output
exit 0
