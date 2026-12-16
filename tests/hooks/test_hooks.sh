#!/bin/bash
# Feeds sample PreToolUse JSON to each hook and asserts deny/allow.
# Run: bash tests/hooks/test_hooks.sh   (works from any directory)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
H="$ROOT/.claude/hooks"
pass=0; fail=0

# decision <hook> <json> -> "deny", "allow" or "malformed" (deny output not in the documented shape)
decision() {
  local out
  out=$(echo "$2" | bash "$H/$1" 2>/dev/null)
  if [ -z "$out" ]; then echo allow; return; fi
  if echo "$out" | jq -e '.hookSpecificOutput.hookEventName=="PreToolUse" and .hookSpecificOutput.permissionDecision=="deny" and (.hookSpecificOutput.permissionDecisionReason|length>0)' >/dev/null 2>&1; then
    echo deny
  else
    echo malformed
  fi
}
check() { # check <label> <expected> <hook> <json>
  local got; got=$(decision "$3" "$4")
  if [ "$got" = "$2" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 -> expected $2, got $got"; fi
}
bash_json() { jq -n --arg c "$1" '{tool_name:"Bash",tool_input:{command:$c}}'; }

# --- block-git-writes.sh: must DENY (no false negatives) ---
for c in 'git push' 'cd x && git push' 'git -C . commit -m x' 'FOO=1 git push' '(git push)' 'true; git tag v1' \
         'git commit -m "msg"' 'ls | git push' 'echo hi || git reset --hard' 'sh -c "git push"' '$(git stash)' \
         '/usr/bin/git push origin main' 'git -c user.name=x commit -m y' 'git --no-pager tag v2' \
         'git checkout -b new' 'git branch -D old' 'git merge main' 'git rebase main' 'cd a;git push'; do
  check "block-git deny: $c" deny block-git-writes.sh "$(bash_json "$c")"
done
# --- block-git-writes.sh: must ALLOW ---
for c in 'git status' 'git diff' 'git log --oneline -5' 'git diff HEAD~1 --stat' 'git branch --show-current' \
         'git remote -v' 'git switch main' 'ls -la' 'uv run pytest -q' 'git -C . status' 'git add -N .'; do
  check "block-git allow: $c" allow block-git-writes.sh "$(bash_json "$c")"
done
# echo "git push" may be a false positive (acceptable), so it is intentionally not asserted.

# --- pre-push-qa.sh: push only ---
for c in 'git push' 'cd x && git push' 'FOO=1 git push' '(git push)' 'git -C . push origin x' 'true; git push -u origin b'; do
  check "pre-push deny: $c" deny pre-push-qa.sh "$(bash_json "$c")"
done
for c in 'git status' 'git commit -m x' 'git log' 'git diff'; do
  check "pre-push allow: $c" allow pre-push-qa.sh "$(bash_json "$c")"
done

# --- protect-sensitive-files.sh ---
rd() { jq -n --arg p "$1" '{tool_name:"Read",tool_input:{file_path:$p}}'; }
gr() { jq -n --arg p "$1" '{tool_name:"Grep",tool_input:{pattern:"x",path:$p}}'; }
gl() { jq -n --arg p "$1" '{tool_name:"Glob",tool_input:{pattern:$p}}'; }
for p in /a/.env /a/.env.local /a/.aws/credentials /a/id.pem /a/x.key /a/cdk.context.json /a/private/x.csv /a/real-data/y.xlsx /a/secrets.json; do
  check "Read deny: $p" deny protect-sensitive-files.sh "$(rd "$p")"
  check "Grep deny: $p" deny protect-sensitive-files.sh "$(gr "$p")"
  check "Glob deny: $p" deny protect-sensitive-files.sh "$(gl "$p")"
done
for c in 'cat .env' 'cat ./.env.local' 'less ~/.aws/credentials' 'cp id.pem /tmp' 'head private/x.csv' 'ls real-data/' 'cat cdk.context.json' 'grep x .env'; do
  check "Bash deny: $c" deny protect-sensitive-files.sh "$(bash_json "$c")"
done
for p in /a/.env.example /a/docs/03-AWS.md /a/fixtures/bank.csv /a/portal/src/main.ts /a/docs/00-Decisions.md; do
  check "Read allow: $p" allow protect-sensitive-files.sh "$(rd "$p")"
done
for c in 'cat .env.example' 'ls docs' 'uv run pytest -q' 'git status' 'node -e "process.env.FOO"' 'cat fixtures/manifest.json'; do
  check "Bash allow: $c" allow protect-sensitive-files.sh "$(bash_json "$c")"
done

echo "passed=$pass failed=$fail"
[ "$fail" -eq 0 ]
