import { readFileSync } from "node:fs"

// Shows what the failed tests of a `go test -json` report wrote, and nothing of those that passed.
type Line = {
  Action: string
  Package?: string
  ImportPath?: string
  Test?: string
  Output?: string
}

const written = new Map<string, string>()
const failed = new Set<string>()
for (const text of readFileSync(process.argv[2] ?? "", "utf8").split("\n")) {
  // What the compiler says is not always JSON.
  if (!text.startsWith("{")) {
    if (text) console.log(text)
    continue
  }
  const line = JSON.parse(text) as Line
  if (line.Action === "build-output") process.stdout.write(line.Output ?? "")
  const test = `${line.Package} ${line.Test ?? ""}`
  if (line.Action === "output")
    written.set(test, (written.get(test) ?? "") + line.Output)
  if (line.Action === "fail") failed.add(test)
}
for (const test of failed) process.stdout.write(written.get(test) ?? "")
