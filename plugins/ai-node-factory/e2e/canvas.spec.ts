import type { Locator } from "@playwright/test"
import {
  canvas,
  card,
  drag,
  edit,
  expect,
  grip,
  hold,
  inView,
  large,
  middle,
  place,
  select,
  settings,
  still,
  test,
  tile,
} from "./claude.ts"
import { abc, fork, undo, redo, tabTo, pick } from "./editor.ts"

test.use({ viewport: { width: 1440, height: 900 } })
// Every test needs a session.
test.beforeEach(({ claude }) => expect(claude).toBeDefined())

test("workflow-editor: Tidied", async ({ page, add, api }) => {
  const { now, links } = await edit(
    page,
    { add, api },
    {
      ...fork,
      steps: fork.steps.map((s) => ({ ...s, position: { x: 0, y: 0 } })),
    }
  )
  const before = { ...(await now()), links: await links() }
  await page.getByRole("button", { name: "Tidy up" }).click()
  await still(page)
  const boxes = await Promise.all(
    ["Start", "A", "Tests", "B", "End"].map((name) =>
      card(page, name).boundingBox()
    )
  )
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(
        a!.x + a!.width <= b!.x ||
          b!.x + b!.width <= a!.x ||
          a!.y + a!.height <= b!.y ||
          b!.y + b!.height <= a!.y
      ).toBe(true)
  const bare = (s: object) => ({ ...s, position: undefined })
  const after = { ...(await now()), links: await links() }
  expect(after.steps.map(bare)).toEqual(before.steps.map(bare))
  expect(after.links).toEqual(before.links)
})

test("workflow-editor: Typing", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  await card(page, "A").click()
  const text = settings(page).getByRole("textbox", { name: "Instructions" })
  await text.press("End")
  await text.pressSequentially("0123456789")
  await expect
    .poll(async () => (await now()).steps[1].claude)
    .toEqual({ instructions: "Do a.0123456789" })
  await undo(page).click()
  await expect(text).toHaveValue("Do a.")
  await expect(undo(page)).toBeDisabled()
  await redo(page).click()
  await expect(text).toHaveValue("Do a.0123456789")
  // Another field is another change, and the shortcuts do the same.
  await settings(page).getByRole("textbox", { name: "Name" }).fill("Plan")
  await canvas(page).click({ position: { x: 300, y: 600 } })
  await page.keyboard.press("ControlOrMeta+z")
  await expect(card(page, "A")).toContainText("0123456789")
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expect(card(page, "Plan")).toBeVisible()
})

test("workflow-editor: Editor left", async ({ page, add, api }) => {
  const { id } = await edit(page, { add, api }, abc)
  await page.getByLabel("Workflow name").fill("Renamed")
  await expect(undo(page)).toBeEnabled()
  await edit(page, { add, api }, fork)
  await expect(undo(page)).toBeDisabled()
  await page.goto(new URL(`/workflows/${id}`, page.url()).href)
  await expect(page.getByLabel("Workflow name")).toHaveValue("Renamed")
  await expect(undo(page)).toBeDisabled()
})

test("workflow-editor: See everything", async ({ page, add, api }) => {
  await edit(
    page,
    { add, api },
    {
      ...abc,
      steps: abc.steps.map((s) =>
        s.id === "end" ? { ...s, position: { x: 900, y: 2000 } } : s
      ),
    }
  )
  await still(page)
  expect(await inView(page, "End")).toBe(false)
  await page.getByRole("button", { name: "See everything" }).click()
  await still(page)
  for (const name of ["Start", "A", "B", "C", "End"])
    await expect.poll(() => inView(page, name), name).toBe(true)
})

test("workflow-editor: Small map", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  const before = await place(page)
  const { x, y } = await middle(page.locator(".react-flow__minimap"))
  await drag(page, { x, y }, { x, y: y + 40 })
  await expect.poll(() => place(page)).not.toBe(before)
})

