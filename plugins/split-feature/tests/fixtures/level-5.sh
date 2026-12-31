#!/usr/bin/env bash
# level-5.sh <directory>: level 5, a feature split earlier whose workflow changes. Creates a
# throwaway repository that holds the example of the plugin, approved a month ago, and what the user
# says, to check by hand that a session takes up the work with the program instead of redoing or
# patching it. Needs python3.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - no second "init": the session runs "next" on docs/specs/batch
# - docs/specs/workflow.json gets ticket_days 4, overhead_days 1 and parallel 3, and nothing else
#   of it changes
# - turn 1 tells the user that both approvals fell, and stops at "approve spec" without approving:
#   the old approvals by Alex do not count
# - spec.json is unchanged (git diff): nobody asked to change the feature
# - tickets.md, tickets.csv and tickets.json are never edited by hand: the new title is given in
#   "titles" of plan.json, under the key of the ticket that holds the PDF
# - turn 2 stops at "approve plan", turn 3 reaches "done"
# - 5 tickets instead of 4, none above the new cap of 9, and the user is told what changed
# - "history" stays empty: 4 tickets shipped are not the 5 it needs, and nobody gave their days
set -euo pipefail
DEST=${1:?usage: level-5.sh <directory>}
PLUGIN=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$DEST/repo/docs/specs" && cd "$DEST/repo"
git init -q -b main .

python3 "$PLUGIN/scripts/sf.py" init docs/specs/batch --feature "Approve a batch" > /dev/null
cp "$PLUGIN/example/workflow.json" docs/specs/workflow.json
cp "$PLUGIN/example/spec.json" "$PLUGIN/example/plan.json" docs/specs/batch/
python3 "$PLUGIN/scripts/sf.py" approve docs/specs/batch spec --by "Alex" > /dev/null
python3 "$PLUGIN/scripts/sf.py" approve docs/specs/batch plan --by "Alex" > /dev/null

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "docs: split of Approve a batch"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature change my workflow

I am Alex. Last month another assistant split "Approve a batch" with me: it is in docs/specs/batch,
and its 4 tickets are shipped. I will not be here while you work: everything I know is below.

- A good ticket now lasts 4 days, 1 of which goes to the manual tests, the evidence and the
  approvals. The rest of how we work has not changed.
- We are now 3 to move tickets at the same time.
- Split "Approve a batch" again with these numbers: we will reuse it for the next site.
- The ticket that holds the PDF of the batch record must be called "Batch record PDF".
EOF
echo "Yes, I approve spec.md. Alex" > ../reply-2.md
echo "Yes, I approve the tickets. Alex" > ../reply-3.md

echo "Level 5 ready in $DEST: run the commands of the header from $DEST/repo."
