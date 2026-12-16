#!/bin/bash
# Claude Code PreToolUse hook (matcher: Bash) — pre-push QA gate.
# Fires before any `git push` (also inside compound commands) and tells the agent to run
# senior-qa Mode A first.
#
# Stdin: { "tool_name": "Bash", "tool_input": { "command": "..." } }
# Deny format: https://code.claude.com/docs/en/hooks. Allow: print nothing and exit 0.

input=$(cat)
command=$(echo "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$command" ] && exit 0

BOUNDARY='(^|[;&|(`"'"'"'[:space:]]|\$\()[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*'
GIT='([^[:space:]]*/)?git([[:space:]]+(-C|-c|--git-dir|--work-tree|--namespace)[[:space:]]+[^[:space:]]+|[[:space:]]+--[A-Za-z-]+(=[^[:space:]]+)?|[[:space:]]+-[pP])*'
PUSH='[[:space:]]+push([[:space:]]|$|[;&|)`"'"'"'])'

echo "$command" | grep -qE "${BOUNDARY}${GIT}${PUSH}" || exit 0

BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
STAT=$(git diff HEAD~1 HEAD --stat 2>/dev/null | tail -5)
LOG=$(git log --oneline -3 2>/dev/null)
QA_DIR="docs/evidence/qa"

reason=$(printf '⚠️ Pre-push QA gate intercepted git push on branch %s.\n\nRecent commits:\n%s\n\nChanged files:\n%s\n\nYou MUST run the senior-qa skill FIRST:\n1. Read .claude/skills/senior-qa/SKILL.md in full\n2. Follow Mode A: collect diff, run the checks, give a verdict\n3. PASS: tell the owner they can push\n4. WARN/BLOCK: write a report to %s/ and do NOT suggest the push command\n\nDo NOT suggest re-running git push until QA is complete.' "$BRANCH" "$LOG" "$STAT" "$QA_DIR")
jq -n --arg reason "$reason" \
  '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$reason}}'
exit 0
