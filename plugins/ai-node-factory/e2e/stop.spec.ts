import type { Page } from "@playwright/test"
import { edit, expect, line, start, test } from "./claude.ts"
import { work } from "./thread.ts"

const stop = (page: Page) =>
  page.getByRole("button", { name: "Stop", exact: true })

test("run-view: Run stopped", async ({ page, claude, run }) => {
  await run(
    line("Work", { name: "Tests", claude: { commands: "COMMAND_RULE_RUN" } })
  )
  await expect(stop(page)).toHaveText("Stop")
  await stop(page).click()
  await expect(page.getByText("Work, stopped")).toBeVisible()
  await expect(page.getByText("You ended this run.")).toBeVisible()
  expect((await claude.start("Bash", { command: "npm test" })).refused).toMatch(
    /stopped|ended/
  )
  expect((await claude.edit("cart.ts")).refused).toMatch(/stopped|ended/)
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0)
})

test("run-view: Paused run stopped", async ({
  page,
  claude,
  api,
  run,
  add,
}) => {
  const id = await run(work, "Export")
  await page.getByRole("button", { name: "Pause" }).click()
  await expect(page.getByText("Work, paused")).toBeVisible()
  await stop(page).click()
  await expect(page.getByText("Work, stopped")).toBeVisible()
  const workflow = await add(work)
  await start(api, workflow, "First")
  await claude.call("listen")
  const waits = await start(api, workflow, "Second")
  await page.goto(new URL(`/runs/${waits}`, page.url()).href)
  await expect(page.getByText("Work, waiting for its turn")).toBeVisible()
  await stop(page).click()
  await expect(page.getByText("Work, stopped")).toBeVisible()
  expect(waits).not.toBe(id)
})

test("run-view: Run already over", async ({ page, claude, api, run }) => {
  const id = await run(work)
  await expect(stop(page)).toBeVisible()
  await api("RunService/EndRun", { id })
  await expect(page.getByText("Work, stopped")).toBeVisible()
  const none = async () => {
    await expect(stop(page)).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0)
    await expect(page.getByRole("switch", { name: "No limits" })).toHaveCount(0)
  }
  await none()
  await run(line("Short", { name: "Plan", claude: {} }))
  await claude.begins("finish_step", { step: "s1", result: "ok" })
  await expect(page.getByText("Short, finished")).toBeVisible()
  await none()
})

test("run-view: Stop in a narrow window", async ({ page, run }) => {
  await page.setViewportSize({ width: 720, height: 800 })
  await run(work, "A request whose name takes all the room there is up there")
  await expect(stop(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("button", { name: "Pause" })).toBeInViewport({
    ratio: 1,
  })
  // Only its icon.
  expect((await stop(page).boundingBox())!.width).toBeLessThan(40)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(720)
})

test("workflow-assistant: Stopped while working", async ({
  page,
  claude,
  add,
  api,
}) => {
  await edit(page, { add, api }, work)
  const box = page.getByLabel("Message to Claude")
  const said = page.getByRole("log")
  await box.fill("Test first")
  const given = claude.call("listen")
  await page.keyboard.press("Enter")
  await given
  await expect(said).toContainText("Working on the steps")
  await stop(page).click()
  await expect(said).toContainText(
    "You stopped Claude. The workflow is unchanged."
  )
  await expect(stop(page)).toHaveCount(0)
  const again = claude.call("listen")
  await page.getByRole("button", { name: "Send again" }).click()
  expect(await again).toContain("Test first")
  await expect(said).toContainText("Working on the steps")
})
