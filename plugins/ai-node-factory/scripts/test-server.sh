#!/bin/sh
# Runs the tests of the server, then checks how much of its logic they go through.
set -e
cd "$(dirname "$0")/../server"
reports=$(cd .. && pwd)/reports
rm -rf "$reports/coverage"
mkdir -p "$reports/coverage/program" "$reports/coverage/tests"

# Never from the cache: it would leave the reports empty.
FACTORY_COVERAGE="$reports/coverage/program" go test -race -count 1 -json -cover -coverpkg=./... ./... \
  -args "-test.gocoverdir=$reports/coverage/tests" >"$reports/go.jsonl" || {
  node ../scripts/go-failures.ts "$reports/go.jsonl"
  exit 1
}
go tool covdata textfmt "-i=$reports/coverage/program,$reports/coverage/tests" -o "$reports/coverage/all.txt"
go tool cover "-func=$reports/coverage/all.txt" >"$reports/coverage/functions.txt"
cd ..
node scripts/coverage.ts "$reports/coverage/all.txt" "$reports/coverage/functions.txt"
