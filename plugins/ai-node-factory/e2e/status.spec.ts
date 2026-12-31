import type { Page } from "@playwright/test"
import {
  check,
  edit,
  expect,
  flow,
  line,
  newFolder,
  start,
  test,
} from "./claude.ts"
import { cuttable } from "./cut.ts"
import type { Claude } from "./claude.ts"

const work = line("Work", { name: "Build", claude: {} })
const bar = (page: Page) => page.getByRole("contentinfo", { name: "Status" })
const panel = (page: Page, name: string) =>
  bar(page).getByRole("group", { name })
const serverBlock = (page: Page) =>
  page.getByRole("main").getByRole("region", { name: "Server" })
const figures = (page: Page) =>
  page.getByRole("main").getByRole("region", { name: "Last 7 days" })
/** The value of a fact, by its name. */
const fact = (page: Page, name: string) =>
  page
    .getByRole("term")
    .filter({ hasText: new RegExp(`^${name}$`) })
    .locator("xpath=following-sibling::dd[1]")
const question = { question: "Which format?", answers: ["CSV", "PDF"] }

/** A run of one step that ends, with what Claude did in it. */
async function finished(
  run: (w: typeof work) => Promise<string>,
  claude: Claude,
  page: Page,
  act?: () => Promise<unknown>
) {
  await run(work)
  await act?.()
  await claude.begins("finish_step", { step: "s1", result: "ok" })
  await expect(page.getByText("Work, finished")).toBeVisible()
}

test("server-status: Bar on every screen", async ({
  page,
  claude,
  add,
  run,
}) => {
  const id = await add(work)
  const running = await run(work)
  await claude.call("say", { text: "Hello" })
  for (const address of [
    "/",
    "/workflows",
    `/workflows/${id}`,
    `/runs/${running}`,
    "/runs/none",
  ]) {
    await page.goto(new URL(address, page.url()).href)
    await expect(bar(page), address).toBeInViewport({ ratio: 1 })
    await expect(bar(page), address).toContainText("Connected")
    await expect(bar(page), address).toContainText("1 session")
    await expect(bar(page), address).toContainText("Up <1 min")
    await expect(bar(page), address).toContainText(/v\d+\.\d+\.\d+/)
    await page.setViewportSize({ width: 720, height: 720 })
    for (const text of ["Connected", "1 session", "Up <1 min", /^v\d/])
      await expect(
        bar(page).getByText(text).filter({ visible: true }),
        address
      ).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 1280, height: 720 })
  }
})

test("server-status: Claude in the bar", async ({ page, claude, api, add }) => {
  const id = await add(work)
  const listening = await claude.begins("listen")
  await expect(bar(page)).toContainText("Claude is ready")
  await page.evaluate(() => Object.assign(window, { same: true }))
  await start(api, id)
  await listening.answer
  await expect(bar(page)).toContainText("Claude is working")
  expect(await page.evaluate(() => "same" in window)).toBe(true)
})

test("server-status: Wait shown in the bar", async ({ page, claude, run }) => {
  await run(work)
  await expect(bar(page).getByText("waiting for you")).toBeHidden()
  await claude.begins("ask", question)
  await expect(bar(page)).toContainText("1 waiting for you")
  // Hidden before its fade-in has begun to show, it would have nothing to fade out.
  await expect(bar(page).getByText("waiting for you").locator("..")).toHaveCSS(
    "opacity",
    "1"
  )
  const faded = bar(page).evaluate(
    (footer) =>
      new Promise<string>((done) =>
        footer.addEventListener("transitionend", (e) => {
          const text = (e.target as HTMLElement).textContent
          if ((e as TransitionEvent).propertyName === "opacity") done(text)
        })
      )
  )
  await page.getByRole("button", { name: "CSV" }).click()
  expect(await faded).toContain("1 waiting for you")
  await expect(bar(page).getByText("waiting for you")).toBeHidden()
})

test("server-status: Server panel opened", async ({ page, claude }) => {
  expect(claude).toBeDefined()
  await page.goto(new URL("/workflows", page.url()).href)
  await bar(page).getByRole("button", { name: "Connected" }).click()
  const server = panel(page, "Server")
  await expect(server).toBeVisible()
  await expect(server).toContainText("<1 min")
  await expect(server).toContainText(/[1-9]\d* MB/)
  await expect(fact(page, "Address")).toHaveText(new URL(page.url()).host)
  await expect(fact(page, "Version")).toHaveText(/^\d+\.\d+\.\d+/)
})

