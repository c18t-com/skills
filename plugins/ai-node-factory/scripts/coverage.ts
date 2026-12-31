import { readFileSync } from "node:fs"

/**
 * Part of the logic of each Go package that the tests must go through. What only hands an error over is left out: making
 * the disk fail on each of these lines would prove nothing. Raise it when you can, never lower it.
 */
const LIMIT = 95
const MODULE = "github.com/c18t-com/ai-node-factory/server/"

// Both written by `go tool`: what each block of code did, and the part of each function that ran.
const [, , profile = "", functions = ""] = process.argv
const runs = new Map<string, { statements: number; ran: boolean }>()
for (const line of readFileSync(profile, "utf8").split("\n").slice(1)) {
  const [place, statements, times] = line.split(" ")
  if (!place?.startsWith(MODULE)) continue
  const before = runs.get(place)?.ran ?? false
  runs.set(place, {
    statements: Number(statements),
    ran: before || Number(times) > 0,
  })
}

type Package = { all: number; ran: number; missing: string[] }
const packages = new Map<string, Package>()
for (const [place, { statements, ran }] of runs) {
  const [file = "", range = ""] = place.slice(MODULE.length).split(":")
  if (/^(gen|fakeclaude)\//.test(file)) continue
  const [first = 0, , last = 0] = range.split(/[.,]/).map(Number)
  const written = readFileSync(`server/${file}`, "utf8")
    .split("\n")
    .slice(first - 1, last)
    .join(" ")
  if (!ran && /^\s*return [^;{]*\berr\b[^;{]*}?\s*$/.test(written)) continue
  const name = /^(.+)\//.exec(file)?.[1] ?? "server"
  const known = packages.get(name) ?? { all: 0, ran: 0, missing: [] }
  packages.set(name, known)
  known.all += statements
  if (ran) known.ran += statements
  else known.missing.push(`  server/${file}:${first}`)
}

let failed = packages.size === 0
for (const [name, { all, ran, missing }] of packages) {
  const part = (100 * ran) / all
  console.log(`${name}: ${part.toFixed(1)} % of the logic is tested`)
  if (part >= LIMIT) continue
  failed = true
  console.log(
    `At least ${LIMIT} % is needed. Test what the developer or Claude would see if these lines were wrong:\n${missing.join("\n")}`
  )
}

for (const line of readFileSync(functions, "utf8").split("\n")) {
  const [place = "", name, part] = line.split(/\s+/)
  if (part !== "0.0%" || /\/(gen|fakeclaude)\//.test(place)) continue
  failed = true
  console.log(
    `No test runs ${name} (server/${place.slice(MODULE.length)}): test it, or remove it if nothing needs it.`
  )
}
process.exit(failed ? 1 : 0)
