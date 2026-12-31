import type { Locator, Page } from "@playwright/test"
import {
  card,
  edit,
  expect,
  flow,
  select,
  settings,
  test,
  tile,
} from "./claude.ts"
import { abc, undo, choose } from "./editor.ts"

test.use({ viewport: { width: 1440, height: 900 } })
// Every test needs a session.
test.beforeEach(({ claude }) => expect(claude).toBeDefined())

const all = (page: Page) =>
  page.getByRole("complementary", { name: "Workflow settings" })
const openAll = (page: Page) =>
  page.getByRole("button", { name: "Settings", exact: true }).click()
const tab = (page: Page, name: string) =>
  settings(page).getByRole("tab", { name, exact: true }).click()
const field = (panel: Locator, name: string) =>
  panel.getByRole("combobox", { name, exact: true })

test("workflow-editor: Set once for every step", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  await openAll(page)
  await choose(page, field(all(page), "Model"), "Opus")
  await expect(field(all(page), "Model")).toHaveText("Opus")
  for (const name of ["A", "B"]) {
    await select(page, name)
    await tab(page, "Claude")
    await expect(field(settings(page), "Model")).toHaveText("Workflow: Opus")
  }
  await tile(page, "Claude step").click()
  await expect(settings(page)).toHaveAccessibleName("Settings of New step")
  await tab(page, "Claude")
  await expect(field(settings(page), "Model")).toHaveText("Workflow: Opus")
})

test("workflow-editor: One panel at a time", async ({ page, add, api }) => {
  await edit(page, { add, api }, abc)
  await openAll(page)
  await expect(all(page)).toBeVisible()
  await select(page, "A")
  await expect(settings(page)).toHaveAccessibleName("Settings of A")
  await expect(all(page)).toHaveCount(0)
  await openAll(page)
  await expect(all(page)).toBeVisible()
  await expect(settings(page)).toHaveCount(0)
})

test("workflow-editor: Workflow settings undone", async ({
  page,
  add,
  api,
}) => {
  await edit(page, { add, api }, abc)
  await openAll(page)
  await choose(page, field(all(page), "Files"), "Read only")
  await choose(page, field(all(page), "Model"), "Opus")
  await undo(page).click()
  await expect(field(all(page), "Model")).toHaveText("Same as session")
  await expect(field(all(page), "Files")).toHaveText("Read only")
})

test("workflow-editor: Own choice of a step", async ({ page, add, api }) => {
  await edit(page, { add, api }, { ...abc, settings: { model: "MODEL_OPUS" } })
  await select(page, "A")
  await tab(page, "Claude")
  await choose(page, field(settings(page), "Model"), "Sonnet")
  await expect(field(settings(page), "Model")).toHaveText("Sonnet")
  await expect(
    settings(page).getByRole("button", { name: "Follow the workflow: Model" })
  ).toBeVisible()
  await select(page, "B")
  await tab(page, "Claude")
  await expect(field(settings(page), "Model")).toHaveText("Workflow: Opus")
})

test("workflow-editor: Follow the workflow again", async ({
  page,
  add,
  api,
}) => {
  await edit(
    page,
    { add, api },
    {
      ...flow("Shop", "start > a, a > end", {
        a: { claude: { commands: "COMMAND_RULE_REFUSE", noQuestions: false } },
      }),
      settings: { commands: "COMMAND_RULE_RUN", noQuestions: true },
    }
  )
  await select(page, "A")
  await tab(page, "Permissions")
  const again = (name: string) =>
    settings(page).getByRole("button", { name: `Follow the workflow: ${name}` })
  await expect(field(settings(page), "Questions")).toHaveText("May ask me")
  await again("Questions").click()
  await expect(field(settings(page), "Questions")).toHaveText(
    "Workflow: Never asks"
  )
  await again("Commands").click()
  await expect(field(settings(page), "Commands")).toHaveText(
    "Workflow: Run without asking"
  )
  await expect(again("Commands")).toBeHidden()
})

test("workflow-editor: Commands and skills of the workflow", async ({
  page,
  add,
  api,
}) => {
  await edit(
    page,
    { add, api },
    {
      ...flow("Shop", "start > a, a > end", {
        a: { claude: { allowedCommands: ["npm run own"] } },
      }),
      settings: { skills: ["tdd"] },
    }
  )
  await openAll(page)
  await all(page).getByRole("button", { name: "Add a command" }).click()
  await all(page)
    .getByRole("textbox", { name: "Commands always allowed, 1" })
    .fill("npm test")
  await select(page, "A")
  await tab(page, "Permissions")
  await expect(settings(page).getByText("npm test")).toBeVisible()
  await expect(
    settings(page).getByRole("button", { name: "Remove npm run own" })
  ).toBeVisible()
  await expect(
    settings(page).getByRole("button", { name: "Remove npm test" })
  ).toHaveCount(0)
  await tab(page, "Claude")
  await expect(settings(page).getByText("tdd")).toBeVisible()
  await expect(
    settings(page).getByRole("button", { name: "Remove tdd" })
  ).toHaveCount(0)
})

test("workflow-editor: Card of a step", async ({ page, add, api }) => {
  await edit(
    page,
    { add, api },
    flow("Shop", "start > a, a > b, b > end", {
      b: { claude: { commands: "COMMAND_RULE_ASK" } },
    })
  )
  const asks = (name: string) =>
    card(page, name).getByText("Asks before commands")
  await expect(asks("A")).toBeVisible()
  await openAll(page)
  await choose(page, field(all(page), "Commands"), "Run without asking")
  await expect(asks("A")).toHaveCount(0)
  await expect(asks("B")).toBeVisible()
})
