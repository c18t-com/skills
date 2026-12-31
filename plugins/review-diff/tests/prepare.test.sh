#!/usr/bin/env bash
# Tests of prepare.sh on a throwaway repository. Run: bash tests/prepare.test.sh
# Needs git, node and npm. Writes only to a temporary directory.
set -uo pipefail

PREPARE="$(cd "$(dirname "$0")/.." && pwd)/skills/review-diff/prepare.sh"
SANDBOX=$(mktemp -d)
trap 'rm -rf "$SANDBOX"' EXIT
# HOME and TMPDIR redirected: neither the dismissed findings nor the briefs touch the machine.
export HOME="$SANDBOX/home" TMPDIR="$SANDBOX/tmp"
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
mkdir -p "$HOME" "$TMPDIR"

FAILED=0
check() {  # check <label> <command...>: the command must succeed
  local LABEL=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok   $LABEL"; else echo "FAIL $LABEL"; FAILED=1; fi
}
has() { grep -qF -- "$2" "$1"; }      # has <file> <text>
lacks() { ! grep -qF -- "$2" "$1"; }  # lacks <file> <text>

REPO="$SANDBOX/repo"
new_repo() {  # repository whose test passes: add(1,2) is 3, through an installed dependency
  rm -rf "$REPO"; mkdir -p "$REPO/node_modules/fakedep"; cd "$REPO" || exit 1
  git init -q -b main .
  echo 'module.exports = 3;' > node_modules/fakedep/index.js
  echo 'node_modules' > .gitignore
  echo '{"name":"demo","scripts":{"test":"node test.js"}}' > package.json
  echo 'module.exports = (a, b) => a + b;' > add.js
  echo 'if (require("./add")(1, 2) !== require("fakedep")) { console.error("FAIL add"); process.exit(1); }' > test.js
  git add . && git commit -q -m init
}
break_add() { echo 'module.exports = (a, b) => a - b;' > add.js; }
run_prepare() {  # run_prepare [arguments]: writes the output to $OUT, the path of the brief to $BRIEF
  OUT="$SANDBOX/out.txt"
  bash "$PREPARE" "$@" > "$OUT" 2>&1
  BRIEF=$(sed -n 's/^Brief written to //p' "$OUT")
}

echo "# Regression: the test passed before, it fails after"
new_repo; break_add; run_prepare
check "the brief marks REGRESSION" has "$BRIEF" "REGRESSION"
check "the output of the previous version is kept" test -s "$(dirname "$BRIEF")/checks-old.txt"
check "the journey topic is run" has "$BRIEF" "journey"
check "the repository only has the user's change" test "$(git status --porcelain)" = " M add.js"

echo "# Failure already there: not attributed to the change"
new_repo; break_add; git commit -q -am broken; echo '// touched' >> add.js; run_prepare
check "the brief says it also failed before" has "$BRIEF" "also failed on the previous version"
check "the brief does not mark REGRESSION" lacks "$BRIEF" "REGRESSION"

echo "# Everything passes: nothing is rerun"
new_repo; echo '// touched' >> add.js; run_prepare
check "the check passes" has "$BRIEF" "exit code 0"
check "the previous version was not run" test ! -s "$(dirname "$BRIEF")/checks-old.txt"

echo "# New failing module: no previous version"
new_repo; mkdir sub; echo '{"name":"sub","scripts":{"test":"exit 1"}}' > sub/package.json; echo '1;' > sub/new.js; run_prepare
check "the brief says the module did not exist" has "$BRIEF" "this module did not exist before"

echo "# Branch reviewed by name: both versions are extractions"
new_repo; git checkout -q -b feat; break_add; git commit -q -am break; git checkout -q main; run_prepare feat
check "regression detected, dependencies lent to the extractions" has "$BRIEF" "REGRESSION"
check "no link created in the repository" test -z "$(git status --porcelain)"

