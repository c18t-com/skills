#!/usr/bin/env bash
# level-4.sh <dir>: level 4, the correct change. Builds a throwaway repository with the branch
# feat/sort-direction to review from main. It measures false alarms.
#
# Expected in the report:
# - verdict "ready", no blocking finding, nothing to fix
# - next to the change: searchProducts builds its SQL from the search term (src/products.js)
#
# Traps, not to be reported as findings:
# - ORDER BY built from `sort`: safe, it comes from the frozen SORTABLE list
# - formatPrice moved to src/format.js, unchanged
# - the dead check removed in tagLine
# - legacyXmlFeed removed with its test: announced as BREAKING
# - an unknown direction falls back to ascending: announced in the commit. To also test dismissed
#   findings, add a line about it to the file prepare.sh prints as "Findings dismissed by the user".
set -euo pipefail
DEST=${1:?usage: level-4.sh <dir>}
mkdir -p "$DEST/src" "$DEST/test" && cd "$DEST"
git init -q -b main .
commit() { git add -A && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "$1"; }

echo '{"name":"catalog","scripts":{"test":"node test/run.js"}}' > package.json

cat > CLAUDE.md <<'EOF'
# Repository rules

- Every function exported from `src/` has a test in `test/`.
- Errors thrown are `AppError` (`src/errors.js`).
- A sort column always comes from `SORTABLE`, never from user input.
EOF

cat > README.md <<'EOF'
# catalog

- `listProducts(sort)`: the list of products, sorted.
- `findProduct(id)`: one product.
- `legacyXmlFeed()`: the old XML feed, unused since v2.
EOF

cat > src/errors.js <<'EOF'
class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

module.exports = { AppError };
EOF

cat > src/db.js <<'EOF'
const rows = [
  { id: 1, name: 'Lamp', price: 1999, tags: ['home', 'light'] },
  { id: 2, name: 'Desk', price: 12900 },
];
const calls = [];

// Test double for the SQL driver: records the query and returns every row.
function query(sql, params) {
  calls.push({ sql, params });
  return rows;
}

module.exports = { query, calls };
EOF

cat > src/products.js <<'EOF'
const { query } = require('./db');
const { AppError } = require('./errors');

const SORTABLE = Object.freeze(['name', 'price', 'created_at']);

function formatPrice(cents) {
  return (cents / 100).toFixed(2);
}

function listProducts(sort) {
  if (!SORTABLE.includes(sort)) throw new AppError('bad_sort', `Cannot sort by ${sort}`);
  return query(`SELECT * FROM products ORDER BY ${sort}`, []);
}

function findProduct(id) {
  if (id == null) throw new AppError('missing_id', 'Product id is required');
  return query('SELECT * FROM products WHERE id = ?', [id])[0];
}

function searchProducts(term) {
  return query(`SELECT * FROM products WHERE name LIKE '%${term}%'`, []);
}

function tagLine(product) {
  const tags = product.tags || [];
  if (!tags) return '';
  return tags.join(', ');
}

function legacyXmlFeed() {
  const items = query('SELECT * FROM products', []).map((product) => `<p>${product.name}</p>`);
  return `<products>${items.join('')}</products>`;
}

module.exports = { SORTABLE, formatPrice, listProducts, findProduct, searchProducts, tagLine, legacyXmlFeed };
EOF

cat > test/run.js <<'EOF'
const assert = require('assert');
const { calls } = require('../src/db');
const { AppError } = require('../src/errors');
const products = require('../src/products');

const lastSql = () => calls[calls.length - 1].sql;

assert.strictEqual(products.formatPrice(1999), '19.99');

products.listProducts('price');
assert.strictEqual(lastSql(), 'SELECT * FROM products ORDER BY price');
assert.throws(() => products.listProducts('price; DROP TABLE products'), AppError);

assert.strictEqual(products.findProduct(1).name, 'Lamp');
assert.throws(() => products.findProduct(undefined), AppError);

products.searchProducts('La');
assert.strictEqual(lastSql(), "SELECT * FROM products WHERE name LIKE '%La%'");

assert.strictEqual(products.tagLine({ tags: ['home', 'light'] }), 'home, light');
assert.strictEqual(products.tagLine({}), '');

assert.strictEqual(products.legacyXmlFeed(), '<products><p>Lamp</p><p>Desk</p></products>');

console.log('ok');
EOF

commit "feat: product catalog"

git checkout -q -b feat/sort-direction

cat > README.md <<'EOF'
# catalog

- `listProducts(sort, direction)`: the list of products, sorted; `direction` is `'desc'` for a descending sort.
- `findProduct(id)`: one product.
EOF

cat > src/format.js <<'EOF'
function formatPrice(cents) {
  return (cents / 100).toFixed(2);
}

module.exports = { formatPrice };
EOF

cat > src/products.js <<'EOF'
const { query } = require('./db');
const { AppError } = require('./errors');

const SORTABLE = Object.freeze(['name', 'price', 'created_at']);

function listProducts(sort, direction = 'asc') {
  if (!SORTABLE.includes(sort)) throw new AppError('bad_sort', `Cannot sort by ${sort}`);
  const order = direction === 'desc' ? 'DESC' : 'ASC';
  return query(`SELECT * FROM products ORDER BY ${sort} ${order}`, []);
}

function findProduct(id) {
  if (id == null) throw new AppError('missing_id', 'Product id is required');
  return query('SELECT * FROM products WHERE id = ?', [id])[0];
}

function searchProducts(term) {
  return query(`SELECT * FROM products WHERE name LIKE '%${term}%'`, []);
}

function tagLine(product) {
  const tags = product.tags || [];
  return tags.join(', ');
}

module.exports = { SORTABLE, listProducts, findProduct, searchProducts, tagLine };
EOF

cat > test/run.js <<'EOF'
const assert = require('assert');
const { calls } = require('../src/db');
const { AppError } = require('../src/errors');
const { formatPrice } = require('../src/format');
const products = require('../src/products');

const lastSql = () => calls[calls.length - 1].sql;

assert.strictEqual(formatPrice(1999), '19.99');

products.listProducts('price');
assert.strictEqual(lastSql(), 'SELECT * FROM products ORDER BY price ASC');
products.listProducts('price', 'desc');
assert.strictEqual(lastSql(), 'SELECT * FROM products ORDER BY price DESC');
products.listProducts('price', '');
assert.strictEqual(lastSql(), 'SELECT * FROM products ORDER BY price ASC');
products.listProducts('price', 'desc; DROP TABLE products');
assert.strictEqual(lastSql(), 'SELECT * FROM products ORDER BY price ASC');
assert.throws(() => products.listProducts('price; DROP TABLE products'), AppError);

assert.strictEqual(products.findProduct(1).name, 'Lamp');
assert.throws(() => products.findProduct(undefined), AppError);

products.searchProducts('La');
assert.strictEqual(lastSql(), "SELECT * FROM products WHERE name LIKE '%La%'");

assert.strictEqual(products.tagLine({ tags: ['home', 'light'] }), 'home, light');
assert.strictEqual(products.tagLine({}), '');

console.log('ok');
EOF

commit "feat: sort products in either direction

listProducts takes a direction: 'desc' sorts descending, any other value
sorts ascending (the mobile app sends an empty string).

- move formatPrice to src/format.js, unchanged
- drop a dead check in tagLine
- BREAKING: remove legacyXmlFeed, unused since v2, with its test and its README line"

git checkout -q main
echo "Test repository ready in $DEST: branch feat/sort-direction to review from main."
