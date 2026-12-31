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
import {
  canvas,
  card,
  edit as open,
  expect,
  type Fixtures,
  flow,
  inView,
  middle,
  select,
  settings,
  start,
  still,
  test,
} from "./claude.ts"

const check = {
  id: "tests",
  name: "Tests",
  check: { commands: [{ name: "Tests", run: "npm test" }] },
}
const between = {
  add: [check],
  links: [
    { from: "c", output: "out", to: "tests" },
    { from: "tests", output: "pass", to: "end" },
    { from: "tests", output: "fail", to: "c" },
  ],
}

test("workflow-assistant: List of changes", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, {
    ...between,
    set: [{ id: "c", name: "Build it all" }],
    remove: ["b"],
    links: [...between.links, { from: "a", output: "out", to: "c" }],
  })
  const list = panel(page).getByRole("list", { name: "What changed" })
  for (const change of ["Added Tests", "Changed Build it all", "Removed B"])
    await expect(
      list.getByRole("button", { name: change, exact: true })
    ).toBeVisible()
  await expect(list.getByRole("button")).toHaveCount(3)
})

test("workflow-assistant: Go to a changed step", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, between)
  await still(page)
  const from = await middle(canvas(page))
  await page.mouse.move(from.x, from.y)
  await page.mouse.wheel(0, 3000)
  await expect.poll(() => inView(page, "Tests")).toBe(false)
  await panel(page).getByRole("button", { name: "Added Tests" }).click()
  await expect(settings(page)).toHaveAccessibleName("Settings of Tests")
  await expect.poll(() => inView(page, "Tests")).toBe(true)
})

test("changed settings of the workflow open from the answer", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, { settings: { model: "MODEL_OPUS" } })
  await panel(page).getByRole("button", { name: "Changed Settings" }).click()
  await expect(
    page
      .getByRole("complementary", { name: "Workflow settings" })
      .getByRole("combobox", { name: "Model" })
  ).toHaveText("Opus")
})

test("workflow-assistant: Step gone since", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { id } = await open(page, { add, api }, abc)
  await changed(page, claude, between)
  const added = panel(page).getByRole("button", { name: "Added Tests" })
  await expect(added).toBeEnabled()
  await api("WorkflowService/EditWorkflow", {
    id,
    edit: { remove: { ids: ["tests"] } },
  })
  await expect(added).toBeVisible()
  await expect(added).toBeDisabled()
})

test("a group left as the developer changed it is shown as still there", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { id, now } = await open(page, { add, api }, abc)
  const edit = (change: object) =>
    api("WorkflowService/EditWorkflow", { id, edit: change })
  await edit({ addGroup: { steps: ["a"] } })
  const group = (await now()).groups[0]
  const message = messageIn(await tell(page, claude))
  await edit({ setGroup: { id: group.id, name: "Mine" } })
  await claude.begins("change_workflow", {
    message,
    answer: "Done.",
    groups: [{ id: group.id, name: "His" }],
  })
  const left = panel(page).getByRole("button", { name: /Mine/ })
  await expect(left).toBeEnabled()
  await expect(left.getByText("Mine")).toHaveCSS("text-decoration-line", "none")
})

test("workflow-assistant: Commands added", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, between)
  await expect(
    panel(page).getByRole("list", { name: "What changed" })
  ).toContainText("npm test")
})

test("workflow-assistant: Undone from the answer", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { now } = await open(page, { add, api }, abc)
  const before = await now()
  await changed(page, claude, three)
  await expect(card(page, "Z")).toBeVisible()
  await undo(page).click()
  await expect(card(page, "Z")).toBeHidden()
  await expect(undo(page)).toBeHidden()
  expect(await now()).toEqual(before)
})

test("workflow-assistant: Edited since", async ({ page, claude, add, api }) => {
  const { now } = await open(page, { add, api }, abc)
  const before = await now()
  await changed(page, claude, three)
  await expect(undo(page)).toBeVisible()
  const answered = await now()
  await page.getByLabel("Workflow name").fill("Mine")
  await expect(undo(page)).toBeHidden()
  const back = page.getByRole("button", { name: "Undo", exact: true })
  await back.click()
  await expect.poll(now).toEqual(answered)
  await back.click()
  await expect.poll(now).toEqual(before)
})

