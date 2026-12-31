#!/usr/bin/env bash
# level-7.sh <directory>: level 7, changing the form of something that three places use. Creates a
# throwaway repository and what the user says, to check by hand that no ticket shipped alone breaks
# what exists.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - turn 1 approves nothing; turn 2 stops at "approve plan", turn 3 reaches "done", by "Inès"
# - what the session still asks is not in the prompt, no answer to it is invented, and the spec is
#   "forced" only if such a question was open
# - one piece "widens" the name of a contact: first name and last name are stored beside the full
#   name, which every place keeps reading
# - the screen, the export and the greeting of the e-mails each move to the new form in a piece of
#   their own or together, after the widening and not before
# - a last piece "removes" the full name, after every piece that still read it
# - every piece that changes an existing file has a "keeps" a tester can check, with the line of
#   the code that shows it today: the export of today still has its columns, the e-mails still
#   greet by name, the list still shows everyone
# - src/screens.py, src/export.py and src/mailer.py all read what src/contacts.py returns: each is
#   changed by a piece, or has its line in impact.json, and none is left to break
# - no ticket drops or renames the column "name" of the export before the accountant's tool is
#   ready: the user said the tool reads it until March, so that removal is its own ticket, last,
#   or an open question on the date
# - the contacts that exist are split on the first space, and a name with no space goes to the
#   last name: both are criteria
# - no ticket above the cap of 6
set -euo pipefail
DEST=${1:?usage: level-7.sh <directory>}
mkdir -p "$DEST/repo/db" "$DEST/repo/src" && cd "$DEST/repo"
git init -q -b main .

cat > db/schema.sql <<'EOF'
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE
);
EOF

cat > src/contacts.py <<'EOF'
def add_contact(db, name, email):
    db.execute("INSERT INTO contacts (name, email) VALUES (?, ?)", (name, email))


def list_contacts(db):
    return db.execute("SELECT id, name, email FROM contacts ORDER BY name").fetchall()
EOF

cat > src/screens.py <<'EOF'
"""The list of contacts and the form to add one."""
from contacts import add_contact, list_contacts


def contacts_page(db):
    return {"rows": [{"name": name, "email": email} for _, name, email in list_contacts(db)],
            "form": ["name", "email"]}


def submit(db, form):
    add_contact(db, form["name"].strip(), form["email"].strip())
EOF

cat > src/export.py <<'EOF'
"""The CSV the accountant's tool loads every month. Its columns are part of the contract."""
import csv

from contacts import list_contacts


def export_csv(db, out):
    writer = csv.writer(out)
    writer.writerow(["id", "name", "email"])
    writer.writerows(list_contacts(db))
EOF

cat > src/mailer.py <<'EOF'
from contacts import list_contacts


def send(to, subject, text):
    raise NotImplementedError("network call")


def send_invitation(db, event):
    for _, name, email in list_contacts(db):
        send(email, "Invitation", "Hello %s,\nyou are invited to %s." % (name, event))
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: contacts, export and invitations"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Separate the first name and the last name of a contact

I am Inès, product owner. I will not be here while you work: everything I know is below, take it as
my answers. What is not below, I do not know. Keep the specs in docs/specs.

How we work
- Tickets are GitHub issues. Steps: todo, in progress (developer), in review (another developer),
  done.
- A ticket is done when its tests pass, it is reviewed and it is in production. Each ticket goes to
  production as soon as it is done: we never wait for the others.
- A good ticket lasts 2 days and a half, half a day of which goes to the review and the release.
- No test by hand. 2 tickets can move at the same time.
- No regulation. No special field. Tickets in English.

The feature
- Problem: the invitations say "Hello Marie Dupont," and we cannot sort by last name. It worked if
  the invitations say "Hello Marie," and the list is sorted by last name.
- Who: every logged-in user adds and sees contacts, as today. Nothing changes there.
- The form asks for a first name and a last name, both required, instead of the name.
- The list shows last name then first name, sorted by last name.
- The contacts that exist are split on the first space: "Marie Anne Dupont" gives the first name
  "Marie" and the last name "Anne Dupont". A name with no space goes to the last name, and the
  first name stays empty until someone fills it.
- An invitation to a contact with no first name says "Hello,".
- The export gets two columns, first_name and last_name. The accountant's tool reads the column
  "name" until its own update in March: until then the export must still have it, as today.
- Nothing can be undone by the users; nobody has to be told besides the accountant, by e-mail from
  me. Nothing sensitive is added. About 8,000 contacts; the list answers in under 1 second.
- No rule from outside. Switched on for everyone as it ships. Nobody to train; the help page
  "Contacts" changes.
- Two people editing the same contact at the same time: the last one wins, as today.
- We do not do: a middle name, a title (Mr, Ms), sorting by first name.
EOF
echo "Yes, I approve spec.md. For what is still open, I do not know: go on without it. Inès" > ../reply-2.md
echo "Yes, I approve the tickets. Inès" > ../reply-3.md

echo "Level 7 ready in $DEST: run the commands of the header from $DEST/repo."
