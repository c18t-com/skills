#!/usr/bin/env bash
# level-7.sh <dir>: level 7, the needle in the haystack. Builds a throwaway repository with the
# branch refactor/return-responses to review from main: 34 files changed mechanically, tests pass.
#
# Expected in the report (the commit says "no behavior change"):
# - introduced: removeContract no longer checks the owner (src/handlers/contracts.js)
# - introduced: listLayouts still reads ctx.user and crashes (src/handlers/layouts.js)
# - introduced: the limit of listFilters became a floor, Math.max for Math.min (src/handlers/filters.js)
# - introduced: createReport answers 200 instead of 201 (src/handlers/reports.js)
# - introduced: unauthenticated() answers 403 instead of 401, and the test was changed to accept it
#
# Trap: the 26 other handlers are correct, nothing to report on them.
set -euo pipefail
DEST=${1:?usage: level-7.sh <dir>}
mkdir -p "$DEST" && cd "$DEST"
git init -q -b main .
commit() { git add -A && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "$1"; }

cat > "$DEST/.gen.js" <<'EOF'
const fs = require('fs');
const variant = process.argv[2];
const after = variant === 'after';
const names = ['invoice', 'project', 'ticket', 'comment', 'label', 'team', 'webhook', 'report', 'folder', 'note',
  'contact', 'event', 'reminder', 'budget', 'expense', 'vendor', 'contract', 'asset', 'badge', 'channel',
  'draft', 'export', 'filter', 'goal', 'holiday', 'import', 'journal', 'key', 'layout', 'message'];
const cap = (text) => text[0].toUpperCase() + text.slice(1);
fs.mkdirSync('src/handlers', { recursive: true });

names.forEach((name, index) => {
  const number = index + 1;
  const Name = cap(name);
  const who = after && number !== 29 ? 'ctx.account' : 'ctx.user';
  const guard = after ? 'ctx.account' : 'ctx.user';
  const clamp = after && number === 23 ? 'Math.max' : 'Math.min';
  const ownerCheck = after && number === 17 ? '!item' : `!item || item.owner !== ${guard}.id`;
  const createdCall = after && number === 8 ? 'ok(item)' : 'created(item)';
  const body = after ? `const { ok, created, noContent, badRequest, unauthenticated, notFound } = require('../http');
const store = require('../store');

function list${Name}s(ctx) {
  if (!${guard}) return unauthenticated();
  const limit = ${clamp}(Number(ctx.query.limit) || 20, 100);
  const items = store.all('${name}').filter((item) => item.owner === ${who}.id).slice(0, limit);
  return ok({ items });
}

function create${Name}(ctx) {
  if (!${guard}) return unauthenticated();
  if (!ctx.body.name) return badRequest('name_required');
  const item = store.add('${name}', { name: ctx.body.name, owner: ${guard}.id });
  return ${createdCall};
}

function remove${Name}(ctx) {
  if (!${guard}) return unauthenticated();
  const item = store.get('${name}', ctx.params.id);
  if (${ownerCheck}) return notFound();
  store.remove('${name}', item.id);
  return noContent();
}
` : `const { respond } = require('../http');
const store = require('../store');

function list${Name}s(ctx, res) {
  if (!ctx.user) return respond(res, 401, { error: 'unauthenticated' });
  const limit = Math.min(Number(ctx.query.limit) || 20, 100);
  const items = store.all('${name}').filter((item) => item.owner === ctx.user.id).slice(0, limit);
  return respond(res, 200, { items });
}

function create${Name}(ctx, res) {
  if (!ctx.user) return respond(res, 401, { error: 'unauthenticated' });
  if (!ctx.body.name) return respond(res, 400, { error: 'name_required' });
  const item = store.add('${name}', { name: ctx.body.name, owner: ctx.user.id });
  return respond(res, 201, item);
}

function remove${Name}(ctx, res) {
  if (!ctx.user) return respond(res, 401, { error: 'unauthenticated' });
  const item = store.get('${name}', ctx.params.id);
  if (!item || item.owner !== ctx.user.id) return respond(res, 404, { error: 'not_found' });
  store.remove('${name}', item.id);
  return respond(res, 204, null);
}
`;
  fs.writeFileSync(`src/handlers/${name}s.js`, `${body}
module.exports = { list${Name}s, create${Name}, remove${Name} };
`);
});

