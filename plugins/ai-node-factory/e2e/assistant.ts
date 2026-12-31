import type { Page } from "@playwright/test"
import { type Claude, expect, flow } from "./claude.ts"

export const panel = (page: Page) =>
  page.getByRole("complementary", { name: "Build with Claude" })
export const suggestions = (page: Page) =>
  panel(page).getByRole("list", { name: "Suggestions" })

export const abc = flow("Three", "start > a, a > b, b > c, c > end", {})
export const wish = "Test before the end"

export const messageIn = (given: string) => /message: (\w+)\./.exec(given)![1]

/** Writes in the page, and gives what Claude receives. */
export async function tell(page: Page, claude: Claude, text = wish) {
  const given = claude.call("listen")
  await panel(page).getByLabel("Message to Claude").fill(text)
  await page.keyboard.press("Enter")
  return given
}

/** Asks for a change that Claude makes at once. */
export async function changed(
  page: Page,
  claude: Claude,
  change: Record<string, unknown>
) {
  const message = messageIn(await tell(page, claude))
  await claude.begins("change_workflow", {
    message,
    answer: "Done.",
    ...change,
  })
  await expect(panel(page).getByText("Done.")).toBeVisible()
}

export const three = {
  add: ["x", "y", "z"].map((id) => ({
    id,
    name: id.toUpperCase(),
    claude: { instructions: `Do ${id}.` },
  })),
  links: [
    { from: "c", output: "out", to: "x" },
    { from: "x", output: "out", to: "y" },
    { from: "y", output: "out", to: "z" },
    { from: "z", output: "out", to: "end" },
  ],
}
export const undo = (page: Page) =>
  panel(page).getByRole("button", { name: "Undo these changes" })