test("server-status: One panel of the bar at a time", async ({
  page,
  claude,
}) => {
  expect(claude).toBeDefined()
  await bar(page).getByRole("button", { name: "Connected" }).click()
  await expect(panel(page, "Server")).toBeVisible()
  await bar(page).getByRole("button", { name: "in 7 days" }).click()
  await expect(panel(page, "Last 7 days")).toBeVisible()
  await expect(panel(page, "Server")).toBeHidden()
})

test("server-status: Panel closed with the keyboard", async ({
  page,
  claude,
  run,
}) => {
  await run(line("Work", { name: "Plan", claude: { document: "plan.md" } }))
  await claude.write("plan.md", "# The plan\n")
  await page
    .getByRole("log")
    .getByRole("link", { name: /plan.md/ })
    .click()
  await expect(page.getByRole("article")).toBeVisible()
  const opener = bar(page).getByRole("button", { name: "Connected" })
  await opener.focus()
  await page.keyboard.press("Enter")
  await expect(panel(page, "Server")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel(page, "Server")).toBeHidden()
  await expect(opener).toBeFocused()
  // Escape also closes an open file: only the panel was meant.
  await expect(page.getByRole("article")).toBeVisible()
  // The same after a click inside the panel, which takes the focus away from the bar.
  await opener.click()
  await panel(page, "Server").getByRole("heading").click()
  await page.keyboard.press("Escape")
  await expect(panel(page, "Server")).toBeHidden()
  await expect(page.getByRole("article")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("article")).toBeHidden()
})

test("server-status: Server block on home", async ({ page, claude }) => {
  await claude.begins("listen")
  const block = serverBlock(page)
  await expect(block).toContainText("Server connected")
  const facts = {
    Claude: "Ready",
    "Running for": "<1 min",
    "Sessions open": "1",
    Memory: /^[1-9]\d* MB$/,
    Version: /^\d+\.\d+\.\d+/,
  }
  for (const [name, value] of Object.entries(facts))
    await expect(fact(page, name).first()).toHaveText(value)
  await bar(page).getByRole("button", { name: "Connected" }).click()
  for (const name of ["Running for", "Memory", "Version"])
    await expect(fact(page, name).last()).toHaveText(
      (await fact(page, name).first().textContent())!
    )
})

test("server-status: Server gone", async ({ page, claude, run }) => {
  await run(work)
  await claude.begins("ask", question)
  await expect(bar(page)).toContainText("1 waiting for you")
  await page.getByRole("link", { name: "Home" }).click()
  await expect(bar(page)).toContainText("Connected")
  await claude.close()
  await expect(bar(page)).toContainText("Session ended")
  await expect(serverBlock(page)).toContainText("Session ended")
  await expect(page.getByText(/connected/i)).toHaveCount(0)
  await expect(bar(page).getByText("waiting for you")).toBeHidden()
  for (const text of ["1 session", "Claude", "Up "])
    await expect(bar(page)).not.toContainText(text)
  await bar(page).getByRole("button", { name: "Session ended" }).click()
  for (const name of ["Claude", "Sessions open"])
    await expect(fact(page, name)).toHaveText("–")
  for (const name of ["Running for", "Memory"])
    await expect(fact(page, name)).toHaveText(["–", "–"])
})

test("server-status: Question of a run inside a run", async ({
  page,
  claude,
  add,
  run,
}) => {
  const inner = await add(work)
  await run(line("Outer", { name: "Go", runWorkflow: { workflowId: inner } }))
  await claude.begins("ask", question)
  await expect(bar(page)).toContainText("1 waiting for you")
  await expect(
    page.getByRole("button", { name: "Runs, 1 waiting for you" })
  ).toBeVisible()
  await expect(page).toHaveTitle(/^\(1\) /)
})

test("several sessions, and a Claude that does not listen", async ({
  page,
  claude,
  open,
}) => {
  await claude.begins("listen")
  await claude.interrupt()
  await expect(bar(page)).toContainText("Not listening")
  await open(newFolder("billing"))
  await expect(bar(page)).toContainText("2 sessions")
  await expect(fact(page, "Sessions open")).toHaveText("2")
})

