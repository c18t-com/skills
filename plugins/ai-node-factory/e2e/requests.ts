import type { Locator, Page } from "@playwright/test"
import { flow } from "./claude.ts"

export const work = flow("Work", "start > plan, plan > build, build > end", {})
export const request = (page: Page) =>
  page.getByRole("region", { name: "Claude needs you" })
export const answer = (page: Page, name: string) =>
  request(page).getByRole("button", { name })
export const question = {
  question: "Which format do you want?",
  answers: ["CSV", "PDF"],
}
export const longName =
  "Export every invoice of the quarter to a file that the accountant can open ".repeat(
    2
  )

/** How much of a text is not cut off by what holds it, from 0 to 1. */
export const shown = (locator: Locator, said: string) =>
  locator.evaluate((root, said) => {
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const at = texts.currentNode.textContent!.indexOf(said)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(texts.currentNode, at)
      range.setEnd(texts.currentNode, at + said.length)
      const whole = range.getBoundingClientRect()
      let { left, right } = whole
      let el = texts.currentNode.parentElement
      for (; el; el = el.parentElement) {
        if (getComputedStyle(el).overflowX === "visible") continue
        const box = el.getBoundingClientRect()
        left = Math.max(left, box.left)
        right = Math.min(right, box.right)
      }
      return Math.max(0, right - left) / whole.width
    }
    return 0
  }, said)
