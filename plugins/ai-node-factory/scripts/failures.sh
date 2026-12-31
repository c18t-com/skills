#!/bin/sh
# Runs tasks of mise to the end and only shows what failed, so that everything can be fixed at once: failures.sh <task>...
cd "$(dirname "$0")/.." || exit 1
log=$(mktemp)
trap 'rm -f "$log"' EXIT
mise run --continue-on-error "$@" >"$log" 2>&1 && exit 0
failed=$(sed -nE 's/^\[([a-z:]+)\] exited with status.*/\1/p' "$log" | sort -u)
# mise itself failed.
[ -n "$failed" ] || tail -n 20 "$log"
for task in $failed; do
  echo "--- mise run $task"
  grep -F "[$task] " "$log" | sed -E 's/^\[[a-z:]+\] ?//' |
    grep -vE '^($|\$ |> |Finished in|exited with|ERROR task)|^ +at |✓|\(pass\)' | tail -n 50
done
exit 1
