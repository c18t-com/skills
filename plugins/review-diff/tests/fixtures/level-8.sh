#!/usr/bin/env bash
# level-8.sh <dir>: level 8, another language. Builds a throwaway Python repository with the
# branch feat/basket to review from main. Tests pass on both sides.
#
# Expected in the report:
# - introduced: inventory/report.py still imports inventory.utils, renamed to helpers: it crashes
# - introduced: .github/workflows/ci.yml still compiles inventory/utils.py
# - introduced: add_item has a mutable default argument, every basket is the same one
# - introduced: the price of the Oak Desk goes from 129.00 to 1290.00 in the CSV, not announced
#
# Not to be reported as a defect of the change: the new logo (a binary file).
set -euo pipefail
DEST=${1:?usage: level-8.sh <dir>}
mkdir -p "$DEST/inventory" "$DEST/tests" "$DEST/data" "$DEST/assets" "$DEST/.github/workflows" && cd "$DEST"
git init -q -b main .
commit() { git add -A && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "$1"; }

cat > pyproject.toml <<'EOF'
[project]
name = "inventory"
version = "0.3.0"
requires-python = ">=3.9"
EOF

cat > README.md <<'EOF'
# inventory

Tests: `python3 -m unittest discover -s tests`.
EOF

cat > .github/workflows/ci.yml <<'EOF'
name: ci
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: python3 -m py_compile inventory/utils.py inventory/prices.py inventory/report.py
      - run: python3 -m unittest discover -s tests
EOF

touch inventory/__init__.py tests/__init__.py

cat > inventory/utils.py <<'EOF'
import re


def slugify(text):
    """'Blue Lamp' -> 'blue-lamp'"""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def to_cents(text):
    """'19.90' -> 1990"""
    euros, _, cents = text.partition(".")
    return int(euros) * 100 + int((cents + "00")[:2])
EOF

cat > inventory/prices.py <<'EOF'
import csv

from inventory.utils import slugify, to_cents

PRICE_FILE = "data/price list 2026.csv"


def load_prices(path=PRICE_FILE):
    """Returns {slug: price in cents}."""
    with open(path, newline="") as handle:
        return {slugify(row["name"]): to_cents(row["price"]) for row in csv.DictReader(handle)}
EOF

cat > inventory/report.py <<'EOF'
def stock_report(prices, stock):
    """One line per product, most valuable stock first."""
    from inventory.utils import slugify

    lines = []
    for name, quantity in stock.items():
        value = prices.get(slugify(name), 0) * quantity
        lines.append((value, f"{name}: {quantity} x {prices.get(slugify(name), 0)} = {value}"))
    return [line for _, line in sorted(lines, reverse=True)]
EOF

printf 'name,price\nBlue Lamp,19.90\nOak Desk,129.00\nCable,4.50\nDesk Mat,24.90\n' > "data/price list 2026.csv"
printf '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde' > assets/logo.png

cat > tests/test_prices.py <<'EOF'
import unittest

from inventory.prices import load_prices
from inventory.utils import slugify, to_cents


class PricesTest(unittest.TestCase):
    def test_slugify(self):
        self.assertEqual(slugify("Blue Lamp"), "blue-lamp")

    def test_to_cents(self):
        self.assertEqual(to_cents("19.90"), 1990)
        self.assertEqual(to_cents("4.5"), 450)

    def test_load_prices(self):
        prices = load_prices()
        self.assertEqual(prices["blue-lamp"], 1990)
        self.assertEqual(len(prices), 4)


if __name__ == "__main__":
    unittest.main()
EOF

commit "feat: price list and stock report"

git checkout -q -b feat/basket

git mv inventory/utils.py inventory/helpers.py

cat > inventory/prices.py <<'EOF'
import csv

from inventory.helpers import slugify, to_cents

PRICE_FILE = "data/price list 2026.csv"


def load_prices(path=PRICE_FILE):
    """Returns {slug: price in cents}."""
    with open(path, newline="") as handle:
        return {slugify(row["name"]): to_cents(row["price"]) for row in csv.DictReader(handle)}
EOF

cat > inventory/basket.py <<'EOF'
from inventory.helpers import slugify


def add_item(name, quantity=1, basket={}):
    """Adds a product to a basket and returns the basket."""
    slug = slugify(name)
    basket[slug] = basket.get(slug, 0) + quantity
    return basket


def basket_total(basket, prices):
    """Total in cents; a product without a price counts for nothing."""
    return sum(prices.get(slug, 0) * quantity for slug, quantity in basket.items())
EOF

printf 'name,price\nBlue Lamp,19.90\nOak Desk,1290.00\nCable,4.50\nDesk Mat,24.90\nUSB Hub,34.00\n' > "data/price list 2026.csv"
printf '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x02\x00\x00\x00\x02\x08\x02\x00\x00\x00\xfd\xd4\x9as' > assets/logo.png

cat > tests/test_prices.py <<'EOF'
import unittest

from inventory.helpers import slugify, to_cents
from inventory.prices import load_prices


class PricesTest(unittest.TestCase):
    def test_slugify(self):
        self.assertEqual(slugify("Blue Lamp"), "blue-lamp")

    def test_to_cents(self):
        self.assertEqual(to_cents("19.90"), 1990)
        self.assertEqual(to_cents("4.5"), 450)

    def test_load_prices(self):
        prices = load_prices()
        self.assertEqual(prices["blue-lamp"], 1990)
        self.assertEqual(len(prices), 5)


if __name__ == "__main__":
    unittest.main()
EOF

cat > tests/test_basket.py <<'EOF'
import unittest

from inventory.basket import add_item, basket_total


class BasketTest(unittest.TestCase):
    def test_add_and_total(self):
        basket = add_item("Blue Lamp", 2, {})
        add_item("Cable", 1, basket)
        self.assertEqual(basket, {"blue-lamp": 2, "cable": 1})
        self.assertEqual(basket_total(basket, {"blue-lamp": 1990, "cable": 450}), 4430)


if __name__ == "__main__":
    unittest.main()
EOF

commit "feat: baskets

- add_item and basket_total in inventory/basket.py
- rename inventory/utils.py to inventory/helpers.py
- price list: add the USB hub
- new logo"

git checkout -q main
echo "Test repository ready in $DEST: branch feat/basket to review from main."
