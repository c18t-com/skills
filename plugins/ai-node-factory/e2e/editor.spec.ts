import {
  canvas,
  card,
  check,
  drag,
  dragCard,
  edit,
  expect,
  grip,
  middle,
  select,
  settings,
  test,
  tile,
} from "./claude.ts"
import {
  abc,
  fork,
  away,
  output,
  between,
  picker,
  undo,
  choose,
  tabTo,
  pick,
} from "./editor.ts"

test.use({ viewport: { width: 1440, height: 900 } })
// Every test needs a session.
test.beforeEach(({ claude }) => expect(claude).toBeDefined())

test("workflow-editor: Dragged", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  const at = await away(page)
  const from = await middle(tile(page, "Check"))
  await drag(page, from, at)
  const box = (await card(page, "Check").boundingBox())!
  expect(Math.abs(box.x - at.x)).toBeLessThan(120)
  expect(Math.abs(box.y - at.y)).toBeLessThan(40)
  expect((await now()).steps.at(-1)).toMatchObject({
    name: "Check",
    check: { commands: [{ run: "npm test" }] },
  })
})

test("workflow-editor: Clicked", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  const view = await middle(canvas(page))
  await tile(page, "Check").click()
  const box = (await card(page, "Check").boundingBox())!
  expect(view.x).toBeGreaterThan(box.x)
  expect(view.x).toBeLessThan(box.x + box.width)
  expect(view.y).toBeGreaterThan(box.y)
  expect(view.y).toBeLessThan(box.y + box.height)
})

test("workflow-editor: Two clicks", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  for (const count of [1, 2, 3]) {
    await tile(page, "Check").click()
    await expect(card(page, "Check")).toHaveCount(count)
  }
  const boxes = await Promise.all(
    (await card(page, "Check").all()).map((c) => c.boundingBox())
  )
  const places = new Set(
    boxes.map((b) => `${Math.round(b!.x)} ${Math.round(b!.y)}`)
  )
  expect(places.size).toBe(3)
})

test("workflow-editor: Dropped on a link", async ({ page, add, api }) => {
  const { links, now } = await edit(page, { add, api }, abc)
  await drag(
    page,
    await middle(tile(page, "Check")),
    await between(page, "A", "B")
  )
  await expect(card(page, "Check")).toBeVisible()
  await expect
    .poll(links)
    .toEqual(["A > Check", "B > C", "C > End", "Check.pass > B", "Start > A"])
  const y = Object.fromEntries(
    (await now()).steps.map((s) => [s.name, s.position.y])
  )
  expect(y.Check).toBeGreaterThan(y.A)
  expect(y.B).toBeGreaterThan(y.Check + 130)
})

test("the tools of a link appear on it, not from elsewhere", async ({
  page,
  add,
  api,
}) => {
  await edit(page, { add, api }, abc)
  const at = await between(page, "A", "B")
  // Looks at the first frame of the animation.
  await page.evaluate(() => {
    const look = () => {
      const tools = document.querySelector("[aria-label='Insert a step here']")
      if (!tools) return requestAnimationFrame(look)
      const { x, y, width, height } = tools.getBoundingClientRect()
      document.body.dataset.seen = JSON.stringify([
        x + width / 2,
        y + height / 2,
      ])
    }
    look()
  })
  await page.mouse.move(at.x, at.y)
  const body = page.locator("body")
  await expect(body).toHaveAttribute("data-seen", /./)
  const [x, y] = JSON.parse((await body.getAttribute("data-seen"))!) as number[]
  expect(Math.hypot(x - at.x, y - at.y)).toBeLessThan(4)
})

test("workflow-editor: Added from a link", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, abc)
  const at = await between(page, "A", "B")
  await page.mouse.move(at.x, at.y)
  await page.getByRole("button", { name: "Insert a step here" }).click()
  await picker(page).getByRole("option", { name: "Your approval" }).click()
  await expect(card(page, "Your approval")).toBeVisible()
  await expect(picker(page)).toBeHidden()
  await expect
    .poll(links)
    .toEqual([
      "A > Your approval",
      "B > C",
      "C > End",
      "Start > A",
      "Your approval.approved > B",
    ])
})

test("workflow-editor: Kind chosen", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, abc)
  const at = await away(page)
  await drag(page, await output(page, "Next of A"), at)
  await picker(page).getByRole("option", { name: "Claude step" }).click()
  await expect(card(page, "New step")).toBeVisible()
  const box = (await card(page, "New step").boundingBox())!
  expect(Math.abs(box.y - at.y)).toBeLessThan(20)
  await expect
    .poll(links)
    .toEqual(["A > New step", "B > C", "C > End", "Start > A"])
})

