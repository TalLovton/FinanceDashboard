#!/bin/bash
# Claude Code PreToolUse hook (matcher: Bash) — block git write commands without owner approval.
# CLAUDE.md: git write commands require explicit owner approval.
#
# Stdin: { "tool_name": "Bash", "tool_input": { "command": "..." } }
# Deny format: https://code.claude.com/docs/en/hooks (PreToolUse -> hookSpecificOutput.permissionDecision).
# Allow: print nothing and exit 0.
#
# Detection scans the WHOLE command string, so compound commands are caught:
#   git push | cd x && git push | git -C . commit -m x | FOO=1 git push | (git push) | true; git tag v1
# A false positive (e.g. echo "git push") is acceptable. A false negative is not.

input=$(cat)
command=$(echo "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$command" ] && exit 0

# Command-word boundary: start of string, or after ; & | ( ` $( quote, optionally followed by VAR=value prefixes.
BOUNDARY='(^|[;&|(`"'"'"'[:space:]]|\$\()[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*'
# git binary (optionally with a path), then any global options (-C dir, -c k=v, --flag[=v], -p).
GIT='([^[:space:]]*/)?git([[:space:]]+(-C|-c|--git-dir|--work-tree|--namespace)[[:space:]]+[^[:space:]]+|[[:space:]]+--[A-Za-z-]+(=[^[:space:]]+)?|[[:space:]]+-[pP])*'
SUB='[[:space:]]+(commit|push|merge|rebase|reset|stash|tag|checkout[[:space:]]+-[bB]|branch[[:space:]]+-[dD])([[:space:]]|$|[;&|)`"'"'"'])'

if echo "$command" | grep -qE "${BOUNDARY}${GIT}${SUB}"; then
  jq -n --arg reason "⛔ This git write command requires explicit owner approval (CLAUDE.md). Blocked: commit, push, merge, rebase, reset, stash, tag, checkout -b, branch -d. State the intended command and wait for the owner to say 'go ahead'." \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$reason}}'
fi
exit 0
