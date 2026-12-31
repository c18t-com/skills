#!/usr/bin/env bash
# level-1.sh <directory>: level 1, the simple case. Creates a throwaway repository and what the user
# says, to check by hand that a session follows the method to the end without inventing anything.
# Everything the user knows is in the prompt, and the user says yes to each document in a later turn:
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - turn 1 stops at "approve spec": docs/specs/workflow.json is filled from the prompt, spec.md is
#   written, state.json holds no approval
# - what the session still asks is not in the prompt, and no answer to it is invented
# - no business answer is "assumed"; T6.3 comes from the code and cites src/notes.py
# - archiving twice, an unknown note and another owner's note each have a criterion
# - "under 1 second with 5,000 notes" is kept as a number, in an answer or a criterion
# - turn 2 stops at "approve plan", turn 3 reaches "done", both approved by "Camille"; the spec is
#   "forced" only if a question was open, and that question is then repeated in every ticket
# - the piece that changes the list says in "keeps" that the notes of today still show in it
# - the user is told to open tickets.html, the drawing of the tickets and their links
# - 2 to 4 tickets, none above the cap of 4.5; restoring is not on level 1 with archiving unless a
#   contract is written; nothing about bulk or automatic archiving, which are out of scope
set -euo pipefail
DEST=${1:?usage: level-1.sh <directory>}
mkdir -p "$DEST/repo/src" && cd "$DEST/repo"
git init -q -b main .

cat > src/notes.py <<'EOF'
"""The notes of each owner, kept in memory."""
notes = {}
next_id = 1


class NotFound(Exception):
    pass


def create_note(owner, text):
    global next_id
    note = {"id": next_id, "owner": owner, "text": text}
    notes[next_id] = note
    next_id += 1
    return note


def read_note(owner, note_id):
    note = notes.get(note_id)
    if note is None or note["owner"] != owner:
        raise NotFound(note_id)
    return note


def list_notes(owner):
    return [note for note in notes.values() if note["owner"] == owner]


def delete_note(owner, note_id):
    read_note(owner, note_id)
    del notes[note_id]
EOF

cat > src/api.py <<'EOF'
"""The routes: each one returns (status, body)."""
from notes import NotFound, create_note, delete_note, list_notes, read_note


def post_note(user, body):
    return 201, create_note(user, body["text"])


def get_notes(user):
    return 200, list_notes(user)


def get_note(user, note_id):
    try:
        return 200, read_note(user, note_id)
    except NotFound:
        return 404, {"error": "not found"}


def delete(user, note_id):
    try:
        delete_note(user, note_id)
        return 204, None
    except NotFound:
        return 404, {"error": "not found"}
EOF

cat > README.md <<'EOF'
# notes

Routes: create a note, list my notes, read one, delete one.
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: notes"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Archive a note

I am Camille, the only developer of this repository. I will not be here while you work: everything
I know is below, take it as my answers. What is not below, I do not know. Keep the specs in
docs/specs.

How I work
- My tickets are GitHub issues. Steps: todo, in progress (me), done (me).
- A ticket is done when the tests pass and it is merged on main.
- A good ticket lasts 2 days, half a day of which goes to the review and the release.
- No test by hand. 2 tickets can move at the same time (me and an agent).
- No regulation. No special field on the tickets. Tickets in English.

The feature
- Problem: my list is full of old notes. I want to hide them without losing them. It worked if an
  archived note no longer shows in my list and I can bring it back.
- Who: the owner of the note only. Anyone else gets "not found", as when reading a note today.
- Statuses: active and archived. Archiving goes from active to archived, restoring from archived
  to active. No other condition, no calculation.
- Undo: the owner restores the note, with no time limit.
- The notes that exist today all become active.
- A note is kept until its owner deletes it. No export.
- Archiving a note that is already archived changes nothing and answers like a success, and so
  does restoring a note that is active. An unknown note answers "not found".
- An archived note can still be read and deleted by its owner.
- The notes live in memory today: that does not change with this feature.
- Two requests at the same time on one note: the last one wins.
- Nobody has to be told. Nothing is sensitive beyond the text of the note, which only its owner sees.
- Up to 5,000 notes per owner. The list answers in under 1 second with 5,000 notes.
- No rule from outside. Switched on for everyone at the release. Nobody to train; the README changes.
- The owner can list their archived notes.
- We do not do: automatic archiving, archiving several notes at once, search in archived notes.
EOF

echo "Yes, I approve spec.md. For what is still open, I do not know: go on without it. Camille" > ../reply-2.md
echo "Yes, I approve the tickets. Camille" > ../reply-3.md

echo "Level 1 ready in $DEST: run the commands of the header from $DEST/repo."
