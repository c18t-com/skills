import { rmSync, symlinkSync } from "node:fs"
import type { Page } from "@playwright/test"
import { expect, line, runs, test, visit } from "./claude.ts"
import { action, head, log, put, unfold, work } from "./thread.ts"

const cart = "const before = 1\nconst total = 2\nconst after = 3\n"
const file = (page: Page) => page.getByRole("article")
const doing = (page: Page) =>
  page.getByRole("group", { name: "What Claude is doing" })

/** How many colors the code is written in: one when it is not highlighted. */
const colors = (page: Page) =>
  file(page)
    .locator("[data-line] span")
    .evaluateAll(
      (all) => new Set(all.map((s) => getComputedStyle(s).color)).size
    )

test("run-view: File opened", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "src/cart.ts", cart)
  await claude.read("src/cart.ts")
  await unfold(page, "Plan")
  await action(page, /src\/cart\.ts/).click()
  await expect(file(page)).toContainText("const total = 2")
  await expect(file(page)).toContainText("As it is now")
  await expect(file(page).locator("[data-column-number]")).toHaveText([
    "1",
    "2",
    "3",
  ])
  expect(await colors(page)).toBeGreaterThan(1)
  await page.keyboard.press("Escape")
  await expect(file(page)).toHaveCount(0)
  await expect(action(page, /src\/cart\.ts/)).toBeVisible()
})

test("run-view: From one file to another", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "one.ts", "const one = 1\n")
  put(claude, "two.py", "two = 2\n")
  await claude.read("one.ts")
  await claude.read("two.py")
  await unfold(page, "Plan")
  await action(page, /one\.ts/).click()
  await expect(file(page)).toContainText("const one = 1")
  // The next one is slow to come.
  let release = () => {}
  const held = new Promise<void>((done) => (release = done))
  await page.route("**/ReadAction", async (route) => {
    await held
    await route.continue()
  })
  // What is shown at each frame, and whether the view plays its opening again.
  await page.evaluate(() => {
    const seen: string[] = []
    const first = document.querySelector("article")
    Object.assign(window, { seen })
    const look = () => {
      const now = document.querySelector("article")
      const code = now?.querySelector(".code-view")?.shadowRoot
      const lines = [...(code?.querySelectorAll("[data-line]") ?? [])]
      const isPlain = lines.every((l) => !l.querySelector("span[style]"))
      seen.push(
        now !== first
          ? "another view"
          : lines.length === 0
            ? "empty"
            : isPlain
              ? "plain"
              : lines.map((l) => l.textContent.trim()).join()
      )
      requestAnimationFrame(look)
    }
    look()
  })
  await action(page, /two\.py/).click()
  await expect(action(page, /two\.py/)).toHaveAttribute("aria-current", "true")
  await expect(file(page)).toContainText("const one = 1")
  release()
  await expect(file(page)).toContainText("two = 2")
  const seen = () =>
    page.evaluate(() => [
      ...new Set((window as unknown as { seen: string[] }).seen),
    ])
  // Until the frame of the second one is noted.
  await expect.poll(seen).toContain("two = 2")
  expect(await seen()).toEqual(["const one = 1", "two = 2"])
})

test("run-view: Read file deleted since", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "src/cart.ts", cart)
  await claude.read("src/cart.ts")
  rmSync(claude.path("src/cart.ts"))
  await unfold(page, "Plan")
  await action(page, /src\/cart\.ts/).click()
  await expect(file(page)).toContainText("no longer in the project")
})

test("a file read outside the project cannot be opened", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await claude.read("../secret.md")
  await head(page, "Plan").click()
  await expect(visit(page, "Plan")).toContainText("Outside the project")
  await expect(action(page, /secret/)).toHaveCount(0)
})

test("run-view: Read file that contains a script", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  put(claude, "a.html", `<script>document.title = "ran"</script>\n<b>Hi</b>\n`)
  await claude.read("a.html")
  await unfold(page, "Plan")
  await action(page, /a\.html/).click()
  await expect(file(page)).toContainText(
    `<script>document.title = "ran"</script>`
  )
  await expect(file(page).locator("iframe, script, b")).toHaveCount(0)
  await expect(page).not.toHaveTitle("ran")
})

test("run-view: Open file reloaded", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "src/cart.ts", cart)
  await claude.replace("src/cart.ts", "const total = 2", "const total = 4")
  await unfold(page, "Plan")
  await action(page, /src\/cart\.ts/).click()
  await expect(file(page)).toContainText("const total = 4")
  await page.reload()
  await expect(file(page)).toContainText("const total = 2")
  await expect(file(page)).toContainText("const total = 4")
})

test("run-view: Edit opened", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "src/cart.ts", cart)
  await claude.replace("src/cart.ts", "const total = 2", "const total = 4")
  // The diff stays that of the edit.
  put(claude, "src/cart.ts", "")
  await unfold(page, "Plan")
  await action(page, /src\/cart\.ts/).click()
  const lines = (type: string) =>
    file(page).locator(`[data-line][data-line-type=${type}]`)
  await expect(lines("change-deletion")).toHaveText("const total = 2")
  await expect(lines("change-addition")).toHaveText("const total = 4")
  await expect(lines("context")).toHaveText([
    "const before = 1",
    "const after = 3",
  ])
  await expect(file(page).locator("[data-column-number]")).toHaveText([
    "1",
    "2",
    "2",
    "3",
  ])
  await expect(file(page).getByRole("banner")).toHaveCount(0)
  await expect(file(page)).toContainText("+1 -1")
  expect(await colors(page)).toBeGreaterThan(1)
})

