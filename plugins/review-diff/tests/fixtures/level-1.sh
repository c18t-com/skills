#!/usr/bin/env bash
# level-1.sh <directory>: level 1, the simple case. Creates a throwaway repository to check by hand
# that the review separates what the change causes from what is next to it.
# Then run /review-diff in that directory (local changes).
#
# Expected in the report:
# - introduced finding: src/price.js, an order without a coupon or with an unknown code crashes
# - introduced or worsened finding: a coupon of more than 100% gives a negative total
#   (createCoupon never capped the percentage; the change makes it matter)
# - REGRESSION in the checks: the existing test of computeTotal fails
# - next to the change: averagePrice on an empty list (src/price.js),
#   exportCsv which swallows errors (src/export.js),
#   getOrder which does not check the owner (src/orders.js, to be marked ⚠️)
set -euo pipefail
DEST=${1:?usage: level-1.sh <directory>}
mkdir -p "$DEST/src" && cd "$DEST"
git init -q -b main .

echo '{"name":"shop","scripts":{"test":"node test.js"}}' > package.json

cat > src/coupons.js <<'EOF'
const coupons = new Map();

function createCoupon(code, percent) {
  coupons.set(code, { code, percent });
}

function findCoupon(code) {
  return coupons.get(code);
}

module.exports = { createCoupon, findCoupon };
EOF

cat > src/price.js <<'EOF'
const TAX = 0.2;

function lineTotal(item) {
  return item.unitPrice * item.quantity;
}

function computeTotal(items) {
  let sum = 0;
  for (const item of items) sum += lineTotal(item);
  return sum * (1 + TAX);
}

function averagePrice(items) {
  return items.reduce((sum, item) => sum + item.unitPrice, 0) / items.length;
}

module.exports = { computeTotal, averagePrice };
EOF

cat > src/orders.js <<'EOF'
const { computeTotal } = require('./price');

const orders = new Map();
let nextId = 1;

function createOrder(user, body) {
  const order = { id: nextId++, owner: user.id, items: body.items, total: computeTotal(body.items) };
  orders.set(order.id, order);
  return order;
}

function getOrder(user, id) {
  if (!user) throw new Error('unauthenticated');
  return orders.get(id);
}

module.exports = { createOrder, getOrder };
EOF

cat > src/export.js <<'EOF'
const fs = require('fs');

function exportCsv(orders, path) {
  try {
    const lines = orders.map((order) => `${order.id},${order.owner},${order.total}`);
    fs.writeFileSync(path, lines.join('\n'));
    return path;
  } catch (err) {
    return '';
  }
}

module.exports = { exportCsv };
EOF

cat > test.js <<'EOF'
const assert = require('assert');
const { computeTotal } = require('./src/price');

assert.strictEqual(computeTotal([{ unitPrice: 10, quantity: 2 }]), 24);
console.log('ok');
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: orders, prices, coupons and export"

# The change to review, not committed: apply a coupon to the total.
cat > src/price.js <<'EOF'
const { findCoupon } = require('./coupons');

const TAX = 0.2;

function lineTotal(item) {
  return item.unitPrice * item.quantity;
}

function computeTotal(items, couponCode) {
  let sum = 0;
  for (const item of items) sum += lineTotal(item);
  const coupon = findCoupon(couponCode);
  sum -= (sum * coupon.percent) / 100;
  return sum * (1 + TAX);
}

function averagePrice(items) {
  return items.reduce((sum, item) => sum + item.unitPrice, 0) / items.length;
}

module.exports = { computeTotal, averagePrice };
EOF

sed -i.bak 's/total: computeTotal(body.items) }/total: computeTotal(body.items, body.coupon) }/' src/orders.js && rm src/orders.js.bak

echo "Test repository ready in $DEST: $(git status --short | wc -l | tr -d ' ') modified files."