test("workflow-assistant: About a step", async ({ page, claude, add, api }) => {
  const named = flow("Three", "start > a, a > end", {
    a: { name: "Build the feature", claude: { instructions: "Build." } },
  })
  await open(page, { add, api }, named)
  await select(page, "Build the feature")
  await expect(panel(page)).toContainText("About Build the feature")
  const given = await tell(page, claude)
  expect(given).toContain('The step "Build the feature", whose id is a.')
})

test("workflow-assistant: Nothing selected", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  expect(await tell(page, claude)).not.toContain("What it is about")
  await expect(panel(page)).not.toContainText("About")
})

test("workflow-assistant: Each workflow its own", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  await open(page, { add, api }, { ...abc, name: "Other" })
  await expect(suggestions(page)).toBeVisible()
  await expect(panel(page)).not.toContainText(wish)
  await page.goBack()
  await expect(panel(page)).toContainText(wish)
})

test("workflow-assistant: Suggestion sent", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  const given = claude.call("listen")
  await suggestions(page).getByRole("button", { name: "Run the tests" }).click()
  expect(await given).toContain("Run the tests")
  await expect(panel(page).getByRole("log")).toContainText("Run the tests")
  await expect(panel(page)).toContainText("Working on the steps")
})

test("workflow-assistant: Already there", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  const offered = suggestions(page).getByRole("button", {
    name: "Run the tests",
  })
  await expect(offered).toBeVisible()
  await changed(page, claude, between)
  await expect(suggestions(page)).toBeVisible()
  await expect(offered).toBeHidden()
})

test("workflow-assistant: Sent during a run", async ({
  page,
  claude,
  add,
  api,
}) => {
  await start(api, await add(abc))
  await claude.call("listen")
  await open(page, { add, api }, { ...abc, name: "Other" })
  await panel(page).getByLabel("Message to Claude").fill(wish)
  await page.keyboard.press("Enter")
  await expect(panel(page)).toContainText(
    "Claude answers after its current step"
  )
})

test("workflow-assistant: Claude not listening", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await claude.begins("listen")
  await claude.interrupt()
  await expect(
    page.getByText("Claude is not listening", { exact: false }).first()
  ).toBeVisible()
  await panel(page).getByLabel("Message to Claude").fill(wish)
  await page.keyboard.press("Enter")
  await expect(panel(page)).toContainText("/ai-node-factory:start")
  await expect(panel(page).getByRole("log")).toContainText(wish)
  expect(await claude.call("listen")).toContain(wish)
})

test("a message that Claude did not answer is sent again", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await tell(page, claude)
  await claude.interrupt()
  const given = claude.call("listen")
  await panel(page).getByRole("button", { name: "Send again" }).click()
  expect(await given).toContain(wish)
})

test("the conversation is closed and opened again", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, {})
  const toggle = page
    .getByRole("banner")
    .getByRole("button", { name: "Build with Claude" })
  await panel(page)
    .getByRole("button", { name: "Close the conversation" })
    .click()
  await expect(panel(page)).not.toBeInViewport()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await toggle.click()
  await expect(panel(page)).toBeInViewport()
})

test("workflow-assistant: Link to the new workflow", async ({
  page,
  claude,
  add,
  api,
}) => {
  await open(page, { add, api }, abc)
  await changed(page, claude, {
    create: true,
    name: "Fix a bug",
    add: [
      { id: "fix", name: "Find the cause", claude: {} },
      { id: "over", name: "Over", end: {} },
    ],
    links: [
      { from: "start", output: "out", to: "fix" },
      { from: "fix", output: "out", to: "over" },
    ],
  })
  await expect(card(page, "A")).toBeVisible()
  await page.evaluate(() => Object.assign(window, { same: true }))
  await panel(page).getByRole("link", { name: "Fix a bug" }).click()
  await expect(card(page, "Find the cause")).toBeVisible()
  await expect(card(page, "A")).toHaveCount(0)
  expect(page.context().pages()).toHaveLength(1)
  expect(await page.evaluate(() => "same" in window)).toBe(true)
})

