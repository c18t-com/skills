import type { Page } from "@playwright/test"
import {
  card,
  check,
  expect,
  flow,
  inView,
  line,
  paths,
  runs,
  start,
  still,
  test,
  visit,
} from "./claude.ts"
import { action, head, log, unfold, work } from "./thread.ts"

const loop = flow(
  "Loop",
  "start > build, build > tests, tests.pass > end, tests.fail > build",
  { tests: check("echo 2 tests failed; false") }
)
const settings = (page: Page, name: string) =>
  page.getByRole("region", { name: `Settings of ${name}` })

test("run-view: History opened", async ({ page, claude, run }) => {
  await run(line("Work", runs("Tests")))
  const edit = await claude.edit("src/cart.ts")
  const lines = [
    ...Array<string>(12).fill("+new"),
    ...Array<string>(3).fill("-old"),
  ]
  await edit.end({
    structuredPatch: [
      { oldStart: 1, oldLines: 3, newStart: 1, newLines: 12, lines },
    ],
  })
  await (
    await claude.start("Bash", { command: "npm test" })
  ).fail("Exit code 1")
  await head(page, "Tests").click()
  const actions = visit(page, "Tests")
    .getByRole("list", { name: "Actions of Tests" })
    .getByRole("listitem")
  await expect(actions).toHaveCount(2)
  await expect(actions.first()).toContainText("src/cart.ts")
  await expect(actions.first()).toContainText("+12 -3")
  await expect(actions.last()).toContainText("npm test")
  await expect(actions.last()).toContainText("Failed")
  await head(page, "Tests").click()
  await expect(actions).toHaveCount(0)
})

test("run-view: Opened from the map", async ({ page, claude, run }) => {
  await run(work)
  await claude.read("first.ts")
  await claude.finish("plan")
  for (let i = 0; i < 30; i++) await claude.call("say", { text: `Line ${i}` })
  await expect(head(page, "Plan")).not.toBeInViewport()
  await card(page, "Plan").click()
  await expect(action(page, /first\.ts/)).toBeInViewport()
  await expect(settings(page, "Plan")).toBeVisible()
  await expect.poll(() => inView(page, "Plan")).toBe(true)
  await card(page, "Plan").click()
  await expect(settings(page, "Plan")).toHaveCount(0)
})

test("run-view: Several visits", async ({ page, claude, run }) => {
  await run(loop)
  await claude.read("first.ts")
  await claude.finish("build")
  await claude.read("second.ts")
  await card(page, "Build").click()
  const visits = visit(page, "Build")
  await expect(visits).toHaveCount(2)
  await expect(visits.first()).toContainText("first.ts")
  await expect(visits.first()).not.toContainText("second.ts")
  await expect(visits.last()).toContainText("second.ts")
  await expect(visits.last()).not.toContainText("first.ts")
})

test("run-view: Nothing done", async ({ page, claude, run }) => {
  expect(claude).toBeDefined()
  await run(work)
  await expect(visit(page, "Build")).toHaveCount(0)
  await card(page, "Build").click()
  await expect(visit(page, "Build")).toBeInViewport()
  await expect(visit(page, "Build")).toContainText(
    "Claude has not read, edited or run anything here."
  )
  await expect(settings(page, "Build")).toContainText("Do build.")
})

test("run-view: Step that waits", async ({ page, claude, run }) => {
  await run(work)
  await claude.read("first.ts")
  const asked = await claude.begins("ask", {
    question: "Which format?",
    answers: ["CSV", "PDF"],
  })
  const answer = page.getByRole("button", { name: "CSV" })
  await expect(answer).toBeVisible()
  await card(page, "Plan").click()
  await expect(action(page, /first\.ts/)).toBeVisible()
  await expect(answer).toBeInViewport()
  await expect(answer).toBeFocused()
  await page.keyboard.press("Enter")
  expect(await asked.answer).toContain("CSV")
})

test("run-view: Unfolded step reloaded", async ({ page, claude, run }) => {
  await run(work)
  await claude.read("first.ts")
  await head(page, "Plan").click()
  await expect(action(page, /first\.ts/)).toBeVisible()
  await page.reload()
  await expect(action(page, /first\.ts/)).toBeVisible()
})

test("run-view: Settings read", async ({ page, claude, run }) => {
  expect(claude).toBeDefined()
  await run({
    ...line("Work", {
      name: "Plan",
      claude: { instructions: "Write the plan.", conditions: ["It is short"] },
    }),
    settings: { model: "MODEL_OPUS" },
  })
  await unfold(page, "Plan")
  await visit(page, "Plan").getByRole("button", { name: "Settings" }).click()
  const shown = settings(page, "Plan")
  await expect(shown).toContainText("Write the plan.")
  await expect(shown).toContainText("It is short")
  await expect(
    shown.getByText("Model", { exact: true }).locator("..")
  ).toContainText("Opus")
  await expect(
    shown.locator("input, textarea, button, select, [contenteditable]")
  ).toHaveCount(0)
})

test("run-view: Workflow changed since", async ({ page, claude, add, api }) => {
  await claude.begins("listen")
  const workflow = await add(work)
  const id = await start(api, workflow)
  await api("WorkflowService/EditWorkflow", {
    id: workflow,
    edit: {
      setStep: {
        id: "plan",
        name: "Plan",
        claude: { instructions: "Do something else." },
      },
    },
  })
  await page.goto(new URL(`/runs/${id}`, page.url()).href)
  await card(page, "Plan").click()
  await expect(settings(page, "Plan")).toContainText("Do plan.")
  await expect(settings(page, "Plan")).not.toContainText("something else")
})

