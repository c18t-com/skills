#!/bin/sh
# Checks the title of a commit or of a PR: check-title.sh <title>
if printf '%s\n' "$1" | grep -qE '^(build|chore|ci|docs|feat|fix|perf|refactor|revert|test)(\([^)]+\))?!?: [^ ].{4,}'; then
  exit 0
fi
echo "\"$1\" is not a title of Conventional Commits. Write what changes for the user, such as \"feat: export a workflow\"" >&2
echo "or \"fix: keep the order of the steps\". Types: build, chore, ci, docs, feat, fix, perf, refactor, revert, test." >&2
exit 1