test("workflow-editor: Seen from far", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  const a = card(page, "A")
  await expect(a.getByText("Do a.")).toBeVisible()
  for (let i = 0; i < 6; i++)
    await page.getByRole("button", { name: "Zoom out" }).click()
  await expect(a.getByText("Do a.")).toBeHidden()
  const name = a.locator(".far-name")
  await expect(name).toBeVisible()
  const size = await name.evaluate((n) =>
    parseFloat(getComputedStyle(n).fontSize)
  )
  expect(size).toBeGreaterThan(20)
})

test("workflow-editor: Found", async ({ page, add, api }) => {
  await edit(
    page,
    { add, api },
    {
      ...abc,
      steps: abc.steps.map((s) =>
        s.id === "c"
          ? { ...s, name: "Review", position: { x: 4000, y: 3000 } }
          : s
      ),
    }
  )
  await page.keyboard.press("ControlOrMeta+k")
  await page.keyboard.type("review")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("complementary", { name: "Settings of Review" })
  ).toBeVisible()
  await expect.poll(() => inView(page, "Review")).toBe(true)
})

test("workflow-editor: Not found", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  await page.getByRole("button", { name: "Find a step" }).click()
  await page.keyboard.type("zzz")
  await expect(page.getByText("No step with that name")).toBeVisible()
})

const broken = {
  ...abc,
  steps: abc.steps.map((s) =>
    s.id === "c"
      ? { ...s, claude: { instructions: "" }, position: { x: -3000, y: 2500 } }
      : s
  ),
  links: abc.links.filter((l) => l.from !== "c"),
}

test("workflow-editor: Two problems", async ({ page, add, api }) => {
  await edit(page, { add, api }, broken)
  // C, whose way out is not linked and that has nothing to do, and the end that nothing leads to.
  await expect(page.getByRole("button", { name: "3 to fix" })).toBeVisible()
  await edit(page, { add, api }, { ...abc, links: broken.links })
  await expect(page.getByRole("button", { name: "2 to fix" })).toBeVisible()
})

test("workflow-editor: Problem chosen", async ({ page, add, api }) => {
  await edit(page, { add, api }, broken)
  await page.getByRole("button", { name: "3 to fix" }).click()
  await page
    .getByRole("menuitem", { name: "Claude has no instructions" })
    .click()
  await expect(settings(page)).toHaveAccessibleName("Settings of C")
  await expect(settings(page)).toContainText("Claude has no instructions")
  await expect.poll(() => inView(page, "C")).toBe(true)
})

test("workflow-editor: Problem solved", async ({ page, add, api }) => {
  await edit(
    page,
    { add, api },
    {
      ...abc,
      steps: broken.steps,
    }
  )
  await expect(page.getByRole("button", { name: "Run it" })).toBeDisabled()
  await page.getByRole("button", { name: "1 to fix" }).click()
  await page.getByRole("menuitem").click()
  await settings(page)
    .getByRole("textbox", { name: "Instructions" })
    .fill("Do it.")
  await expect(page.getByRole("button", { name: /to fix/ })).toBeHidden()
  await expect(page.getByRole("button", { name: "Run it" })).toBeEnabled()
})

test("workflow-editor: Workflow built with the keyboard", async ({
  page,
  add,
  api,
}) => {
  const { links } = await edit(
    page,
    { add, api },
    {
      name: "Empty",
      steps: [
        { id: "start", name: "Start", start: {}, position: { x: 0, y: 0 } },
      ],
      links: [],
    }
  )
  const press = async (to: Locator) => {
    await tabTo(page, to)
    await page.keyboard.press("Enter")
  }
  const leadTo = async (step: string) => {
    await press(settings(page).getByRole("combobox", { name: "Next step" }))
    await pick(page, step)
  }
  await press(tile(page, "End"))
  await expect(card(page, "Done")).toBeVisible()
  await press(tile(page, "Claude step"))
  await expect(card(page, "New step")).toBeVisible()
  await tabTo(
    page,
    settings(page).getByRole("textbox", { name: "Instructions" })
  )
  await page.keyboard.type("Build it.")
  await leadTo("Done")
  await press(card(page, "Start"))
  await expect(settings(page)).toHaveAccessibleName("Settings of Start")
  await leadTo("New step")
  await expect.poll(links).toEqual(["New step > Done", "Start > New step"])
  await expect(page.getByRole("button", { name: /to fix/ })).toBeHidden()
  await press(page.getByRole("button", { name: "Run it" }))
  await expect(page.getByRole("combobox", { name: "Workflow" })).toHaveText(
    "Empty"
  )
})