test("run-view: Every kind of step", async ({ page, claude, add, run }) => {
  expect(claude).toBeDefined()
  await page.setViewportSize({ width: 1600, height: 1400 })
  const other = await add(line("Release", { name: "Ship", claude: {} }))
  await run(
    flow(
      "Every kind",
      "start > size, size.small > tests, size.large > tests, tests.pass > ok, tests.fail > size, ok.approved > go, ok.changes > size, go > end",
      {
        start: { start: { mentions: ["The deadline"] } },
        size: {
          intersection: {
            ...paths("small", "large").intersection,
            advice: "Count the files",
          },
        },
        tests: check("npm run lint"),
        ok: {
          approval: { message: "Is it fine?", checklist: ["I tried it"] },
        },
        go: { runWorkflow: { workflowId: other, request: "Ship it" } },
        end: { end: { report: "Say what changed" } },
      }
    )
  )
  for (const [name, ...texts] of [
    ["Start", "The deadline"],
    ["Size", "small: it is small", "Count the files", "Ask me to choose"],
    ["Tests", "npm run lint", "Stop at first failure"],
    ["Ok", "Is it fine?", "I tried it"],
    ["Go", "Release", "Ship it"],
    ["End", "Say what changed"],
  ]) {
    // The map may have moved away from the step.
    await page.getByRole("button", { name: "See everything" }).click()
    await still(page)
    await card(page, name).click()
    for (const text of texts)
      await expect(settings(page, name)).toContainText(text)
  }
})

test("run-view: Folded in the thread", async ({ page, claude, run }) => {
  await run(work)
  await claude.read("first.ts")
  await card(page, "Plan").click()
  await expect(settings(page, "Plan")).toBeVisible()
  await head(page, "Plan").click()
  await expect(settings(page, "Plan")).toHaveCount(0)
  const drawn = page.locator(".react-flow__node").filter({ hasText: "Plan" })
  await expect(drawn).not.toHaveClass(/selected/)
  await card(page, "Plan").click()
  await expect(action(page, /first\.ts/)).toBeVisible()
  await expect(drawn).toHaveClass(/selected/)
})

test("run-view: Step found", async ({ page, claude, run }) => {
  expect(claude).toBeDefined()
  await run(work)
  const find = async () => {
    await page.getByRole("button", { name: "Find a step" }).click()
    await page.keyboard.type("Build")
    await page.keyboard.press("Enter")
  }
  await find()
  await expect(settings(page, "Build")).toBeVisible()
  await still(page)
  // Found again, it stays unfolded.
  await find()
  await still(page)
  await expect(settings(page, "Build")).toBeVisible()
})

test("run-view: Step whose run waits", async ({ page, claude, add, run }) => {
  const other = await add(line("Release", { name: "Ship", claude: {} }))
  await run(
    flow("Work", "start > go, go > end", {
      go: { runWorkflow: { workflowId: other, request: "Ship it" } },
    })
  )
  await claude.begins("ask", { question: "Which version?", answers: ["1"] })
  await expect(card(page, "Go")).toContainText("Which version?")
  await card(page, "Go").click()
  await expect(settings(page, "Go")).toBeVisible()
  await expect(visit(page, "Go")).toBeInViewport()
  await card(page, "Go").click()
  await expect(settings(page, "Go")).toHaveCount(0)
})

test("a folded step leaves the page, and nothing glides, with less motion", async ({
  page,
  claude,
  run,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await run(work)
  await claude.read("first.ts")
  await claude.finish("plan")
  for (let i = 0; i < 40; i++) await claude.call("say", { text: `Line ${i}` })
  const actions = page.getByRole("list", { name: "Actions of Plan" })
  // Every place that the thread goes through.
  await log(page).evaluate((l) => {
    const places: number[] = []
    Object.assign(window, { places })
    l.addEventListener("scroll", () => places.push(l.scrollTop))
  })
  await card(page, "Plan").click()
  await expect(head(page, "Plan")).toBeInViewport()
  const places = await page.evaluate(
    () => (window as unknown as { places: number[] }).places
  )
  // A glide goes through dozens of them, a jump through one or two, besides what new messages move.
  expect(new Set(places).size).toBeLessThan(6)
  await expect(actions).toHaveCount(1)
  await head(page, "Plan").click()
  await expect(actions).toHaveCount(0)
})

test("run-view: Settings without effect", async ({ page, claude, run }) => {
  expect(claude).toBeDefined()
  await run(
    flow("Work", "start > a, a > b, b.x > end, b.y > end", {
      a: {
        claude: {
          instructions: "Do it.",
          commands: "COMMAND_RULE_RUN",
          allowedCommands: ["npm test"],
          paths: ["src/"],
        },
      },
      b: {
        intersection: {
          ...paths("x", "y").intersection,
          doubt: "DOUBT_ALWAYS_ASK",
        },
      },
    })
  )
  await card(page, "A").click()
  await expect(settings(page, "A")).toContainText("Do it.")
  await expect(settings(page, "A")).not.toContainText("npm test")
  await expect(settings(page, "A")).not.toContainText("src/")
  await card(page, "B").click()
  await expect(settings(page, "B")).toContainText("When unsure")
  await expect(settings(page, "B")).not.toContainText("Sure when")
  await expect(settings(page, "B")).not.toContainText("If nothing fits")
})