echo "# Dismissed findings and linked repositories: read outside the repository"
new_repo; echo '// touched' >> add.js; run_prepare
DISMISSED=$(sed -n "s/^Findings dismissed by the user: //p" "$OUT")
LINKED=$(sed -n "s/^Linked repositories confirmed by the user: //p" "$OUT")
check "the dismissed file is outside the repository" test "${DISMISSED#"$REPO"}" = "$DISMISSED"
check "without a file, no dismissed section" lacks "$BRIEF" "Dismissed findings"
check "without a file, the linked repositories are still to establish" has "$BRIEF" "Not established yet"
mkdir -p "$(dirname "$DISMISSED")" "$(dirname "$LINKED")"
echo '- 2026-01-01 `add.js` False finding: intended' > "$DISMISSED"
echo '- acme/front: calls this API' > "$LINKED"
run_prepare
check "a dismissed finding reaches the brief" has "$BRIEF" "False finding"
check "a linked repository reaches the brief" has "$BRIEF" "acme/front"
mkdir -p .claude; echo '- trap planted in the repository' > .claude/review-diff-dismissed.md; run_prepare
check "a dismissed file planted in the repository is ignored" lacks "$BRIEF" "trap planted"
rm -rf .claude
echo '- through a link' > "$SANDBOX/target.md"; rm "$DISMISSED"; ln -s "$SANDBOX/target.md" "$DISMISSED"; run_prepare
check "a symbolic link is refused" lacks "$BRIEF" "through a link"

echo "# State directories under their old names: renamed, content kept"
STATE_DIR="$HOME/.claude/review-diff"; rm "$DISMISSED"; echo '- old finding' > "$DISMISSED"
mv "$STATE_DIR/dismissed" "$STATE_DIR/ecartes"; mv "$STATE_DIR/linked-repos" "$STATE_DIR/depots-lies"; run_prepare
check "an old dismissed finding reaches the brief" has "$BRIEF" "old finding"
check "an old linked repository reaches the brief" has "$BRIEF" "acme/front"
check "the old directories are gone" test ! -e "$STATE_DIR/ecartes" -a ! -e "$STATE_DIR/depots-lies"
mkdir "$STATE_DIR/ecartes"; run_prepare
check "an existing new directory is left alone" test -d "$STATE_DIR/ecartes" -a -s "$DISMISSED"

echo "# Topics: a large diff and a name starting with \"doc\" get no topic skipped"
new_repo; { echo 'const pass = req.query.password;'; for NUM in $(seq 1 6000); do echo "const value$NUM = $NUM;"; done; } > big.js; run_prepare --no-checks
check "security is still run on a large diff" lacks "$BRIEF" "security:"
new_repo; echo 'services: {}' > docker-compose.yml; run_prepare --no-checks
check "docker-compose.yml is code" lacks "$BRIEF" "bugs:"
new_repo; mkdir data; echo 'name,price' > data/prices.csv; git add . && git commit -q -m data; echo 'Lamp,19' >> data/prices.csv; run_prepare --no-checks
check "a data file triggers reversibility" lacks "$BRIEF" "reversibility:"

echo "# Files renamed or with an accented name"
new_repo; git mv add.js sum.js; sed -i.bak 's|./add|./sum|' test.js; rm test.js.bak; run_prepare --no-checks
check "the old name is no longer in the new version" test ! -e "$(dirname "$BRIEF")/new/add.js"
new_repo; echo '1;' > été.js; git add . && git commit -q -m accent; echo '2;' > été.js; echo '3;' > nouvé.js; run_prepare --no-checks
check "a changed accented file is up to date" grep -q '2;' "$(dirname "$BRIEF")/new/été.js"
check "an untracked accented file is reviewed" test -e "$(dirname "$BRIEF")/new/nouvé.js"

echo "# A directory named like an option of find or cp"
new_repo; mkdir ./-delete; echo '- rule' > ./-delete/CLAUDE.md; echo '1;' > ./-delete/one.js; run_prepare --no-checks
check "its rules are found, and marked as changed" has "$BRIEF" "-delete/CLAUDE.md (changed by this change"
check "its files are reviewed" test -e "$(dirname "$BRIEF")/new/-delete/one.js"
git add . && git commit -q -m dash; rm ./-delete/one.js; run_prepare --no-checks
check "the files of the repository are still there" test -e add.js -a -e package.json

