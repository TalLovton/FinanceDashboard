#!/usr/bin/env bash
# Design-system consistency check (docs/06-Design-System.md §15.3). Usage: check-design-tokens.sh [dir]
# Fails on: colour literals outside tokens.css, physical direction classes, arbitrary Tailwind values,
# inline style colours. Test files and the generated API types are skipped.
set -u
DIR="${1:-src}"
FAIL=0
INC=(--include='*.ts' --include='*.tsx' --include='*.css' --include='*.html')
EXC=(--exclude=tokens.css --exclude=api.ts --exclude='*.test.ts' --exclude='*.test.tsx' --exclude-dir=test)

scan() { # label, pattern
  local out
  out=$(grep -rnE "${INC[@]}" "${EXC[@]}" -e "$2" "$DIR" 2>/dev/null)
  if [ -n "$out" ]; then
    echo "✗ $1"; echo "$out" | sed 's/^/    /'; FAIL=1
  fi
}

DELIM='(^|[[:space:]"'"'"'`:])'
scan "colour literal (hex) outside tokens.css" '#[0-9a-fA-F]{3,8}([^0-9a-zA-Z_-]|$)'
scan "colour function (rgb/hsl/oklch) outside tokens.css" '(rgba?|hsla?|oklch|oklab|lch|lab)\('
scan "physical direction class (use logical: ms-/me-/ps-/pe-/start-/end-/text-start)" \
  "${DELIM}-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br)-[0-9a-z\[]"
scan "physical text alignment (use text-start / text-end)" "${DELIM}text-(left|right)([^a-z-]|$)"
scan "arbitrary Tailwind value (add a token instead)" \
  "${DELIM}-?[a-z][a-z-]*-\[(-?[0-9.]+(px|rem|em|%|vh|vw|ch|deg|ms|s)?\]|var\(|calc\(|min\(|max\(|#|rgb)"
scan "inline style colour" 'style=(\{\{[^}]*(color|background|border|fill|stroke)|"[^"]*(color|background))'

if [ "$FAIL" -ne 0 ]; then echo "check:ds FAILED"; exit 1; fi
echo "check:ds ok ($DIR)"
