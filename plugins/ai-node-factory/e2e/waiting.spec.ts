import type { Page } from "@playwright/test"
import { expect, flow, start, test, type Api, type Claude } from "./claude.ts"
import { cuttable } from "./cut.ts"
import { answer, longName, question, request, shown, work } from "./requests.ts"

/** What the icon of the tab shows beside its centre, and the colours of the page it may take. */
const icon = (page: Page) =>
  page.evaluate(async () => {
    const context = document.createElement("canvas").getContext("2d")!
    const pixel = () => context.getImageData(3, 12, 1, 1).data.join()
    const painted = (name: string) => {
      context.fillStyle = getComputedStyle(
        document.documentElement
      ).getPropertyValue(name)
      context.fillRect(0, 0, 24, 24)
      const colour = pixel()
      context.clearRect(0, 0, 24, 24)
      return colour
    }
    const colours = { [painted("--you")]: "you", [painted("--work")]: "app" }
    const image = new Image()
    image.src =
      document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href
    await image.decode()
    context.drawImage(image, 0, 0, 24, 24)
    return colours[pixel()]
  })

test("developer-requests: Icon while a run waits", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await expect.poll(() => icon(page)).toBe("app")
  await claude.begins("ask", question)
  await expect.poll(() => icon(page)).toBe("you")
  // In the colours of the theme, whichever it becomes.
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme })
    await expect.poll(() => icon(page)).toBe("you")
  }
})

test("developer-requests: Icon after the answer", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await claude.begins("ask", question)
  await expect.poll(() => icon(page)).toBe("you")
  await answer(page, "CSV").click()
  await expect.poll(() => icon(page)).toBe("app")
})

test("developer-requests: Icon without the server", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await claude.begins("ask", question)
  await expect.poll(() => icon(page)).toBe("you")
  await claude.close()
  await expect.poll(() => icon(page)).toBe("app")
})

const banner = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Claude needs you" })
const answering = (page: Page) =>
  banner(page).getByRole("button", { name: "Answer" })
const goHome = (page: Page) => page.getByRole("link", { name: "Home" }).click()

test("developer-requests: Banner on another screen", async ({
  page,
  claude,
  run,
}) => {
  await run(work, longName)
  await page.goto(new URL("/workflows", page.url()).href)
  const screen = page.getByRole("banner")
  const before = (await screen.boundingBox())!.y
  await claude.begins("ask", question)
  for (const said of ["Claude needs you", "Export", "Which format do you"])
    await expect(banner(page)).toContainText(said)
  // A long name leaves room for what is asked.
  expect(await shown(banner(page), "Which format do you")).toBe(1)
  await expect(answering(page)).toBeVisible()
  // It pushes the screen down.
  await expect
    .poll(async () => (await screen.boundingBox())!.y)
    .toBeGreaterThan(before)
})

test("developer-requests: No banner on the waiting run", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await expect(banner(page)).toBeHidden()
})

test("developer-requests: Answer from the banner", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await goHome(page)
  const asked = await claude.begins("ask", question)
  await answering(page).press("Enter")
  await expect(answer(page, "CSV")).toBeFocused()
  await page.keyboard.press("Enter")
  expect(await asked.answer).toContain("CSV")
})

test("Answer from the banner leaves the next request alone", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await goHome(page)
  const asked = await claude.begins("ask", question)
  await answering(page).click()
  await answer(page, "CSV").click()
  await asked.answer
  const message = page.getByRole("textbox", { name: "Message to Claude" })
  await message.focus()
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await expect(message).toBeFocused()
})

test("The bar of a narrow window keeps the state and Stop", async ({
  page,
  claude,
  run,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await run({ ...work, name: longName }, longName)
  await claude.begins("ask", question)
  const bar = page.getByRole("banner")
  await expect(bar.getByText("waiting for you", { exact: true })).toBeVisible()
  expect(await shown(bar, "waiting for you")).toBe(1)
  await expect(
    bar.getByRole("button", { name: "Stop", exact: true })
  ).toBeInViewport({ ratio: 1 })
  const title = (await bar.getByRole("heading").boundingBox())!
  expect(title.width).toBeGreaterThan(20)
})

test("The bar of a narrow window keeps another state off its buttons", async ({
  page,
  api,
  add,
  run,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await run(work)
  const long = await add({ ...work, name: longName })
  const queued = await start(api, long, longName)
  await page.goto(new URL(`/runs/${queued}`, page.url()).href)
  const bar = page.getByRole("banner").filter({ hasText: "No limits" })
  const state = bar.getByText("waiting for its turn", { exact: true })
  await expect(state).toBeVisible()
  const said = (await state.boundingBox())!
  const toggle = (await bar.getByRole("switch").boundingBox())!
  expect(said.x + said.width).toBeLessThanOrEqual(toggle.x)
})

test("Answer from the banner waits for a run that is slow to show", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await goHome(page)
  await claude.begins("ask", question)
  await expect(banner(page)).toBeVisible()
  await page.route("**/WatchRun", async (route) => {
    await new Promise((done) => setTimeout(done, 900))
    await route.continue()
  })
  await answering(page).click()
  await expect(answer(page, "CSV")).toBeFocused()
})

test("Answer from the banner reaches a terminal confirmation", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await goHome(page)
  await claude.hook("PermissionRequest", {
    tool_name: "Bash",
    tool_input: { command: "npm publish" },
  })
  await answering(page).click()
  await expect(request(page)).toBeFocused()
  await expect(request(page)).toContainText("npm publish")
})