const improve = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: "Improve from runs" })

/** Opens a workflow of which a run has been stopped. */
async function ran({
  page,
  claude,
  add,
  api,
}: { page: Page } & Pick<Fixtures, "claude" | "add" | "api">) {
  const { id } = await open(page, { add, api }, abc)
  const run = await start(api, id)
  await claude.call("listen")
  await api("RunService/EndRun", { id: run })
}

test("workflow-assistant: No ended run", async ({ page, claude, add, api }) => {
  const { id } = await open(page, { add, api }, abc)
  await expect(improve(page)).toBeHidden()
  await start(api, id)
  await claude.call("listen")
  await expect(improve(page)).toBeHidden()
})

test("workflow-assistant: Run ends while editing", async ({
  page,
  claude,
  add,
  api,
}) => {
  await ran({ page, claude, add, api })
  await expect(improve(page)).toBeVisible()
})

test("workflow-assistant: Button clicked", async ({
  page,
  claude,
  add,
  api,
}) => {
  await ran({ page, claude, add, api })
  await panel(page)
    .getByRole("button", { name: "Close the conversation" })
    .click()
  await expect(panel(page)).not.toBeInViewport()
  await select(page, "A")
  const given = claude.call("listen")
  await improve(page).click()
  await expect(panel(page)).toBeInViewport()
  await expect(panel(page).getByRole("log")).toContainText(
    "Suggest improvements from the last runs of this workflow"
  )
  const received = await given
  expect(received).toContain("Ended runs read: 1,")
  expect(received).not.toContain("What it is about")
})

test("workflow-assistant: Replies to proposals", async ({
  page,
  claude,
  add,
  api,
}) => {
  await ran({ page, claude, add, api })
  const given = claude.call("listen")
  await improve(page).click()
  await claude.begins("change_workflow", {
    message: messageIn(await given),
    answer: "1. Do less.",
    replies: ["Fais la 1", "Fais les deux"],
  })
  await expect(suggestions(page).getByRole("button")).toHaveText([
    "Fais la 1",
    "Fais les deux",
  ])
  const next = claude.call("listen")
  await suggestions(page).getByRole("button", { name: "Fais la 1" }).click()
  expect(await next).toContain("Fais la 1")
  await expect(panel(page).getByRole("log")).toContainText("Fais la 1")
})

test("the button of the improvements comes and leaves with a movement", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { id } = await open(page, { add, api }, abc)
  const run = await start(api, id)
  await claude.call("listen")
  // Read in the page as the movements start: they are over before the test could ask.
  const moves = () =>
    page.evaluate(() => {
      const all: string[] = []
      Object.assign(window, { all })
      document.addEventListener("animationstart", (e) =>
        all.push(e.animationName)
      )
    })
  const seen = () =>
    page.evaluate(() => (window as unknown as { all: string[] }).all)
  await moves()
  await api("RunService/EndRun", { id: run })
  await expect.poll(seen).toContain("comes")
  await expect(improve(page)).toBeVisible()
  await moves()
  await api("RunService/DeleteRun", { ids: [run] })
  await expect.poll(seen).toContain("leaves")
  await expect(improve(page)).toBeHidden()
})

test("no improvement is asked once the session is over", async ({
  page,
  claude,
  add,
  api,
}) => {
  await ran({ page, claude, add, api })
  await expect(improve(page)).toBeEnabled()
  await claude.close()
  await expect(improve(page)).toBeDisabled()
})

test("the button of the improvements leaves Run it on the screen", async ({
  page,
  claude,
  add,
  api,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await ran({ page, claude, add, api })
  await expect(improve(page)).toBeVisible()
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Run it" })
  ).toBeInViewport({ ratio: 1 })
})