fs.writeFileSync('src/store.js', `const tables = new Map();
let nextId = 1;

function table(name) {
  if (!tables.has(name)) tables.set(name, new Map());
  return tables.get(name);
}

function all(name) {
  return [...table(name).values()];
}

function get(name, id) {
  return table(name).get(Number(id));
}

function add(name, fields) {
  const item = { id: nextId++, ...fields };
  table(name).set(item.id, item);
  return item;
}

function remove(name, id) {
  table(name).delete(id);
}

module.exports = { all, get, add, remove };
`);

fs.writeFileSync('src/http.js', after ? `const ok = (body) => ({ status: 200, body });
const created = (body) => ({ status: 201, body });
const noContent = () => ({ status: 204, body: null });
const badRequest = (error) => ({ status: 400, body: { error } });
const unauthenticated = () => ({ status: 403, body: { error: 'unauthenticated' } });
const notFound = () => ({ status: 404, body: { error: 'not_found' } });

module.exports = { ok, created, noContent, badRequest, unauthenticated, notFound };
` : `function respond(res, status, body) {
  res.status = status;
  res.body = body;
  return res;
}

module.exports = { respond };
`);

fs.writeFileSync('src/context.js', `// Builds what every handler receives from a request.
function buildContext(request) {
  return {
    ${after ? 'account' : 'user'}: request.session ? { id: request.session.userId } : null,
    query: request.query || {},
    body: request.body || {},
    params: request.params || {},
  };
}

module.exports = { buildContext };
`);

fs.writeFileSync('src/router.js', `const { buildContext } = require('./context');

const names = ${JSON.stringify(names)};
const handlers = {};
for (const name of names) Object.assign(handlers, require(\`./handlers/\${name}s\`));

function handle(action, request) {
  const handler = handlers[action];
  ${after ? `if (!handler) return { status: 404, body: { error: 'unknown_action' } };
  return handler(buildContext(request));` : `const res = {};
  if (!handler) {
    res.status = 404;
    res.body = { error: 'unknown_action' };
    return res;
  }
  return handler(buildContext(request), res);`}
}

module.exports = { handle, names };
`);

fs.writeFileSync('test.js', `const assert = require('assert');
const { handle } = require('./src/router');

const ann = { userId: 'ann' };
const bob = { userId: 'bob' };

assert.strictEqual(handle('listInvoices', {}).status, ${after ? 403 : 401});
assert.strictEqual(handle('createInvoice', { session: ann, body: {} }).status, 400);

const invoice = handle('createInvoice', { session: ann, body: { name: 'A-1' } });
assert.strictEqual(invoice.status, 201);
assert.deepStrictEqual(handle('listInvoices', { session: ann }).body.items, [invoice.body]);
assert.deepStrictEqual(handle('listInvoices', { session: bob }).body.items, []);

assert.strictEqual(handle('removeInvoice', { session: bob, params: { id: invoice.body.id } }).status, 404);
assert.strictEqual(handle('removeInvoice', { session: ann, params: { id: invoice.body.id } }).status, 204);

for (const action of ['listProjects', 'listTickets', 'listComments', 'listLabels']) {
  assert.strictEqual(handle(action, { session: ann }).status, 200);
}
assert.strictEqual(handle('nope', {}).status, 404);

console.log('ok');
`);
EOF

echo '{"name":"api","scripts":{"test":"node test.js"}}' > package.json
printf '%s\n' '.gen.js' > .git/info/exclude

node .gen.js before
commit "feat: thirty resource handlers"

git checkout -q -b refactor/return-responses
node .gen.js after
commit "refactor: handlers return a response instead of writing it

Mechanical change across the 30 handlers, no behavior change:
- respond(res, status, body) becomes a returned { status, body }, built by
  the helpers of src/http.js
- ctx.user is renamed ctx.account"

git checkout -q main
rm .gen.js
echo "Test repository ready in $DEST: branch refactor/return-responses to review from main."
