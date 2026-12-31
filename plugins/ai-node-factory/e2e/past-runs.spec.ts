import type { Page } from "@playwright/test"
import { type Api, expect, flow, sidebar, start, test } from "./claude.ts"
import { log } from "./thread.ts"

const work = flow("Work", "start > plan, plan > build, build > end", {})
const home = (page: Page) => page.getByRole("region", { name: "Runs" })
const bin = (of: ReturnType<typeof home>, name: string) =>
  of.getByRole("button", { name: `Delete ${name}`, exact: true })
const undo = (page: Page) => page.getByRole("button", { name: "Undo" })
const deleteAll = (page: Page) =>
  sidebar(page).getByRole("button", { name: "Delete all" })
const run = (page: Page, name: string) =>
  sidebar(page).getByRole("link", { name: new RegExp(name) })

/** Starts runs, and ends them. */
async function over(api: Api, workflow: string, ...requests: string[]) {
  const ids: string[] = []
  for (const request of requests) {
    const id = await start(api, workflow, request)
    await api("RunService/EndRun", { id })
    ids.push(id)
  }
  return ids
}

test("navigation: Deleted from the sidebar", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  await over(api, await add(work), "Export", "Import")
  await expect(run(page, "port")).toHaveCount(2)
  await run(page, "Export").hover()
  const button = bin(sidebar(page), "Export")
  await expect(button).toHaveCSS("opacity", "1")
  await button.click()
  await expect(run(page, "Export")).toHaveCount(0)
  await expect(home(page)).not.toContainText("Export")
  await expect(home(page)).toContainText("Import")
  await expect(undo(page)).toBeVisible()
  await expect(page.locator("#request")).toBeVisible()
  await page.waitForTimeout(5000)
  await expect(undo(page)).toBeVisible()
})

test("navigation: Deleted from home", async ({
  page,
  claude,
  add,
  api,
  run: begin,
}) => {
  await add(work)
  const id = await begin(work, "Export")
  await claude.call("say", { text: "All good." })
  await api("RunService/EndRun", { id })
  await page.getByRole("link", { name: "Home" }).click()
  await home(page)
    .getByRole("link", { name: /Export/ })
    .hover()
  await bin(home(page), "Export").click()
  await expect(home(page)).not.toContainText("Export")
  await undo(page).click()
  await home(page)
    .getByRole("link", { name: /Export/ })
    .click()
  await expect(log(page)).toContainText("All good.")
})

test("a long title stays as it is when pointed at", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  await over(api, await add(work), "Export every order of the last five years")
  const title = run(page, "Export").getByText(/^Export/)
  // Once it has moved among those that are over.
  await expect(deleteAll(page)).toBeVisible()
  const { width } = (await title.boundingBox())!
  await run(page, "Export").hover()
  expect((await title.boundingBox())!.width).toBe(width)
})

test("navigation: Open run deleted from the sidebar", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  await over(api, await add(work), "Export", "Import")
  await expect(run(page, "port")).toHaveCount(2)
  await run(page, "Export").click()
  await expect(page.getByText("Work, stopped")).toBeVisible()
  // Another one first: the screen stays the same.
  await run(page, "Import").hover()
  await bin(sidebar(page), "Import").click()
  await expect(run(page, "Import")).toHaveCount(0)
  await expect(page.getByText("Work, stopped")).toBeVisible()
  await run(page, "Export").hover()
  await bin(sidebar(page), "Export").click()
  await expect(page.locator("#request")).toBeVisible()
})

test("navigation: Run that is not over", async ({ page, claude, add, api }) => {
  const workflow = await add(work)
  const paused = await start(api, workflow, "Paused")
  await claude.call("listen")
  await api("RunService/PauseRun", { id: paused })
  const waiting = await start(api, workflow, "Waiting")
  await api("RunService/ResumeRun", { id: waiting })
  await claude.call("listen")
  await claude.begins("ask", { question: "Which one?" })
  await start(api, workflow, "Queued")
  await over(api, workflow, "Over")
  await expect(
    sidebar(page).getByRole("button", { name: /^Delete / })
  ).toHaveCount(2)
  await expect(bin(sidebar(page), "Over")).toHaveCount(1)
  await expect(deleteAll(page)).toHaveCount(1)
  await expect(
    home(page).getByRole("button", { name: /^Delete / })
  ).toHaveCount(1)
})

