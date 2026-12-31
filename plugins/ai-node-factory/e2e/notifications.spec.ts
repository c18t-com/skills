import type { Page } from "@playwright/test"
import { expect, flow, sidebar, start, test, type Claude } from "./claude.ts"
import { answer, question, request, work } from "./requests.ts"

type Sent = { title: string; body: string; onclick?: () => void }
type Spied = typeof window & { sent: Sent[]; front: boolean; came: boolean }

/** Keeps the notifications instead of showing them, and says whether the page is in front. */
async function spy(page: Page, claude: Claude) {
  await page.addInitScript(() => {
    const spied = window as Spied
    Object.assign(spied, { sent: [], front: true, came: false })
    class Spy {
      static permission = "granted"
      static requestPermission = () => Promise.resolve("granted")
      constructor(title: string, options: { body: string }) {
        spied.sent.push(Object.assign(this, { title, body: options.body }))
      }
      close() {}
    }
    Object.assign(window, { Notification: Spy })
    window.focus = () => (spied.came = true)
    document.hasFocus = () => spied.front
  })
  await page.reload()
  expect(claude).toBeDefined()
}
const sent = (page: Page) =>
  page.evaluate(() =>
    (window as Spied).sent.map(({ title, body }) => ({ title, body }))
  )
const leave = (page: Page) =>
  page.evaluate(() => {
    ;(window as Spied).front = false
  })
const bell = (page: Page) =>
  page.getByRole("button", { name: "Notify me when a run waits" })

test("developer-requests: On at first", async ({ page, claude, run }) => {
  await spy(page, claude)
  await run(work, "Export")
  await expect(bell(page)).toHaveAttribute("aria-pressed", "true")
  await leave(page)
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await expect
    .poll(() => sent(page))
    .toEqual([{ title: "Export", body: "Which format do you want?" }])
})

test("developer-requests: Turned off", async ({ page, claude, run }) => {
  await spy(page, claude)
  await run(work)
  await bell(page).click()
  await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
  await leave(page)
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await page.waitForTimeout(300)
  expect(await sent(page)).toEqual([])
})

test("developer-requests: Still off in the next session", async ({
  page,
  claude,
  open,
}) => {
  await spy(page, claude)
  const saved = page.waitForResponse("**/SetArrangement")
  await bell(page).click()
  await saved
  await claude.close()
  const next = await open()
  await page.goto(next.address)
  await expect(sidebar(page)).toContainText("storefront")
  await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
})

test("developer-requests: Run inside a run notified once", async ({
  page,
  claude,
  api,
  add,
}) => {
  await spy(page, claude)
  const go = { runWorkflow: { workflowId: await add(work) } }
  const outer = flow("Outer", "start > go, go > after, after > end", { go })
  await start(api, await add(outer), "Export")
  await claude.call("listen")
  await leave(page)
  await claude.begins("ask", question)
  await expect.poll(() => sent(page)).toHaveLength(1)
  await page.waitForTimeout(500)
  expect(await sent(page)).toEqual([
    { title: "Work", body: "Which format do you want?" },
  ])
})

test("developer-requests: Not allowed at this address", async ({
  page,
  claude,
  run,
}) => {
  await spy(page, claude)
  await run(work)
  await expect(bell(page)).toHaveAttribute("aria-pressed", "true")
  // The browser forgets, as it does for an address that it has never seen.
  await page.addInitScript(() => {
    Object.assign(Notification, {
      permission: "default",
      requestPermission: () => {
        Object.assign(Notification, { permission: "granted" })
        return Promise.resolve("granted")
      },
    })
  })
  await page.reload()
  await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
  await bell(page).click()
  await expect(bell(page)).toHaveAttribute("aria-pressed", "true")
  await leave(page)
  await claude.begins("ask", question)
  await expect.poll(() => sent(page)).toHaveLength(1)
})

test("developer-requests: Page not in front", async ({ page, claude, run }) => {
  await spy(page, claude)
  await run(work, "Export")
  await leave(page)
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await claude.hook("SessionStart")
  await page.waitForTimeout(300)
  expect(await sent(page)).toEqual([
    { title: "Export", body: "Which format do you want?" },
  ])
})

test("developer-requests: Notification clicked", async ({
  page,
  claude,
  run,
}) => {
  await spy(page, claude)
  await run(work, "Export")
  await page.getByRole("link", { name: "Home" }).click()
  await leave(page)
  await claude.begins("ask", question)
  await expect.poll(() => sent(page)).toHaveLength(1)
  await page.evaluate(() => (window as Spied).sent[0].onclick?.())
  expect(await page.evaluate(() => (window as Spied).came)).toBe(true)
  await expect(answer(page, "CSV")).toBeFocused()
})