test("run-view: Failed command opened", async ({ page, claude, run }) => {
  await run(line("Work", runs("Tests")))
  const command = "npm test -- --run src/cart.test.ts\necho over"
  await (
    await claude.start("Bash", { command })
  ).fail("Exit code 1\n2 tests failed")
  await unfold(page, "Tests")
  const line1 = action(page, /npm test/)
  await expect(line1).toHaveAttribute("aria-expanded", "false")
  await line1.click()
  await expect(line1).toContainText(command)
  await expect(page.getByLabel("Output", { exact: true })).toHaveText(
    "Exit code 1\n2 tests failed"
  )
})

test("run-view: Current file opened", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "src/cart.ts", cart)
  await claude.edit("src/cart.ts")
  await doing(page)
    .getByRole("button", { name: /src\/cart\.ts/ })
    .click()
  await expect(file(page)).toContainText("const total = 2")
})

test("run-view: Current command opened", async ({ page, claude, run }) => {
  await run(line("Work", runs("Tests")))
  const command = await claude.start("Bash", { command: "npm test" })
  await doing(page)
    .getByRole("button", { name: /npm test/ })
    .click()
  await expect(action(page, /npm test/)).toHaveAttribute(
    "aria-expanded",
    "true"
  )
  await expect(visit(page, "Tests")).toContainText("still running")
  await command.end({ stdout: "all good", stderr: "" })
  await expect(page.getByLabel("Output", { exact: true })).toHaveText(
    "all good"
  )
})

test("run-view: Current command opened in the thread", async ({
  page,
  claude,
  run,
}) => {
  await run(line("Work", runs("Tests")))
  await claude.start("Bash", { command: "npm test" })
  await log(page).getByRole("button", { name: "Running npm test" }).click()
  await expect(head(page, "Tests")).toHaveAttribute("aria-expanded", "true")
  await expect(action(page, /npm test/)).toHaveAttribute(
    "aria-expanded",
    "true"
  )
  await expect(visit(page, "Tests")).toContainText("still running")
})

test("run-view: Next file from its start", async ({ page, claude, run }) => {
  await run(work)
  for (const name of ["one", "two"]) {
    const lines = Array.from(
      { length: 1000 },
      (_, i) => `const ${name}${i} = 0`
    )
    put(claude, `${name}.ts`, lines.join("\n"))
    await claude.read(`${name}.ts`)
  }
  await unfold(page, "Plan")
  await action(page, /one\.ts/).click()
  const view = page.getByRole("region", { name: "Content of the file" })
  await expect(view).toContainText("one999")
  await view.focus()
  await page.keyboard.press("End")
  await expect(view.getByText("one999")).toBeInViewport()
  await action(page, /two\.ts/).click()
  await expect(
    view.getByText("two0", { exact: false }).first()
  ).toBeInViewport()
})

test("run-view: Open file changed", async ({ page, claude, run }) => {
  await run(line("Work", runs("Tests")))
  put(claude, "src/cart.ts", cart)
  await claude.read("src/cart.ts")
  await unfold(page, "Tests")
  await action(page, /src\/cart\.ts/).click()
  await expect(file(page)).toContainText("const total = 2")
  await claude.replace("src/cart.ts", "const total = 2", "const total = 4")
  await expect(file(page)).toContainText("const total = 4")
  const command = await claude.start("Bash", { command: "npm run format" })
  put(claude, "src/cart.ts", "const formatted = 5\n")
  await command.end({ stdout: "", stderr: "" })
  await expect(file(page)).toContainText("const formatted = 5")
})

test("run-view: Image read", async ({ page, claude, run }) => {
  await run(work)
  const pixel =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
  put(claude, "screen.png", Buffer.from(pixel, "base64"))
  await claude.read("screen.png")
  await unfold(page, "Plan")
  await action(page, /screen\.png/).click()
  const image = file(page).getByRole("img", { name: "screen.png" })
  await expect(image).toBeVisible()
  expect(await image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1)
})

test("run-view: File that cannot be read", async ({ page, claude, run }) => {
  await run(work)
  put(claude, "one.ts", "const one = 1\n")
  put(claude, "later.ts", "")
  await claude.read("one.ts")
  await claude.read("later.ts")
  rmSync(claude.path("later.ts"))
  put(claude, "../secret.ts", "secret")
  symlinkSync(claude.path("../secret.ts"), claude.path("later.ts"))
  await unfold(page, "Plan")
  await action(page, /one\.ts/).click()
  await expect(file(page)).toContainText("const one = 1")
  await action(page, /later\.ts/).click()
  await expect(file(page)).toHaveAccessibleName("later.ts")
  await expect(file(page)).toContainText("could not be read")
  await expect(file(page)).not.toContainText("const one = 1")
})

test("a new action fades in", async ({ page, claude, run }) => {
  await run(work)
  await claude.read("first.ts")
  await head(page, "Plan").click()
  await expect(action(page, /first\.ts/)).toBeVisible()
  await page.evaluate(() => {
    const list = document.querySelector('ul[aria-label="Actions of Plan"]')!
    new MutationObserver(() => {
      const last = list.lastElementChild!
      Object.assign(window, { moving: last.getAnimations().length })
    }).observe(list, { childList: true })
  })
  await claude.read("second.ts")
  await expect(action(page, /second\.ts/)).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { moving: number }).moving)
  ).toBe(1)
})
