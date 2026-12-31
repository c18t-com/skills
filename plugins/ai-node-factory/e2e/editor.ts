import type { Locator, Page } from "@playwright/test"
import { canvas, check, expect, flow, middle } from "./claude.ts"

export const abc = flow("Shop", "start > a, a > b, b > c, c > end", {})
export const fork = flow(
  "Shop",
  "start > a, a > tests, tests.pass > b, b > end",
  {
    tests: check("npm test"),
  }
)

/** An empty place of the canvas. */
export const away = async (page: Page) => {
  const box = (await canvas(page).boundingBox())!
  return { x: box.x + 330, y: box.y + 500 }
}
export const output = (page: Page, name: string) =>
  middle(page.getByLabel(name, { exact: true }))
export const between = async (page: Page, from: string, to: string) => {
  const [a, b] = [
    await output(page, `Next of ${from}`),
    await output(page, `Lead to ${to}`),
  ]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
export const picker = (page: Page) =>
  page.getByRole("dialog", { name: "Step to add" })
export const undo = (page: Page) =>
  page.getByRole("button", { name: "Undo", exact: true })
export const redo = (page: Page) =>
  page.getByRole("button", { name: "Redo", exact: true })

export async function choose(page: Page, of: Locator, option: string) {
  await of.click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

/** Goes through the page with Tab until something has the focus. */
export async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible()
  for (let i = 0; i < 80; i++) {
    const isThere = await to.evaluate(
      // The card is inside what takes the focus.
      (el) =>
        el === document.activeElement ||
        el.closest(".react-flow__node") === document.activeElement
    )
    if (isThere) return
    await page.keyboard.press("Tab")
  }
  throw new Error("Tab does not lead there.")
}

/** Chooses in an open list with the keyboard. */
export async function pick(page: Page, name: string) {
  const option = page.getByRole("option", { name, exact: true })
  await expect(option).toBeVisible()
  await page.keyboard.type(name)
  await expect(option).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(option).toBeHidden()
}