test("the request box stays wide beside the server", async ({
  page,
  claude,
}) => {
  expect(claude).toBeDefined()
  for (const width of [1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const box = await page.getByRole("main").locator("form").boundingBox()
    expect(box!.width, `${width}`).toBeGreaterThan(600)
  }
})

test("server-status: Link found again", async ({ page, claude }) => {
  expect(claude).toBeDefined()
  const cut = await cuttable(page)
  await page.getByRole("link", { name: "Home" }).click()
  await page.reload()
  await expect(serverBlock(page)).toContainText("Server connected")
  await expect(bar(page)).toContainText("1 session")
  const mend = await cut()
  await expect(bar(page)).toContainText("Reconnecting")
  await expect(serverBlock(page)).toContainText("Reconnecting")
  for (const text of ["Connected", "Claude", "1 session", "Up "])
    await expect(bar(page)).not.toContainText(text)
  for (const name of ["Claude", "Sessions open"])
    await expect(fact(page, name)).toHaveText("–")
  await mend()
  await expect(bar(page)).toContainText("Connected")
  await expect(bar(page)).toContainText("1 session")
})

test("run-figures: Figures shown on home", async ({ page, claude, run }) => {
  await finished(run, claude, page, async () => {
    await (
      await claude.edit("a.ts")
    ).end({ structuredPatch: [{ lines: ["+one", "+two", "-three"] }] })
    await (await claude.edit("b.ts")).fail("It was not found.")
  })
  await run(work)
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByText("Work, stopped")).toBeVisible()
  await run(
    flow(
      "Checked",
      "start > tests, tests.pass > end, tests.fail > fix, fix > tests",
      { tests: check("true", "false") }
    )
  )
  await page.getByRole("link", { name: "Home" }).click()
  await expect(figures(page)).toContainText(/Runs finished.*1.*1 stopped/)
  await expect(figures(page)).toContainText(/Usual duration.*<1 min/)
  await expect(figures(page)).toContainText(/Lines changed.*3.*\+2.*−1/)
  await expect(figures(page)).toContainText(/Commands run.*2.*1 failed/)
  const days = figures(page).getByRole("listitem")
  await expect(days).toHaveCount(7)
  await expect(days.last()).toContainText(/^\w{3}: 1 run/)
  await expect(days.first()).toContainText(/^\w{3}: 0 runs/)
})

test("run-figures: Figures follow a run", async ({ page, claude, run }) => {
  await finished(run, claude, page)
  await run(work)
  await page.getByRole("link", { name: "Home" }).click()
  await expect(figures(page)).toContainText(/Runs finished\s*1/)
  await page.evaluate(() => Object.assign(window, { same: true }))
  await claude.begins("finish_step", { step: "s1", result: "ok" })
  await expect(figures(page)).toContainText(/Runs finished\s*2/)
  expect(await page.evaluate(() => "same" in window)).toBe(true)
})

test("run-figures: Nothing to count yet", async ({ page, claude, open }) => {
  expect(claude).toBeDefined()
  await expect(serverBlock(page)).toBeVisible()
  await expect(figures(page)).toBeHidden()
  // Nor for what happened in another folder.
  const { address } = await open(newFolder("billing"))
  await page.goto(address)
  await expect(serverBlock(page)).toBeVisible()
  await expect(figures(page)).toBeHidden()
})

test("run-figures: Run deleted", async ({ page, claude, run }) => {
  await finished(run, claude, page)
  await finished(run, claude, page)
  await page.evaluate(() => Object.assign(window, { same: true }))
  await page.getByRole("button", { name: "Delete this run" }).click()
  await expect(figures(page)).toContainText(/Runs finished\s*1/)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(figures(page)).toContainText(/Runs finished\s*2/)
  expect(await page.evaluate(() => "same" in window)).toBe(true)
})

test("run-figures: Figures opened from the bar", async ({
  page,
  claude,
  run,
  add,
  api,
}) => {
  for (let i = 0; i < 3; i++)
    await finished(run, claude, page, async () =>
      (await claude.edit("a.ts")).end({
        structuredPatch: [{ lines: ["+one", "-two"] }],
      })
    )
  await edit(page, { add, api }, flow("Other", "start > a, a > end", {}))
  await bar(page).getByRole("button", { name: "3 runs in 7 days" }).click()
  const week = panel(page, "Last 7 days")
  await expect(week.getByRole("listitem")).toHaveCount(7)
  await expect(week.getByRole("listitem").last()).toContainText(/: 3 runs/)
  await expect(fact(page, "Usual duration")).toHaveText("<1 min")
  await expect(fact(page, "Lines changed")).toHaveText("+3 −3")
  await expect(fact(page, "Commands run")).toHaveText("0")
})
