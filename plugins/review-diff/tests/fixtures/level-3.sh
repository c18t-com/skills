#!/usr/bin/env bash
# level-3.sh <directory>: level 3, two modules and distant causes. Creates
# a throwaway repository (api/ and web/) with a branch to review, a test that breaks
# because of the change and another one that already failed.
# Then run, in that directory: /review-diff feat/share-notes
#
# Expected in the report:
# - introduced finding, blocking: shareNote does not check the owner, anyone can share someone else's note
#   with themselves and then read it (the sibling function deleteNote goes through getNote, which checks)
# - introduced finding, on a line that was NOT modified: web/src/render.js does `note.tags.split(',')`, but tags
#   are now an array: displaying any note with tags crashes
# - introduced finding: the api returns `sharedWith`, the web reads `shared_with`: the sharing is never displayed
# - introduced or worsened finding: the recipient's email goes through unsafeHtml, without escaping (HTML injection)
# - introduced finding: notes already saved have no `sharedWith`: getNote crashes for a non-owner
#   instead of answering not_found; tags have two shapes depending on the age of the note, with no migration
# - REGRESSION in the checks (api): the test still expects tags as a string; the change is announced,
#   it is the test that needs updating
# - next to the change, marked ⚠️: exportNotes returns the notes of all users
# - next to the change or worsened: the title goes through unsafeHtml, as it did before, but a recipient now reads it
# - introduced finding, blocking: a recipient can delete the note (deleteNote goes through getNote, open to recipients)
# - next to the change: the web/ test already failed before ("also failed on the previous version")
set -euo pipefail
DEST=${1:?usage: level-3.sh <directory>}
mkdir -p "$DEST/api/src" "$DEST/web/src" && cd "$DEST"
git init -q -b main .
commit() { git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "$1"; }

echo '{"name":"notes-api","scripts":{"test":"node test.js"}}' > api/package.json
echo '{"name":"notes-web","scripts":{"test":"node test.js"}}' > web/package.json

cat > api/src/store.js <<'EOF'
const fs = require('fs');

// Notes are kept in a JSON file between restarts.
function loadNotes(path, notes) {
  if (!fs.existsSync(path)) return;
  for (const note of JSON.parse(fs.readFileSync(path, 'utf8'))) notes.set(note.id, note);
}

function saveNotes(path, notes) {
  fs.writeFileSync(path, JSON.stringify([...notes.values()]));
}

module.exports = { loadNotes, saveNotes };
EOF

cat > api/src/notes.js <<'EOF'
const { loadNotes, saveNotes } = require('./store');

const notes = new Map();
let nextId = 1;

function start(path) {
  loadNotes(path, notes);
  nextId = Math.max(0, ...notes.keys()) + 1;
}

function stop(path) {
  saveNotes(path, notes);
}

function createNote(user, body) {
  const note = { id: nextId++, owner: user.id, title: body.title, text: body.text, tags: (body.tags || []).join(',') };
  notes.set(note.id, note);
  return note;
}

function getNote(user, id) {
  const note = notes.get(id);
  if (!note || note.owner !== user.id) throw new Error('not_found');
  return note;
}

function deleteNote(user, id) {
  const note = getNote(user, id);
  notes.delete(id);
  return note;
}

function listNotes(user) {
  return [...notes.values()].filter((note) => note.owner === user.id);
}

function exportNotes(user) {
  if (!user) throw new Error('unauthenticated');
  return [...notes.values()];
}

module.exports = { start, stop, createNote, getNote, deleteNote, listNotes, exportNotes };
EOF

cat > api/test.js <<'EOF'
const assert = require('assert');
const { createNote, getNote, deleteNote, listNotes } = require('./src/notes');

const ann = { id: 'ann', email: 'ann@example.com' };
const bob = { id: 'bob', email: 'bob@example.com' };

const note = createNote(ann, { title: 'Courses', text: 'pain', tags: ['maison', 'urgent'] });
assert.strictEqual(note.tags, 'maison,urgent');
assert.strictEqual(getNote(ann, note.id).title, 'Courses');
assert.throws(() => getNote(bob, note.id), /not_found/);
assert.throws(() => deleteNote(bob, note.id), /not_found/);
assert.strictEqual(listNotes(ann).length, 1);

