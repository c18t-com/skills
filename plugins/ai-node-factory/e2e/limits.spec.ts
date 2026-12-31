import type { Page } from "@playwright/test"
import { card, expect, line, test } from "./claude.ts"

const noLimits = (page: Page) => page.getByRole("switch", { name: "No limits" })
const means = (page: Page) =>
  page.getByText("Claude runs any command and changes any file")

const asks = line("Work", { name: "Tests", claude: {} })

/** Chooses the workflow on home, and writes a request. */
async function ready(page: Page, request: string) {
  await page.getByRole("combobox", { name: "Workflow" }).click()
  await page.getByRole("option", { name: "Work", exact: true }).click()
  await page.locator("#request").fill(request)
}

test("run-limits: Started without limits", async ({ page, claude, add }) => {
  const id = await add(asks)
  await ready(page, "Export")
  await noLimits(page).click()
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByText("Work, in progress")).toBeVisible()
  await claude.call("listen")
  const did = await claude.start("Bash", { command: "npm install" })
  expect(did.refused).toBeUndefined()
  await expect(noLimits(page)).toBeChecked()
  await page.goto(new URL(`/workflows/${id}`, page.url()).href)
  await expect(card(page, "Tests")).toContainText("Asks before commands")
})

test("run-limits: Off for a new run", async ({ page, claude, add }) => {
  await add(asks)
  await ready(page, "First")
  await noLimits(page).click()
  await page.getByRole("button", { name: "Start" }).click()
  await expect(noLimits(page)).toBeChecked()
  await page.getByRole("button", { name: "Stop", exact: true }).click()
  await page.getByRole("button", { name: "New run" }).click()
  await expect(noLimits(page)).not.toBeChecked()
  await ready(page, "Second")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page.getByText("Work, in progress")).toBeVisible()
  await expect(noLimits(page)).not.toBeChecked()
  await claude.call("listen")
  const did = await claude.start("Bash", { command: "npm install" })
  expect(did.refused).toContain("ask_to_run")
})

test("run-limits: Explained on home", async ({ page, claude }) => {
  expect(claude.folder).toContain("storefront")
  await expect(means(page)).toBeHidden()
  await noLimits(page).click()
  await expect(means(page)).toHaveText(
    "Claude runs any command and changes any file without asking you."
  )
  const under = await means(page).boundingBox()
  const start = await page.getByRole("button", { name: "Start" }).boundingBox()
  expect(under!.y).toBeGreaterThanOrEqual(start!.y + start!.height)
  await noLimits(page).click()
  await expect(means(page)).toBeHidden()
})

test("run-limits: Explained in the run", async ({ page, run }) => {
  await run(asks)
  await expect(noLimits(page)).not.toBeChecked()
  await expect(means(page)).toBeHidden()
  await noLimits(page).click()
  await expect(means(page)).toHaveText(
    "No limits. Claude runs any command and changes any file without asking you."
  )
  await noLimits(page).click()
  await expect(means(page)).toBeHidden()
})

test("run-limits: Page reloaded without limits", async ({ page, run }) => {
  await run(asks)
  await noLimits(page).click()
  await expect(noLimits(page)).toBeChecked()
  await page.reload()
  await expect(noLimits(page)).toBeChecked()
  await expect(means(page)).toBeVisible()
})

test("run-limits: Imported workflow", async ({ page, claude, add }) => {
  await add(
    line("Work", { name: "Tests", claude: { allowedCommands: ["npm test"] } })
  )
  await ready(page, "Export")
  await noLimits(page).click()
  await page.getByRole("button", { name: "Start" }).click()
  const dialog = page.getByRole("dialog", { name: "Accept these commands?" })
  await expect(dialog).toContainText("npm test")
  await dialog.getByRole("button", { name: "Accept and start" }).click()
  await expect(page.getByText("Work, in progress")).toBeVisible()
  await expect(noLimits(page)).toBeChecked()
  await claude.call("listen")
  const did = await claude.start("Bash", { command: "npm install" })
  expect(did.refused).toBeUndefined()
})

test("run-limits: Run of a past session", async ({
  page,
  claude,
  run,
  open,
}) => {
  const id = await run(asks)
  await claude.close()
  await page.goto((await open()).address)
  await page.goto(new URL(`/runs/${id}`, page.url()).href)
  await expect(page.getByText("Work, paused")).toBeVisible()
  await expect(noLimits(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Resume" }).click()
  await expect(noLimits(page)).not.toBeChecked()
})
