#!/bin/sh
# Stop: gives Claude what the fast checks find in what it changed. Ci runs the whole of them.
# Already sent back once: it may need the developer.
[ "$(jq -r '.stop_hook_active')" = true ] && exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -n "$(git status --porcelain)" ] || exit 0

scripts/failures.sh lint ::: typecheck >&2 && exit 0
echo "These checks fail on what is not committed yet: fix the cause, never the check. When this comes from someone else's work in progress, say so instead." >&2
exit 2