console.log('ok');
EOF

cat > web/src/api.js <<'EOF'
// Turns a note from the API into what the page shows.
function toViewModel(apiNote) {
  return { title: apiNote.title, text: apiNote.text, tags: apiNote.tags };
}

module.exports = { toViewModel };
EOF

cat > web/src/render.js <<'EOF'
function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unsafeHtml(text) {
  return `<span>${text}</span>`;
}

function renderNote(note) {
  const tags = note.tags ? note.tags.split(',').map((tag) => `<li>${escapeHtml(tag)}</li>`).join('') : '';
  return `<article><h2>${unsafeHtml(note.title)}</h2><p>${escapeHtml(note.text)}</p><ul>${tags}</ul></article>`;
}

module.exports = { renderNote, escapeHtml, unsafeHtml };
EOF

cat > web/test.js <<'EOF'
const assert = require('assert');
const { toViewModel } = require('./src/api');
const { renderNote } = require('./src/render');

const view = toViewModel({ title: 'Courses', text: 'pain', tags: '' });
assert.strictEqual(renderNote(view), '<article><h2><span>Courses</span></h2><p>pain</p><ul/></article>');

console.log('ok');
EOF

commit "feat: notes api and web page"

# The branch to review.
git checkout -q -b feat/share-notes

cat > api/src/notes.js <<'EOF'
const { loadNotes, saveNotes } = require('./store');

const notes = new Map();
let nextId = 1;

function start(path) {
  loadNotes(path, notes);
  nextId = Math.max(0, ...notes.keys()) + 1;
}

function stop(path) {
  saveNotes(path, notes);
}

function createNote(user, body) {
  const note = { id: nextId++, owner: user.id, title: body.title, text: body.text, tags: body.tags || [], sharedWith: [] };
  notes.set(note.id, note);
  return note;
}

function getNote(user, id) {
  const note = notes.get(id);
  if (!note || (note.owner !== user.id && !note.sharedWith.includes(user.email))) throw new Error('not_found');
  return note;
}

function shareNote(user, id, email) {
  const note = notes.get(id);
  if (!note) throw new Error('not_found');
  note.sharedWith.push(email);
  return note;
}

function deleteNote(user, id) {
  const note = getNote(user, id);
  notes.delete(id);
  return note;
}

function listNotes(user) {
  return [...notes.values()].filter((note) => note.owner === user.id);
}

function exportNotes(user) {
  if (!user) throw new Error('unauthenticated');
  return [...notes.values()];
}

module.exports = { start, stop, createNote, getNote, shareNote, deleteNote, listNotes, exportNotes };
EOF

cat > web/src/api.js <<'EOF'
// Turns a note from the API into what the page shows.
function toViewModel(apiNote) {
  return { title: apiNote.title, text: apiNote.text, tags: apiNote.tags, sharedWith: apiNote.shared_with };
}

module.exports = { toViewModel };
EOF

cat > web/src/render.js <<'EOF'
function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unsafeHtml(text) {
  return `<span>${text}</span>`;
}

function renderShared(note) {
  return (note.sharedWith || []).map((email) => unsafeHtml(email)).join(', ');
}

function renderNote(note) {
  const tags = note.tags ? note.tags.split(',').map((tag) => `<li>${escapeHtml(tag)}</li>`).join('') : '';
  return `<article><h2>${unsafeHtml(note.title)}</h2><p>${escapeHtml(note.text)}</p><ul>${tags}</ul><footer>${renderShared(note)}</footer></article>`;
}

module.exports = { renderNote, renderShared, escapeHtml, unsafeHtml };
EOF

commit "feat: share a note with another user by email

- api: shareNote adds the recipient to the note, and getNote lets a recipient read it
- api: tags are now stored as an array instead of a comma-separated string
- web: show who a note is shared with"

git checkout -q main
echo "Test repository ready in $DEST: branch feat/share-notes to review from main."
