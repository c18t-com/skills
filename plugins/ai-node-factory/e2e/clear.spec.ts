import type { Page } from "@playwright/test"
import {
  abc,
  changed,
  messageIn,
  panel,
  suggestions,
  tell,
  three,
  undo,
  wish,
} from "./assistant.ts"
import { type Claude, edit as open, expect, sidebar, test } from "./claude.ts"

const clear = (page: Page) =>
  panel(page).getByRole("button", { name: "Clear the conversation" })
const messages = (page: Page) => panel(page).getByRole("log")
const box = (page: Page) => panel(page).getByLabel("Message to Claude")
const band = (page: Page) =>
  panel(page).getByRole("status").filter({ hasText: "cleared" })

/** From there, the time of the page only passes with runFor: a slow machine does not eat into an offer. */
const freeze = async (page: Page) =>
  page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))

/** Two messages and their answers. */
async function talked(page: Page, claude: Claude) {
  await changed(page, claude, {})
  const message = messageIn(await tell(page, claude, "Again"))
  await claude.begins("change_workflow", { message, answer: "Kept." })
  await expect(panel(page).getByText("Kept.")).toBeVisible()
}

test("workflow-assistant: Cleared from the header", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { now } = await open(page, { add, api }, abc)
  await talked(page, claude)
  const before = await now()
  await clear(page).click()
  await expect(messages(page)).toContainText("Describe how you want to work")
  await expect(suggestions(page)).toBeVisible()
  await expect(messages(page)).not.toContainText(wish)
  await expect(messages(page)).not.toContainText("Done.")
  await expect(band(page)).toContainText("4 messages cleared")
  await expect(band(page).getByRole("button", { name: "Undo" })).toBeVisible()
  await expect(box(page)).toBeFocused()
  expect(await now()).toEqual(before)
})

test("workflow-assistant: Nothing to clear", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await expect(suggestions(page)).toBeVisible()
  await expect(clear(page)).toHaveCount(0)
  await changed(page, claude, {})
  await expect(clear(page)).toBeEnabled()
})

test("workflow-assistant: Button while waiting", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await tell(page, claude)
  await expect(panel(page)).toContainText("Working on the steps")
  await expect(clear(page)).toBeDisabled()
})

test("workflow-assistant: Cleared after a stop", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await tell(page, claude)
  await panel(page).getByRole("button", { name: "Stop" }).click()
  await expect(panel(page)).toContainText("You stopped Claude")
  await clear(page).click()
  await expect(band(page)).toContainText("1 message cleared")
  await expect(messages(page)).not.toContainText(wish)
  await expect(panel(page)).not.toContainText("You stopped Claude")
  await expect(
    panel(page).getByRole("button", { name: "Send again" })
  ).toBeHidden()
})

test("workflow-assistant: Changes of a cleared answer", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { now } = await open(page, { add, api }, abc)
  const before = await now()
  await changed(page, claude, three)
  await expect(undo(page)).toBeVisible()
  await clear(page).click()
  await expect(undo(page)).toBeHidden()
  await band(page).getByRole("button", { name: "Undo" }).click()
  await expect(undo(page)).toBeVisible()
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Undo", exact: true })
    .click()
  await expect.poll(now).toEqual(before)
})

test("workflow-assistant: Brought back", async ({ page, claude, add, api }) => {
  await open(page, { add, api }, abc)
  await talked(page, claude)
  const said = await messages(page).innerText()
  await clear(page).click()
  await band(page).getByRole("button", { name: "Undo" }).click()
  await expect(band(page)).toBeHidden()
  await expect.poll(() => messages(page).innerText()).toBe(said)
  await expect(box(page)).toBeFocused()
})

test("workflow-assistant: Undo not received", async ({
  page,
  claude,
  add,
  api,
}) => {
  await page.clock.install()
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  await freeze(page)
  await clear(page).click()
  await page.route("**/RestoreConversation", (route) => route.abort())
  const offered = band(page).getByRole("button", { name: "Undo" })
  const failed = page.waitForEvent("requestfailed")
  await expect(offered).toBeVisible()
  await page.clock.runFor(7000)
  await offered.click()
  await failed
  // Offered for 8 seconds more: there is time to try again.
  await page.clock.runFor(7000)
  await expect(offered).toBeVisible()
  await page.unroute("**/RestoreConversation")
  await offered.click()
  await expect(messages(page)).toContainText(wish)
  await expect(band(page)).toBeHidden()
})

test("workflow-assistant: Offer over", async ({ page, claude, add, api }) => {
  await page.clock.install()
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  await freeze(page)
  await clear(page).click()
  await expect(band(page)).toBeVisible()
  await page.clock.runFor(7000)
  await expect(band(page)).toBeVisible()
  await page.clock.runFor(1000)
  await expect(band(page)).toBeHidden()
  await expect(suggestions(page)).toBeVisible()
  await expect(messages(page)).not.toContainText(wish)
})

test("workflow-assistant: Cleared again", async ({
  page,
  claude,
  add,
  api,
}) => {
  await page.clock.install()
  await open(page, { add, api }, abc)
  await talked(page, claude)
  await freeze(page)
  await clear(page).click()
  await expect(band(page)).toContainText("4 messages cleared")
  await page.clock.runFor(5000)
  // Sending keeps the offer.
  await changed(page, claude, {})
  await expect(band(page)).toContainText("4 messages cleared")
  await clear(page).click()
  await expect(band(page)).toContainText("2 messages cleared")
  await page.clock.runFor(7000)
  await expect(band(page)).toBeVisible()
  await page.clock.runFor(1000)
  await expect(band(page)).toBeHidden()
})

test("workflow-assistant: Panel closed and opened", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  await clear(page).click()
  await expect(band(page)).toBeVisible()
  await panel(page)
    .getByRole("button", { name: "Close the conversation" })
    .click()
  await expect(panel(page)).not.toBeInViewport()
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Build with Claude" })
    .click()
  await expect(panel(page)).toBeInViewport()
  await expect(band(page).getByRole("button", { name: "Undo" })).toBeVisible()
})

test("workflow-assistant: Workflow left", async ({
  page,
  claude,
  add,
  api,
}) => {
  await add({ ...abc, name: "Other" })
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  await clear(page).click()
  await expect(band(page)).toBeVisible()
  // Without a reload, which would forget it anyway.
  const goTo = async (name: string) => {
    await sidebar(page).getByRole("link", { name: "All workflows" }).click()
    await page.getByRole("link", { name: new RegExp(`^${name}`) }).click()
    await expect(page.getByLabel("Workflow name")).toHaveValue(name)
  }
  await goTo("Other")
  await expect(suggestions(page)).toBeVisible()
  await expect(band(page)).toHaveCount(0)
  await goTo("Three")
  await expect(suggestions(page)).toBeVisible()
  await expect(band(page)).toHaveCount(0)
})