test("A notification of an answered request leaves the next one alone", async ({
  page,
  claude,
  run,
}) => {
  await spy(page, claude)
  await run(work, "Export")
  await leave(page)
  const asked = await claude.begins("ask", question)
  await expect.poll(() => sent(page)).toHaveLength(1)
  await answer(page, "CSV").click()
  await asked.answer
  const message = page.getByRole("textbox", { name: "Message to Claude" })
  await page.getByRole("link", { name: "Home" }).click()
  // The page of the run stays for a moment: focusing its box would be lost with it.
  await expect(message).toBeHidden()
  await page.evaluate(() => (window as Spied).sent[0].onclick?.())
  await message.focus()
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  await expect(message).toBeFocused()
})

test("developer-requests: Page in front", async ({ page, claude, run }) => {
  await spy(page, claude)
  await run(work)
  await claude.begins("ask", question)
  await expect(request(page)).toBeVisible()
  expect(await sent(page)).toEqual([])
})

test("developer-requests: Refused by the browser", async ({ page, claude }) => {
  expect(claude).toBeDefined()
  await page.evaluate(() => {
    Notification.requestPermission = () => Promise.resolve("denied")
  })
  const saved = page.waitForResponse("**/SetArrangement")
  await bell(page).click()
  await expect(
    page.getByText("Your browser refuses notifications from this page. Allow")
  ).toBeVisible()
  await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
  // Saved as off: a browser that allows them does not turn them back on.
  await saved
  await browser(page, "granted")
  await expect(sidebar(page)).toContainText("storefront")
  await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
})

type Asked = typeof window & {
  asks: number
  reply: (answer: NotificationPermission) => void
}

/** A browser that keeps the question until the developer replies, or that already has its answer. */
async function browser(page: Page, permission: NotificationPermission) {
  await page.addInitScript((known) => {
    const asked = window as Asked
    class Spy {
      static permission = known
      static requestPermission() {
        asked.asks++
        return new Promise<NotificationPermission>((done) => {
          asked.reply = (answer) => {
            Spy.permission = answer
            done(answer)
          }
        })
      }
    }
    Object.assign(window, { Notification: Spy, asks: 0 })
  }, permission)
  await page.reload()
}
const asks = (page: Page) => page.evaluate(() => (window as Asked).asks)
const reply = (page: Page, answer: NotificationPermission) =>
  page.evaluate((a) => (window as Asked).reply(a), answer)

/** Starts a run with the Start button. */
async function startHere(page: Page) {
  await page.getByRole("textbox", { name: /What do you want/ }).fill("Export")
  await page.getByRole("button", { name: "Start" }).click()
  await expect(page).toHaveURL(/\/runs\//)
}

test("developer-requests: Asked on Start", async ({ page, claude, add }) => {
  expect(claude).toBeDefined()
  await add(work)
  await browser(page, "default")
  expect(await asks(page)).toBe(0)
  await startHere(page)
  expect(await asks(page)).toBe(1)
})

test("developer-requests: Allowed on Start", async ({ page, claude, add }) => {
  expect(claude).toBeDefined()
  await add(work)
  await browser(page, "default")
  await startHere(page)
  await reply(page, "granted")
  await expect(bell(page)).toHaveAttribute("aria-pressed", "true")
})

for (const [name, answered] of [
  ["Refused on Start", "denied"],
  // Closed without an answer, the browser still says that it was never answered.
  ["Dismissed on Start", "default"],
] as const)
  test(`developer-requests: ${name}`, async ({ page, claude, add }) => {
    expect(claude).toBeDefined()
    await add(work)
    await browser(page, "default")
    await startHere(page)
    const saved = page.waitForResponse("**/SetArrangement")
    await reply(page, answered)
    await saved
    await expect(bell(page)).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByRole("log")).toBeVisible()
    await expect(page.getByText("Your browser refuses")).toBeHidden()
    // Not asked again.
    await page.goto(new URL("/", page.url()).href)
    await startHere(page)
    expect(await asks(page)).toBe(0)
  })

test("developer-requests: Already answered", async ({ page, claude, add }) => {
  expect(claude).toBeDefined()
  await add(work)
  for (const known of ["granted", "denied"] as const) {
    await page.goto(new URL("/", page.url()).href)
    await browser(page, known)
    await startHere(page)
    expect(await asks(page)).toBe(0)
  }
})

test("developer-requests: Turned off before Start", async ({
  page,
  claude,
  add,
  api,
}) => {
  expect(claude).toBeDefined()
  await add(work)
  await api("SessionService/SetArrangement", {
    arrangement: { notifications: false },
  })
  await browser(page, "default")
  await startHere(page)
  expect(await asks(page)).toBe(0)
})