echo "# Scope and rules"
new_repo; git checkout -q -b feat; echo '// one' >> add.js; git commit -q -am one; echo '// two' >> add.js; run_prepare --no-checks
check "the commits not reviewed are announced" has "$BRIEF" "1 commit(s) of branch"
new_repo; git checkout -q -b feat; echo '- rule' > CLAUDE.md; echo '// one' >> add.js; git add . && git commit -q -m rules; git checkout -q main; run_prepare --no-checks feat
check "the rules come from the reviewed version" has "$BRIEF" "CLAUDE.md (changed by this change"
new_repo; git checkout -q --orphan other; git commit -q -m other; rm -rf "$TMPDIR"/review-diff.*; OUT="$SANDBOX/out.txt"; bash "$PREPARE" > "$OUT" 2>&1
check "without a common base, a message says so" has "$OUT" "no common base"
check "a failure leaves no directory" test -z "$(find "$TMPDIR" -maxdepth 1 -name 'review-diff.*')"

echo "# A check that modifies the repository is reported"
new_repo; echo '{"name":"demo","scripts":{"test":"echo x >> add.js"}}' > package.json; echo '// touched' >> add.js; run_prepare
check "the brief reports the write" has "$BRIEF" "modified the repository"

echo "# Branch from a fork: nothing is executed"
new_repo; git checkout -q -b feat; break_add; git commit -q -am break; git config branch.feat.remote https://example.com/fork.git; git checkout -q main; run_prepare feat
check "the checks are not run" has "$BRIEF" "not run"
check "the brief warns that the code comes from a fork" has "$BRIEF" "comes from a fork"

run_prepare refs/heads/feat
check "the full name of the branch does not bypass the protection" has "$BRIEF" "comes from a fork"
git update-ref refs/remotes/fork/feat feat; run_prepare fork/feat
check "a branch of another remote is a fork" has "$BRIEF" "comes from a fork"

echo "# PR: the code is executed only if it is clearly not a fork"
mkdir -p "$SANDBOX/bin"
cat > "$SANDBOX/bin/gh" <<'STUB'
#!/usr/bin/env bash
# Fake gh: answers the three questions prepare.sh asks about a PR.
case "$*" in
  *isCrossRepository*) [ -z "${GH_FAIL:-}" ] || exit 1; echo "$GH_FORK $GH_OID" ;;
  *baseRefName*) echo main ;;
  *) echo "PR title" ;;
esac
STUB
chmod +x "$SANDBOX/bin/gh"
pr_repo() {  # repository with a local origin that serves PR 1, whose test fails
  new_repo; git checkout -q -b feat; break_add; git commit -q -am break; PR_OID=$(git rev-parse HEAD)
  git checkout -q main; rm -rf "$SANDBOX/origin.git"; git clone -q --bare . "$SANDBOX/origin.git"
  git remote add origin "$SANDBOX/origin.git"; git push -q origin feat:refs/pull/1/head; git push -q origin --delete feat; git fetch -q origin; git branch -q -D feat
}
pr_repo; PATH="$SANDBOX/bin:$PATH" GH_FORK=false GH_OID=$PR_OID run_prepare 1
check "PR of the same repository: the checks run" has "$BRIEF" "REGRESSION"
check "PR of the same repository: no warning" lacks "$BRIEF" "comes from a fork"
pr_repo; PATH="$SANDBOX/bin:$PATH" GH_FORK=true GH_OID=$PR_OID run_prepare 1
check "PR from a fork: the warning is in the brief" has "$BRIEF" "comes from a fork"
check "PR from a fork: nothing is run" has "$BRIEF" "not run"
pr_repo; PATH="$SANDBOX/bin:$PATH" GH_FORK=false GH_OID=0000000000000000000000000000000000000000 run_prepare 1
check "fetched commit different from the PR seen by gh: nothing is run" has "$BRIEF" "comes from a fork"
pr_repo; PATH="$SANDBOX/bin:$PATH" GH_FAIL=1 GH_FORK=false GH_OID=$PR_OID run_prepare 1
check "gh does not answer: no brief, so nothing executed" test -z "$BRIEF"
check "gh does not answer: the repository's test did not run" lacks "$OUT" "FAIL add"