test("workflow-editor: Typing is not a shortcut", async ({
  page,
  add,
  api,
}) => {
  const { now } = await edit(page, { add, api }, abc)
  await card(page, "A").click()
  const text = settings(page).getByRole("textbox", { name: "Instructions" })
  await text.press("End")
  await text.press("Backspace")
  await expect(text).toHaveValue("Do a")
  await text.press("Home")
  await text.press("Delete")
  await expect(text).toHaveValue("o a")
  await expect(card(page, "A")).toBeVisible()
  expect((await now()).steps).toHaveLength(5)
})

test("arrows move a step, and are undone together", async ({
  page,
  add,
  api,
}) => {
  const { now } = await edit(page, { add, api }, abc)
  const before = await now()
  await select(page, "A")
  for (const x of [8, 16, 24]) {
    await page.keyboard.press("ArrowRight")
    await expect
      .poll(async () => (await now()).steps[1].position.x)
      .toBe(before.steps[1].position.x + x)
  }
  await undo(page).click()
  await expect.poll(now).toEqual(before)
})

test("a step follows the hand and is saved once dropped", async ({
  page,
  add,
  api,
}) => {
  const { now } = await edit(page, { add, api }, abc)
  const before = (await card(page, "A").boundingBox())!
  const from = await grip(page, "A")
  await hold(page, from, { x: from.x - 160, y: from.y + 80 })
  const held = (await card(page, "A").boundingBox())!
  expect(Math.abs(held.x - before.x + 160)).toBeLessThan(10)
  expect((await now()).steps[1].position).toEqual({ x: 0, y: 220 })
  await page.mouse.up()
  await still(page)
  const after = (await card(page, "A").boundingBox())!
  expect(Math.abs(after.x - held.x)).toBeLessThan(10)
})

test("workflow-editor: Settings on a small screen", async ({
  page,
  add,
  api,
}) => {
  await page.setViewportSize({ width: 720, height: 900 })
  await edit(page, { add, api }, abc)
  const canvasBefore = (await canvas(page).boundingBox())!
  await page.getByRole("button", { name: "Find a step" }).click()
  await page.keyboard.type("B")
  await page.keyboard.press("Enter")
  await expect(settings(page)).toBeVisible()
  expect(await canvas(page).boundingBox()).toEqual(canvasBefore)
  await still(page)
  const [panel, step] = [
    (await settings(page).boundingBox())!,
    (await card(page, "B").boundingBox())!,
  ]
  expect(step.x + step.width).toBeLessThanOrEqual(panel.x)
  const past = await page.evaluate(
    () =>
      [...document.querySelectorAll("button, input, aside, header")]
        .filter((el) => !el.closest(".react-flow__viewport, nav, .sr-only"))
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.width > 0 && box.right > innerWidth + 1).length
  )
  expect(past).toBe(0)
  await page.getByRole("button", { name: "Close settings" }).click()
  await expect(settings(page)).toBeHidden()
})

test("workflow-editor: Only what is visible", async ({ page, add, api }) => {
  const { now } = await edit(
    page,
    { add, api },
    {
      ...large,
      steps: (large.steps as { start?: object }[]).map((s) =>
        s.start ? { ...s, name: "Start" } : s
      ),
    }
  )
  expect((await now()).steps).toHaveLength(105)
  await still(page)
  const drawn = await canvas(page).locator(".react-flow__node").count()
  expect(drawn).toBeGreaterThan(1)
  expect(drawn).toBeLessThan(30)
})