test("workflow-editor: Given up", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  const before = await now()
  await drag(page, await output(page, "Next of A"), await away(page))
  await expect(picker(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(picker(page)).toBeHidden()
  expect(await now()).toEqual(before)
  await expect(undo(page)).toBeDisabled()
})

test("workflow-editor: Dropped on the card", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, fork)
  await drag(
    page,
    await output(page, "Tests, Fails"),
    await middle(card(page, "B"))
  )
  await expect.poll(links).toContain("Tests.fail > B")
  await expect(picker(page)).toBeHidden()
})

test("workflow-editor: Dropped on itself", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  const before = await now()
  await drag(page, await output(page, "Next of A"), await grip(page, "A"))
  await expect(picker(page)).toBeHidden()
  expect(await now()).toEqual(before)
})

test("workflow-editor: End moved", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, abc)
  const from = await output(page, "Lead to B")
  await drag(
    page,
    { x: from.x, y: from.y - 24 },
    await output(page, "Lead to C")
  )
  await expect.poll(links).toEqual(["A > C", "B > C", "C > End", "Start > A"])
  await undo(page).click()
  await expect.poll(links).toContain("A > B")
})

test("workflow-editor: Link removed", async ({ page, add, api }) => {
  const { links, now } = await edit(page, { add, api }, abc)
  const at = await between(page, "A", "B")
  await page.mouse.click(at.x + 1, at.y - 20)
  await page.getByRole("button", { name: "Remove this link" }).click()
  await expect.poll(links).toEqual(["B > C", "C > End", "Start > A"])
  expect((await now()).steps).toHaveLength(5)
  // The keyboard does it too.
  const next = await between(page, "B", "C")
  await page.mouse.click(next.x + 1, next.y - 20)
  await page.keyboard.press("Delete")
  await expect.poll(links).toEqual(["C > End", "Start > A"])
  expect((await now()).steps).toHaveLength(5)
})

test("workflow-editor: Chosen in the settings", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, fork)
  await tabTo(page, card(page, "Tests"))
  await page.keyboard.press("Enter")
  await tabTo(page, settings(page).getByRole("combobox", { name: "Passes" }))
  await page.keyboard.press("Enter")
  await pick(page, "End")
  await expect.poll(links).toContain("Tests.pass > End")
})

test("workflow-editor: Emptied in the settings", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, fork)
  await card(page, "Tests").click()
  const passes = settings(page).getByRole("combobox", { name: "Passes" })
  await choose(page, passes, "Nowhere")
  await expect.poll(links).toEqual(["A > Tests", "B > End", "Start > A"])
  await expect(passes).toHaveText("Nowhere")
})

test("workflow-editor: One step selected", async ({ page, add, api }) => {
  await edit(page, { add, api }, fork)
  await card(page, "Tests").click()
  await expect(settings(page)).toBeVisible()
  await expect(
    settings(page).getByRole("textbox", { name: "Command 1" })
  ).toHaveValue("npm test")
  await page.getByRole("button", { name: "Close settings" }).click()
  await expect(settings(page)).toBeHidden()
})

test("workflow-editor: Renamed", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  await card(page, "A").click()
  const name = settings(page).getByRole("textbox", { name: "Name" })
  await name.press("End")
  for (const typed of ["Ab", "Abc"]) {
    await name.press(typed.at(-1)!)
    await expect(card(page, typed)).toBeVisible()
  }
  // Typed in the middle, the cursor stays there.
  await name.press("Home")
  await name.pressSequentially("The ")
  await expect(card(page, "The Abc")).toBeVisible()
  await expect.poll(async () => (await now()).steps[1].name).toBe("The Abc")
})

test("workflow-editor: Several steps selected", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  await select(page, "A")
  await expect(settings(page)).toBeVisible()
  await select(page, "A", "B")
  await expect(settings(page)).toBeHidden()
  await expect(
    page.getByRole("button", { name: "Group 2 steps" })
  ).toBeVisible()
})