test("developer-requests: Banner gone once answered", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  const other = await page.context().newPage()
  await other.goto(page.url())
  await goHome(page)
  await claude.begins("ask", question)
  await expect(banner(page)).toBeVisible()
  const node = await banner(page).elementHandle()
  const heights = await node.evaluateHandle((el) => {
    const seen: number[] = []
    const look = () => {
      seen.push(el.getBoundingClientRect().height)
      requestAnimationFrame(look)
    }
    look()
    return seen
  })
  await answer(other, "CSV").click()
  await expect(banner(page)).toBeHidden()
  // It folds back, it does not vanish.
  const seen = await heights.jsonValue()
  expect(seen.some((h) => h > 2 && h < seen[0] - 2)).toBe(true)
})

/** Two runs that wait: one that started another without waiting for it, and that other one. */
async function twoWait(
  claude: Claude,
  api: Api,
  add: (workflow: Record<string, unknown>) => Promise<string>
) {
  const go = { runWorkflow: { workflowId: await add(work), doNotWait: true } }
  const outer = flow("Outer", "start > go, go > after, after > end", { go })
  const first = await start(api, await add(outer), "Older")
  const handed = await claude.call("listen")
  const [, key] = /with key: ([\w-]+)/.exec(handed)!
  await claude.call("current_step", { key }, "agent")
  await claude.begins("ask", { question: "Older one?" })
  await claude.begins("ask", { question: "Newer one?" }, "agent")
  return first
}

test("developer-requests: Several runs wait", async ({
  page,
  claude,
  api,
  add,
}) => {
  await twoWait(claude, api, add)
  await expect(banner(page)).toHaveCount(1)
  await expect(banner(page)).toContainText("Newer one?")
  await expect(banner(page)).toContainText("+1")
  await expect(banner(page)).not.toContainText("Older one?")
})

test("developer-requests: Another run waits", async ({
  page,
  claude,
  api,
  add,
}) => {
  const first = await twoWait(claude, api, add)
  await page.goto(new URL(`/runs/${first}`, page.url()).href)
  await expect(banner(page)).toContainText("Newer one?")
  await expect(banner(page)).not.toContainText("+1")
})

test("developer-requests: Banner for a run inside a run", async ({
  page,
  claude,
  api,
  add,
}) => {
  const go = { runWorkflow: { workflowId: await add(work) } }
  const outer = flow("Outer", "start > go, go > after, after > end", { go })
  await start(api, await add(outer), "Export")
  await claude.call("listen")
  await claude.begins("ask", question)
  await expect(banner(page)).toContainText("Work")
  await expect(banner(page)).toContainText("Which format")
  await expect(banner(page)).not.toContainText("+1")
})

test("developer-requests: Banner without the server", async ({
  page,
  claude,
  run,
}) => {
  await run(work)
  await goHome(page)
  await claude.begins("ask", question)
  await expect(banner(page)).toBeVisible()
  await claude.close()
  await expect(banner(page)).toBeHidden()
  await expect(page.getByText("This session has ended")).toBeVisible()
})

test("Banner and icon come back with the link", async ({
  page,
  claude,
  run,
}) => {
  const cut = await cuttable(page)
  await page.reload()
  await run(work)
  await goHome(page)
  await claude.begins("ask", question)
  await expect(banner(page)).toBeVisible()
  const mend = await cut()
  await expect(banner(page)).toBeHidden()
  await expect.poll(() => icon(page)).toBe("app")
  await mend()
  await expect(banner(page)).toBeVisible()
  await expect.poll(() => icon(page)).toBe("you")
})
