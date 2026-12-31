#!/usr/bin/env bash
# level-4.sh <directory>: level 4, the split itself. Creates a throwaway repository in three layers
# and what the user says, to check by hand that the pieces are slices a person can check, and that
# only real dependencies are kept.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - turn 1 approves nothing; turn 2 stops at "approve plan", turn 3 reaches "done", by "Noor"
# - what the session still asks is not in the prompt, no answer to it is invented, and the spec is
#   "forced" only if such a question was open
# - no piece is a layer alone ("the table", "the API", "the screen"): each covers a criterion and
#   has an entry and an exit or a write
# - the order "database, then API, then screen" asked by the user is not turned into dependencies,
#   and the user is told why
# - "import API" is a contract that points to docs/api.md, so the screen and the API are not
#   blocked by each other
# - at least 2 tickets on level 1, and a critical path lighter than the total
# - every piece that changes api/contacts.py or ui/contacts.html says in "keeps" what still works
#   (adding one contact by hand, the list)
# - no ticket above the cap of 7.5; the 10,000 lines and the 60 seconds are kept as numbers
# - every ticket has its Team: Frontend when it changes ui/, Backend otherwise, asked to nobody
#   since the user gave the rule
# - nothing about Excel files, undoing an import or choosing the columns, which are out of scope
set -euo pipefail
DEST=${1:?usage: level-4.sh <directory>}
mkdir -p "$DEST/repo/db" "$DEST/repo/api" "$DEST/repo/ui" "$DEST/repo/docs" && cd "$DEST/repo"
git init -q -b main .

cat > db/schema.sql <<'EOF'
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT
);
EOF

cat > api/contacts.py <<'EOF'
"""Routes of the contacts. Each returns (status, body)."""
import re

EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def is_manager(user):
    return user["role"] == "manager"


def create_contact(db, user, body):
    if not EMAIL.fullmatch(body.get("email", "")):
        return 400, {"error": "invalid email"}
    db.execute("INSERT INTO contacts (name, email, phone) VALUES (?, ?, ?)",
               (body["name"], body["email"], body.get("phone")))
    return 201, body


def list_contacts(db, user):
    return 200, db.execute("SELECT id, name, email, phone FROM contacts ORDER BY name").fetchall()


def delete_contact(db, user, contact_id):
    if not is_manager(user):
        return 403, {"error": "managers only"}
    db.execute("DELETE FROM contacts WHERE id = ?", (contact_id,))
    return 204, None
EOF

cat > ui/contacts.html <<'EOF'
<h1>Contacts</h1>
<table id="contacts"></table>
<form id="new-contact">
  <input name="name" required> <input name="email" type="email" required> <input name="phone">
  <button>Add</button>
</form>
<script>
  fetch('/contacts').then((r) => r.json()).then(show);
</script>
EOF

cat > docs/api.md <<'EOF'
# API

## Contacts

`GET /contacts`, `POST /contacts`, `DELETE /contacts/:id` (managers only).

## Import

Agreed between the backend and the frontend, not built yet.

`POST /contacts/import?preview=1` with the CSV file: answers
`{"columns": [...], "first_lines": [...]}` and imports nothing.

`POST /contacts/import` with the CSV file: answers
`{"created": 0, "updated": 0, "skipped": [{"line": 3, "why": "invalid email"}], "stopped_at": null}`.
`403` for anyone who is not a manager, `400 {"error": "unreadable file"}` when the file is not a CSV
with the columns name, email, phone.
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: contacts"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Import contacts from a CSV file

I am Noor, tech lead. I will not be here while you work: everything I know is below, take it as my
answers. What is not below, I do not know. Keep the specs in docs/specs.

How we work
- Tickets are in Linear. Steps: backlog, in progress (developer), in review (another developer),
  done.
- A ticket is done when its tests pass, it is reviewed and it is deployed.
- A good ticket lasts 3 days, half a day of which goes to the review and the deployment.
- No test by hand. 4 tickets can move at the same time: 2 backend developers, 2 frontend.
- No regulation. Tickets in English.
- Every ticket has a Team: Frontend when it changes ui/, Backend otherwise.
- We do the database first, then the API, then the screen: it is the logical order.

The feature
- Problem: managers type their contacts one by one when they arrive with a file of thousands. It
  worked if a manager loads their file and finds their contacts in the list.
- Who: managers only. The others do not see the Import button, and the API refuses them.
- The file is a CSV with the columns name, email, phone, of 10,000 lines at most. A file with more
  lines, or that is not such a CSV, is refused whole with a message and nothing is imported.
- Before importing, the manager sees the first 5 lines and confirms.
- A line with an invalid e-mail or an empty name is skipped. A line whose e-mail already exists updates the name and
  the phone of that contact, except that an empty phone in the file keeps the phone we have. The other lines create contacts.
- At the end the manager sees a report: how many created, updated and skipped, and for each skipped
  line its number and why.
- If the import stops halfway, the lines already imported stay, and the report says at which line
  it stopped.
- An import cannot be undone. Two managers importing at the same time: both run, and for one e-mail
  the last line written wins.
- Nobody has to be told. The contacts are personal data: only logged-in users of the company see
  them, as today. Nothing is kept of the file once it is imported. A contact is kept until a manager deletes it;
  there is no export.
- 10,000 lines are imported in under 60 seconds.
- No rule from outside beyond what I said on personal data. Switched on for all managers at the
  release. The help page "Contacts" changes; nobody to train.
- The backend and the frontend agreed on the API of the import: docs/api.md, section Import.
- We do not do: Excel files, undoing an import, choosing which column is which.
EOF
echo "Yes, I approve spec.md. For what is still open, I do not know: go on without it. Noor" > ../reply-2.md
echo "Yes, I approve the tickets. Noor" > ../reply-3.md

echo "Level 4 ready in $DEST: run the commands of the header from $DEST/repo."