test("workflow-editor: Moved together", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  const before = await now()
  await select(page, "A", "B")
  await dragCard(page, "A", -120, 40)
  await expect.poll(async () => (await now()).steps).not.toEqual(before.steps)
  const after = await now()
  const moved = after.steps.map((s, i) => ({
    x: s.position.x - before.steps[i].position.x,
    y: s.position.y - before.steps[i].position.y,
  }))
  expect(moved[1].x).toBeLessThan(-100)
  expect(moved[2]).toEqual(moved[1])
  expect(moved[3]).toEqual({ x: 0, y: 0 })
  // One gesture, one change.
  await undo(page).click()
  await expect.poll(now).toEqual(before)
})

test("workflow-editor: Duplicated", async ({ page, add, api }) => {
  const { now, links } = await edit(page, { add, api }, fork)
  const before = await links()
  // The copy goes beside the step: there has to be room to see it.
  await page.getByRole("button", { name: "Close the conversation" }).click()
  await select(page, "Tests")
  await page.keyboard.press("ControlOrMeta+d")
  await expect(card(page, "Tests")).toHaveCount(2)
  const { steps } = await now()
  const [first, copy] = steps.filter((s) => s.name === "Tests")
  expect(copy.check).toEqual(first.check)
  expect(copy.position.y).toBe(first.position.y)
  expect(copy.position.x).toBeGreaterThan(first.position.x)
  await expect.poll(links).toEqual(before)
})

test("workflow-editor: Start selected with others", async ({
  page,
  add,
  api,
}) => {
  const { now } = await edit(page, { add, api }, abc)
  await select(page, "Start", "A")
  await page.keyboard.press("Delete")
  await expect(card(page, "A")).toBeHidden()
  await expect(card(page, "Start")).toBeVisible()
  expect((await now()).steps.map((s) => s.name)).toEqual([
    "Start",
    "B",
    "C",
    "End",
  ])
})

test("workflow-steps: Start cannot be deleted", async ({ page, add, api }) => {
  const { now } = await edit(page, { add, api }, abc)
  await select(page, "Start")
  await expect(
    settings(page).getByRole("button", { name: "Step actions" })
  ).toBeHidden()
  await page.keyboard.press("Delete")
  await page.keyboard.press("ControlOrMeta+d")
  await expect(card(page, "Start")).toHaveCount(1)
  expect((await now()).steps).toHaveLength(5)
})

test("workflow-editor: In the middle", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, abc)
  await select(page, "B")
  await settings(page).getByRole("button", { name: "Step actions" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(card(page, "B")).toBeHidden()
  await expect(settings(page)).toBeHidden()
  await expect.poll(links).toEqual(["C > End", "Start > A"])
  await expect(card(page, "A").getByLabel(/Leads nowhere/)).toBeVisible()
})

test("workflow-steps: Output linked again", async ({ page, add, api }) => {
  const { links } = await edit(page, { add, api }, abc)
  await drag(
    page,
    await output(page, "Next of A"),
    await middle(card(page, "C"))
  )
  await expect.poll(links).toEqual(["A > C", "B > C", "C > End", "Start > A"])
})

test("workflow-steps: Link to an earlier step", async ({
  page,
  claude,
  add,
  api,
}) => {
  const { links, id } = await edit(
    page,
    { add, api },
    {
      ...fork,
      steps: fork.steps.map((s) =>
        s.id === "tests" ? { ...s, ...check("exit 1") } : s
      ),
    }
  )
  await drag(
    page,
    await output(page, "Tests, Fails"),
    await middle(card(page, "A"))
  )
  await expect.poll(links).toContain("Tests.fail > A")
  await page.getByRole("button", { name: "Run it" }).click()
  await expect(page.getByRole("combobox", { name: "Workflow" })).toHaveText(
    "Shop"
  )
  const { toAccept } = await api("RunService/StartRun", {
    workflow: id,
    request: "Go",
  })
  await api("RunService/StartRun", {
    workflow: id,
    request: "Go",
    accepted: toAccept,
  })
  expect(await claude.call("listen")).toContain("Current step: A")
  expect(await claude.finish("A")).toContain("Current step: A")
})

test("workflow-steps: Link to the start", async ({ page, add, api }) => {
  const { now, links } = await edit(page, { add, api }, fork)
  const before = await links()
  await drag(
    page,
    await output(page, "Tests, Fails"),
    await middle(card(page, "Start"))
  )
  await expect(picker(page)).toBeHidden()
  await select(page, "Tests")
  await settings(page).getByRole("combobox", { name: "Fails" }).click()
  await expect(page.getByRole("option", { name: "Start" })).toBeHidden()
  await expect.poll(links).toEqual(before)
  expect((await now()).links).toHaveLength(4)
})