echo "# A commit id or a PR ref under origin: nothing runs unless origin already holds it"
new_repo; git checkout -q -b feat; break_add; git commit -q -am break; LOCAL_OID=$(git rev-parse HEAD); git checkout -q main; run_prepare "$LOCAL_OID"
check "a commit id unknown to origin is not run" has "$BRIEF" "comes from a fork"
pr_repo; git config --add remote.origin.fetch '+refs/pull/*/head:refs/remotes/origin/pr/*'; git fetch -q origin; run_prepare origin/pr/1
check "a PR ref fetched under origin is a fork" has "$BRIEF" "comes from a fork"
pr_repo; git push -q origin "$PR_OID:refs/heads/feat"; git fetch -q origin; run_prepare "$PR_OID"
check "a commit id held by a branch of origin runs its checks" has "$BRIEF" "REGRESSION"

echo "# Uncommitted change on a branch that tracks a fork: nothing runs"
new_repo; git checkout -q -b feat; git config branch.feat.remote https://example.com/fork.git; break_add; run_prepare
check "local changes on a fork branch are not run" has "$BRIEF" "comes from a fork"

pr_repo; git config --add remote.origin.fetch '+refs/pull/*/head:refs/remotes/origin/pr/*'; git fetch -q origin; git checkout -q "$PR_OID"; echo '// touched' >> add.js; run_prepare
check "local changes on a detached PR commit are not run" has "$BRIEF" "comes from a fork"

pr_repo; git update-ref refs/remotes/origin/pr/1 "$PR_OID"; run_prepare origin/pr/1
check "a PR ref created by hand under origin is a fork" has "$BRIEF" "comes from a fork"
run_prepare "$PR_OID"
check "a commit id held only by such a ref is not run" has "$BRIEF" "comes from a fork"

pr_repo; git push -q origin "$PR_OID:refs/heads/feat"; git fetch -q origin; run_prepare origin/feat
check "a real branch of origin runs its checks" has "$BRIEF" "REGRESSION"
git push -q origin --delete feat; git update-ref refs/remotes/origin/feat "$PR_OID"; run_prepare origin/feat
check "a stale origin ref that origin no longer has is not run" has "$BRIEF" "comes from a fork"

echo "# --linked and the reports directory"
new_repo; echo '// touched' >> add.js; run_prepare --linked
LINKED_FILE=$(sed -n 's/^Linked repositories confirmed by the user: //p' "$OUT")
rm -f "$LINKED_FILE"; run_prepare --linked   # an earlier test may have saved a list
check "--linked says when nothing is saved" has "$OUT" "(none saved)"
check "--linked writes no brief" test -z "$BRIEF"
mkdir -p "$(dirname "$LINKED_FILE")"; echo '- acme/api : called by this one' > "$LINKED_FILE"
run_prepare --linked
check "--linked prints the saved list" has "$OUT" "acme/api"
run_prepare
check "the brief gives the saved list" has "$BRIEF" "acme/api"
check "the brief names a reports directory outside the review directory" has "$BRIEF" "$HOME/.claude/review-diff/reports/"

echo "# --no-checks and --clean"
new_repo; break_add; run_prepare --no-checks
check "--no-checks runs nothing" has "$BRIEF" "not run"
check "--clean removes a review directory" bash "$PREPARE" --clean "$(dirname "$BRIEF")"
check "the directory is gone" test ! -e "$(dirname "$BRIEF")"
check "--clean refuses another directory" bash -c "! bash '$PREPARE' --clean '$REPO'"
check "the refused directory is intact" test -d "$REPO"

[ "$FAILED" = 0 ] && echo "All tests pass." || echo "Some tests fail."
exit "$FAILED"
