#!/bin/bash
# Claude Code PreToolUse hook — pre-push QA gate
# Fires before any `git push`. Instructs the agent to run the senior-qa
# skill before the push is allowed.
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

if ! echo "$command" | grep -qE '^git[[:space:]]+push'; then
  # allow: no output
  exit 0
fi

BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
STAT=$(git diff HEAD~1 HEAD --stat 2>/dev/null | tail -5 || echo "(no diff available)")
LOG=$(git log --oneline -3 2>/dev/null || echo "(no log)")
QA_DIR="QA"
mkdir -p "$QA_DIR"

cat << EOF
{
  "decision": "block",
  "reason": "⚠️ Pre-push QA gate intercepted git push on branch '$BRANCH'.\n\nRecent commits:\n$LOG\n\nChanged files:\n$STAT\n\nYou MUST run the senior-qa skill FIRST:\n1. Read .claude/skills/senior-qa/SKILL.md in full\n2. Follow the full workflow: collect diff → launch senior-qa subagent → get verdict\n3. PASS verdict: inform the developer — they can then run git push themselves\n4. WARN/BLOCK verdict: write a QA report to $QA_DIR/ and do NOT suggest the push command\n\nDo NOT suggest re-running git push until QA is complete."
}
EOF
exit 0
