import { mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import type { Page } from "@playwright/test"
import { flow, visit, type Claude } from "./claude.ts"

export const work = flow("Work", "start > plan, plan > build, build > end", {})

export const log = (page: Page) => page.getByRole("log")
/** The name of a step in the thread, which unfolds it. */
export const head = (page: Page, name: string) =>
  visit(page, name).getByRole("heading").getByRole("button")
/** Unfolds a step, and waits until its lines no longer move: a click could miss them. */
export async function unfold(page: Page, name: string) {
  await head(page, name).click()
  await visit(page, name).evaluate((step) =>
    Promise.allSettled(
      step
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished)
    )
  )
}
/** What Claude did, in a step that is unfolded. */
export const action = (page: Page, name: string | RegExp) =>
  log(page)
    .getByRole("list", { name: /^Actions of/ })
    .getByRole("button", { name })

/** A file that is there without Claude having written it. */
export function put(claude: Claude, path: string, content: string | Buffer) {
  mkdirSync(dirname(claude.path(path)), { recursive: true })
  writeFileSync(claude.path(path), content)
}