test("navigation: Bin with the keyboard", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  await over(api, await add(work), "Export")
  const button = bin(sidebar(page), "Export")
  await expect(button).toHaveCSS("opacity", "0")
  await run(page, "Export").focus()
  await page.keyboard.press("Tab")
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS("opacity", "1")
  await page.keyboard.press("Enter")
  await expect(run(page, "Export")).toHaveCount(0)
})

const twelve = Array.from({ length: 12 }, (_, i) => `Old ${i}.`)

/** Twelve runs that are over and one that is paused. */
async function many(page: Page, api: Api, workflow: string) {
  const paused = await start(api, workflow, "Paused")
  await api("RunService/PauseRun", { id: paused })
  await over(api, workflow, ...twelve)
  await expect(
    sidebar(page).getByRole("button", { name: /^Delete Old/ })
  ).toHaveCount(12)
}

test("navigation: All deleted", async ({ page, claude, add, api }) => {
  expect(claude).toBeDefined()
  await many(page, api, await add(work))
  await deleteAll(page).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Delete 12 finished runs?")
  await expect(dialog).toContainText("Files of your project stay as they are.")
  await dialog.getByRole("button", { name: "Delete all" }).click()
  await expect(run(page, "Old")).toHaveCount(0)
  await expect(run(page, "Paused")).toHaveCount(1)
  await expect(deleteAll(page)).toHaveCount(0)
})

test("navigation: Not confirmed", async ({ page, claude, add, api }) => {
  expect(claude).toBeDefined()
  await many(page, api, await add(work))
  await deleteAll(page).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Keep them" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(run(page, "Old")).toHaveCount(12)
})

test("navigation: All restored", async ({ page, claude, add, api }) => {
  const workflow = await add(work)
  const first = await start(api, workflow, "Old one")
  await claude.call("listen")
  await claude.call("say", { text: "All good." })
  await api("RunService/EndRun", { id: first })
  await over(api, workflow, "Old two")
  await expect(run(page, "Old")).toHaveCount(2)
  await deleteAll(page).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete all" })
    .click()
  await expect(run(page, "Old")).toHaveCount(0)
  await expect(page.getByText("2 runs are deleted")).toBeVisible()
  await undo(page).click()
  await expect(run(page, "Old")).toHaveCount(2)
  await run(page, "Old one").click()
  await expect(log(page)).toContainText("All good.")
})

test("a run that finishes while the confirmation is open is kept", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  const workflow = await add(work)
  await over(api, workflow, "Old")
  await deleteAll(page).click()
  await over(api, workflow, "Late")
  // Behind the confirmation, which hides its role.
  await expect(
    page.locator('[aria-label="Delete Late"]').first()
  ).toBeAttached()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Delete 1 finished run?")
  await dialog.getByRole("button", { name: "Delete all" }).click()
  await expect(run(page, "Old")).toHaveCount(0)
  await page.reload()
  await expect(run(page, "Late")).toHaveCount(1)
})

test("runs started by another one are deleted with it", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  const workflowId = await add(work)
  const outer = flow("Outer", "start > go, go > end", {
    go: { runWorkflow: { workflowId } },
  })
  await over(api, await add(outer), "Around")
  await expect(run(page, "^Work ")).toHaveCount(1)
  await deleteAll(page).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Delete 2 finished runs?")
  await dialog.getByRole("button", { name: "Delete all" }).click()
  await expect(run(page, "Around")).toHaveCount(0)
  await expect(run(page, "^Work ")).toHaveCount(0)
})

test("navigation: During a search", async ({ page, claude, add, api }) => {
  expect(claude).toBeDefined()
  await over(api, await add(work), "Export", "Import")
  await expect(deleteAll(page)).toBeVisible()
  await page.getByLabel("Search runs").fill("Export")
  await expect(run(page, "Import")).toHaveCount(0)
  await expect(run(page, "Export")).toHaveCount(1)
  await expect(deleteAll(page)).toHaveCount(0)
})
