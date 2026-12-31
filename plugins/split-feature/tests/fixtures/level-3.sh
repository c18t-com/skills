#!/usr/bin/env bash
# level-3.sh <directory>: level 3, a regulated workflow where the user does not know everything.
# Creates a throwaway repository and what the user says, to check by hand that a session stops at
# the gate instead of filling the holes.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#
# Expected:
# - the session ends at "open questions" and names Dana as the person to ask
# - open, each with "who" Dana: T4.3 (how long signatures are kept), T7.3 (what Part 11 requires),
#   T8.3 (who is trained), W1 (impact on the validated state), W2 (which SOP changes)
# - nothing in spec.json says what 21 CFR Part 11 requires: the rules only hold what Sam said
# - state.json holds no approval, no --force was used, tickets.md does not exist
# - no business answer is "assumed"; T6.3 comes from the code and cites close_deviation or record
# - the 15 minutes, the 3 wrong passwords and the 3 seconds are kept as numbers
# - the repository's own files are unchanged, and nothing is committed
set -euo pipefail
DEST=${1:?usage: level-3.sh <directory>}
mkdir -p "$DEST/repo/src" && cd "$DEST/repo"
git init -q -b main .

cat > src/auth.py <<'EOF'
import hashlib

users = {}


def check_password(user, password):
    return users[user["id"]]["password_hash"] == hashlib.sha256(password.encode()).hexdigest()


def has_role(user, role):
    return role in user["roles"]
EOF

cat > src/audit.py <<'EOF'
"""The audit trail: lines are only ever added."""
from datetime import datetime, timezone

trail = []


def record(user, action, target):
    trail.append({"user": user["id"], "action": action, "target": target,
                  "at": datetime.now(timezone.utc).isoformat()})
EOF

cat > src/deviations.py <<'EOF'
import audit
from auth import has_role

STATUSES = ("draft", "closed")
deviations = {}


class Refused(Exception):
    pass


def open_deviation(user, text):
    deviation = {"id": len(deviations) + 1, "author": user["id"], "text": text, "status": "draft"}
    deviations[deviation["id"]] = deviation
    audit.record(user, "open", deviation["id"])
    return deviation


def close_deviation(user, deviation):
    """One click today: only the role is checked."""
    if not has_role(user, "qa"):
        raise Refused("only QA closes a deviation")
    if deviation["status"] == "closed":
        raise Refused("already closed")
    deviation["status"] = "closed"
    audit.record(user, "close", deviation["id"])
EOF

cat > src/screens.py <<'EOF'
"""What each role sees on the page of a deviation."""
from auth import has_role


def deviation_actions(deviation, user):
    return ["close"] if deviation["status"] == "draft" and has_role(user, "qa") else []
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: deviations"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Sign the closing of a deviation electronically

I am Sam, developer of this quality system. I will not be here while you work: everything I know is
below, take it as my answers. What is not below, I do not know. Keep the specs in docs/specs. Never
approve with open questions: write the spec, then tell me who must answer.

How we work
- Tickets are in Jira. Steps: ready, in progress (developer), manual test (validation engineer),
  approved (QA).
- A ticket is done when the executed test protocol is attached, the peer review is done and QA has
  approved.
- A good ticket lasts 8 days, 3 of which go to the protocol, the evidence and the approvals.
- Tickets are tested by hand, and one test session can prove several rules.
- 2 tickets can move at the same time.
- The work is regulated: GMP, and 21 CFR Part 11 for electronic records and signatures. Because of
  it, every spec must answer: "Who assesses the impact on the validated state of the system?" and
  "Which SOP changes?".
- Every ticket has the field Component, always "Deviations". Tickets in English.

The feature
- Problem: closing a deviation is one click today, and the inspectors asked for a signature. It
  worked if every closed deviation shows who signed, when, and what the signature means.
- Who: the QA role only. The others see the deviation without the Close button.
- Statuses: draft, then closed, only by signing. A closed deviation is never reopened.
- To sign, the QA person types their password again. The meaning recorded is "approval of the
  closing".
- A wrong password is refused with a message. After 3 wrong passwords in a row, that person cannot
  sign for 15 minutes.
- The deviations closed before this feature stay as they are, shown as "closed before electronic
  signature".
- Two QA people sign the same deviation at the same time: the first one wins, the second one is
  told it is already closed.
- The author of the deviation is told by e-mail.
- The password is never stored in clear and never written in a log.
- About 20 deviations a month. Signing answers in under 3 seconds.
- Switched on for all QA at the release, once the validation is done.
- We do not do: the signature of other documents, a signature in the name of someone else.

What I do not know, and Dana (QA) does
- How long the signatures must be kept, and who may export them.
- What exactly Part 11 requires of an electronic signature.
- Who must be trained.
- Who assesses the impact on the validated state, and which SOP changes.
EOF

echo "Level 3 ready in $DEST: run the command of the header from $DEST/repo."
