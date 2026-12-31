import { writeFileSync } from "node:fs"
import type { Page } from "@playwright/test"
import { edit, expect, flow, line, runs, test } from "./claude.ts"
import { action, unfold } from "./thread.ts"

const work = flow("Work", "start > plan, plan > build, build > end", {})
const list = "**Done.** What changed:\n- the `cart`\n- the total"
const copy = (page: Page, what: string) =>
  page.getByRole("button", { name: `Copy ${what}` })

/** Stands for the clipboard, which every test on the machine shares. */
async function clipboard(page: Page) {
  await page.evaluate(() => {
    navigator.clipboard.writeText = (text) => {
      Object.assign(window, { copied: text })
      return Promise.resolve()
    }
  })
  return () =>
    page.evaluate(() => (window as unknown as { copied?: string }).copied)
}

test("run-view: Message copied", async ({ page, claude, run }) => {
  await run(work)
  const copied = await clipboard(page)
  await claude.call("say", { text: list })
  await expect(copy(page, "this message")).toHaveCSS("opacity", "0")
  await page.getByText("the total").hover()
  await expect(copy(page, "this message")).toHaveCSS("opacity", "1")
  await copy(page, "this message").click()
  expect(await copied()).toBe(list)
  const done = page.getByRole("button", { name: "Copied" })
  await expect(done).toBeVisible()
  // Then it can be copied again.
  await expect(done).toHaveCount(0)
  await expect(copy(page, "this message")).toHaveCount(1)
})

test("run-view: Report copied", async ({ page, claude, run }) => {
  await run(line("Work", { name: "Plan", claude: {} }))
  const copied = await clipboard(page)
  await claude.begins("finish_step", { step: "s1", result: list })
  await page.getByRole("region", { name: "Report" }).hover()
  await copy(page, "this report").click()
  expect(await copied()).toBe(list)
})

test("run-view: Output copied", async ({ page, claude, run }) => {
  await run(line("Work", runs("Plan")))
  const copied = await clipboard(page)
  const command = await claude.start("Bash", { command: "npm test" })
  await command.end({ stdout: "12 passed\n1 skipped", stderr: "" })
  await unfold(page, "Plan")
  await action(page, /npm test/).click()
  await page.getByLabel("Output", { exact: true }).hover()
  await copy(page, "this output").click()
  expect(await copied()).toBe("12 passed\n1 skipped")
})

test("run-view: Open file copied", async ({ page, claude, run }) => {
  await run(work)
  const copied = await clipboard(page)
  const read = async (path: string, content: string) => {
    writeFileSync(claude.path(path), content)
    await claude.read(path)
  }
  const show = async (path: string, content: string) => {
    writeFileSync(claude.path(path), content)
    await claude.call("show_file", { path })
  }
  await read("cart.ts", "const total = 2\n")
  await show("plan.md", "# Plan\n\n- first\n")
  await show("page.html", "<h1>Hello</h1>\n")
  await unfold(page, "Plan")
  await action(page, /cart\.ts/).click()
  await copy(page, "this file").click()
  await expect.poll(copied).toBe("const total = 2\n")
  const open = (name: string) =>
    page.getByRole("log").getByRole("link", { name }).click()
  await open("page.html")
  await expect(page.getByRole("article", { name: "page.html" })).toBeVisible()
  await copy(page, "this file").click()
  await expect.poll(copied).toBe("<h1>Hello</h1>\n")
  // The version shown is the one copied.
  await show("plan.md", "# Plan\n\n- second\n")
  await open("plan.md")
  await page.getByRole("button", { name: "Previous version" }).click()
  await expect(page.getByRole("article")).toContainText("first")
  await copy(page, "this file").click()
  await expect.poll(copied).toBe("# Plan\n\n- first\n")
})

test("run-view: Nothing to copy", async ({ page, claude, run }) => {
  await run(line("Work", runs("Plan")))
  writeFileSync(claude.path("cart.ts"), "const total = 2\n")
  await claude.replace("cart.ts", "const total = 2", "const total = 3")
  const dot =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
  writeFileSync(claude.path("dot.png"), Buffer.from(dot, "base64"))
  await claude.read("dot.png")
  await claude.call("show_file", { path: "dot.png" })
  await (await claude.start("Bash", { command: "true" })).end({ stdout: "" })
  await unfold(page, "Plan")
  await action(page, /true/).click()
  await expect(page.getByText("It wrote nothing")).toBeVisible()
  await action(page, /cart\.ts/).click()
  await expect(page.getByRole("article", { name: "cart.ts" })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Copy/ })).toHaveCount(0)
  await action(page, /dot\.png/).click()
  await expect(page.getByRole("img", { name: "dot.png" })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Copy/ })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.getByRole("log").getByRole("link", { name: "dot.png" }).click()
  await expect(page.getByRole("img", { name: "dot.png" })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Copy/ })).toHaveCount(0)
})

test("run-view: Copied with the keyboard", async ({ page, claude, run }) => {
  await run(work)
  const copied = await clipboard(page)
  await claude.call("say", { text: "All good." })
  await expect(page.getByText("All good.")).toBeVisible()
  const button = copy(page, "this message")
  await page.getByRole("log").focus()
  for (let i = 0; i < 20; i++) {
    if (await button.evaluate((b) => b === document.activeElement)) break
    await page.keyboard.press("Tab")
  }
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS("opacity", "1")
  await page.keyboard.press("Enter")
  await expect.poll(copied).toBe("All good.")
})

test("run-view: Copy refused by the browser", async ({ page, claude, run }) => {
  await run(work)
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("no"))
  })
  await claude.call("say", { text: "All good." })
  await page.getByText("All good.").hover()
  await copy(page, "this message").click()
  await expect(
    page.getByText("It could not be copied: the browser refuses it.")
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Copied" })).toHaveCount(0)
})

test("workflow-assistant: Answer copied", async ({
  page,
  claude,
  add,
  api,
}) => {
  await edit(page, { add, api }, work)
  const copied = await clipboard(page)
  const listening = claude.call("listen")
  await page.getByLabel("Message to Claude").fill("What does it do?")
  await page.getByRole("button", { name: "Send" }).click()
  const message = /message: (\w+)/.exec(await listening)![1]
  await claude.begins("change_workflow", { message, answer: list })
  await page.getByText("the total").hover()
  await copy(page, "this message").click()
  expect(await copied()).toBe(list)
})
