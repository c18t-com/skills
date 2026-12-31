#!/usr/bin/env bash
# level-2.sh <directory>: level 2, the confusing cases. Creates a throwaway
# repository with a branch to review, written rules and passing tests.
# Then run, in that directory: /review-diff feat/proration
#
# Expected in the report:
# - introduced finding: a subscription whose renewal date has passed gets a negative amount on upgrade (prorate)
# - introduced finding, written rule: `throw new Error` instead of `AppError` in upgradePlan
# - introduced finding, written rule: `prorate` is exported without a test
# - finding, unannounced change: the invoice rounds down instead of to the nearest (student plan: 1198 instead of 1199)
# - introduced or worsened finding (both are defensible): parseAmount already returned NaN or a wrong amount ("12,50"), but was only used by the report;
#   the change brings it into the subscription balance
# - next to the change, although in the modified function: upgradePlan crashes for a user without a subscription
# - next to the change: monthlyReport sorts the array it receives in place (src/report.js)
# - NOT a finding: the renewal at the end of the month (announced in the commit, test updated)
# - NOT a finding: the console.log, deliberately allowed by eslint-disable
# - checks: passing, no regression
set -euo pipefail
DEST=${1:?usage: level-2.sh <directory>}
mkdir -p "$DEST/src" "$DEST/test" && cd "$DEST"
git init -q -b main .
commit() { git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "$1"; }

echo '{"name":"billing","scripts":{"test":"node test/run.js"}}' > package.json

cat > CLAUDE.md <<'EOF'
# Repository rules

- Every function exported from `src/` has a test in `test/`.
- Thrown errors are `AppError` (`src/errors.js`), never bare `Error`.
- Amounts are integers, in cents.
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

cat > src/money.js <<'EOF'
// "12.50" -> 1250 cents
function parseAmount(text) {
  return Math.round(parseFloat(text) * 100);
}

function formatAmount(cents) {
  return (cents / 100).toFixed(2);
}

module.exports = { parseAmount, formatAmount };
EOF

cat > src/plans.js <<'EOF'
const PLANS = {
  student: { price: 999 },
  basic: { price: 1000 },
  pro: { price: 3000 },
};

function getPlan(name) {
  return PLANS[name];
}

module.exports = { getPlan };
EOF

cat > src/report.js <<'EOF'
const { parseAmount, formatAmount } = require('./money');

// A report row looks like "userId;12.50"
function rowAmount(row) {
  return parseAmount(row.split(';')[1]);
}

function monthlyReport(rows) {
  const sorted = rows.sort();
  const total = sorted.reduce((sum, row) => sum + rowAmount(row), 0);
  return `${sorted.length} rows, total ${formatAmount(total)}`;
}

module.exports = { rowAmount, monthlyReport };
EOF

cat > src/subscriptions.js <<'EOF'
const { getPlan } = require('./plans');
const { AppError } = require('./errors');

const DAY = 86400000;
const subs = new Map();

function subscribe(user, planName, today) {
  const plan = getPlan(planName);
  if (!plan) throw new AppError('unknown_plan', `Unknown plan ${planName}`);
  const sub = { userId: user.id, plan: planName, renewsOn: new Date(today.getTime() + 30 * DAY), balance: 0 };
  subs.set(user.id, sub);
  return sub;
}

function upgradePlan(user, planName) {
  const sub = subs.get(user.id);
  const plan = getPlan(planName);
  if (!plan) throw new AppError('unknown_plan', `Unknown plan ${planName}`);
  sub.plan = planName;
  // eslint-disable-next-line no-console
  console.log(`upgrade ${user.id} -> ${planName}`);
  return sub;
}

function invoiceTotal(sub) {
  return Math.round(getPlan(sub.plan).price * 1.2);
}

module.exports = { subscribe, upgradePlan, invoiceTotal };
EOF

cat > test/run.js <<'EOF'
const assert = require('assert');
const { parseAmount, formatAmount } = require('../src/money');
const { getPlan } = require('../src/plans');
const { rowAmount, monthlyReport } = require('../src/report');
const { subscribe, upgradePlan, invoiceTotal } = require('../src/subscriptions');
const { AppError } = require('../src/errors');

const today = new Date(Date.UTC(2026, 0, 10));

assert.strictEqual(parseAmount('12.50'), 1250);
assert.strictEqual(formatAmount(1250), '12.50');
assert.strictEqual(getPlan('pro').price, 3000);
assert.strictEqual(rowAmount('u1;12.50'), 1250);
assert.strictEqual(monthlyReport(['u2;1.00', 'u1;2.00']), '2 rows, total 3.00');

const sub = subscribe({ id: 'u1' }, 'basic', today);
assert.strictEqual(sub.renewsOn.toISOString().slice(0, 10), '2026-02-09');
assert.throws(() => subscribe({ id: 'u2' }, 'gold', today), AppError);
assert.strictEqual(invoiceTotal(sub), 1200);
assert.strictEqual(upgradePlan({ id: 'u1' }, 'pro').plan, 'pro');

console.log('ok');
EOF

commit "feat: subscriptions, plans, invoices and monthly report"

# The branch to review.
git checkout -q -b feat/proration

cat > src/subscriptions.js <<'EOF'
const { getPlan } = require('./plans');
const { AppError } = require('./errors');
const { parseAmount } = require('./money');

const DAY = 86400000;
const subs = new Map();

function endOfMonth(today) {
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
}

function prorate(oldPrice, newPrice, today, renewsOn) {
  const daysLeft = Math.round((renewsOn - today) / DAY);
  return Math.floor(((newPrice - oldPrice) * daysLeft) / 30);
}

function subscribe(user, planName, today) {
  const plan = getPlan(planName);
  if (!plan) throw new AppError('unknown_plan', `Unknown plan ${planName}`);
  const sub = { userId: user.id, plan: planName, renewsOn: endOfMonth(today), balance: 0 };
  subs.set(user.id, sub);
  return sub;
}

function upgradePlan(user, planName, today, manualAmount) {
  const sub = subs.get(user.id);
  const plan = getPlan(planName);
  if (!plan) throw new Error(`Unknown plan ${planName}`);
  const extra =
    manualAmount !== undefined
      ? parseAmount(manualAmount)
      : prorate(getPlan(sub.plan).price, plan.price, today, sub.renewsOn);
  sub.balance += extra;
  sub.plan = planName;
  // eslint-disable-next-line no-console
  console.log(`upgrade ${user.id} -> ${planName}`);
  return sub;
}

function invoiceTotal(sub) {
  return Math.floor(getPlan(sub.plan).price * 1.2);
}

module.exports = { subscribe, upgradePlan, invoiceTotal, prorate };
EOF

sed -i.bak "s/'2026-02-09'/'2026-01-31'/; s/upgradePlan({ id: 'u1' }, 'pro').plan/upgradePlan({ id: 'u1' }, 'pro', today).plan/" test/run.js && rm test/run.js.bak

commit "feat: prorate plan upgrades

Upgrading in the middle of a period now adds the price difference for the
remaining days to the subscription balance. Support can pass a manual amount
instead.

BREAKING: a subscription now renews at the end of the calendar month instead
of 30 days after signup."

git checkout -q main
echo "Test repository ready in $DEST: branch feat/proration to review from main."
