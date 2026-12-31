import { writeFileSync } from "node:fs"
import type { Page } from "@playwright/test"
import {
  canvas,
  edit,
  expect,
  large,
  line,
  sidebar,
  still,
  test,
  type Claude,
} from "./claude.ts"
import { unfold } from "./thread.ts"

test.describe.configure({ mode: "serial" })

// The limits are those of the reference machine. The machines of the CI are about four times slower.
const slower = process.env.CI ? 4 : 1
const CLICK = 100 * slower
const FRAME = 16 * slower

test("navigation: Large workflow opened", async ({ page, claude, add }) => {
  expect(claude).toBeDefined()
  const id = await add(large)
  await page.getByRole("button", { name: "Workflows" }).click()
  const entry = sidebar(page).locator(`a[href="/workflows/${id}"]`)
  await expect(entry).toBeVisible()
  const took = await entry.evaluate(
    (link: HTMLElement) =>
      new Promise<number>((done) => {
        const clicked = performance.now()
        link.click()
        const look = () =>
          requestAnimationFrame(() => {
            if (link.getAttribute("aria-current") !== "page") return look()
            // Once that frame is drawn.
            setTimeout(() => done(performance.now() - clicked))
          })
        look()
      })
  )
  expect(took).toBeLessThan(CLICK)
  await expect(page.getByLabel("Steps of the workflow")).toBeVisible()
})

/** Gives the work of each frame, in milliseconds, while the map is moved or the page left alone. */
const measure = (page: Page, change: "move" | "wait") =>
  page.evaluate(
    (change) =>
      new Promise<number[]>((done) => {
        const map = document.querySelector(".react-flow__pane")!
        const box = map.getBoundingClientRect()
        const { port1, port2 } = new MessageChannel()
        const frames: number[] = []
        let began = 0
        const frame = () => {
          began = performance.now()
          if (change === "move")
            map.dispatchEvent(
              new WheelEvent("wheel", {
                deltaY: frames.length < 30 ? 60 : -60,
                clientX: box.x + 300,
                clientY: box.y + 300,
                bubbles: true,
                cancelable: true,
              })
            )
          // Comes once the frame is drawn.
          port2.postMessage(0)
        }
        port1.onmessage = () => {
          frames.push(performance.now() - began)
          if (frames.length === 60) done(frames)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
    change
  )

/** 500 actions in the first step of the workflow of 105 steps. */
async function longRun(
  claude: Claude,
  run: (w: Record<string, unknown>) => Promise<string>
) {
  await run(large)
  for (let i = 0; i < 25; i++)
    await Promise.all(
      Array.from({ length: 20 }, (_, j) => claude.read(`src/${i}/${j}.ts`))
    )
}

test("run-view: New action on a long run", async ({ page, claude, run }) => {
  test.setTimeout(60_000)
  await longRun(claude, run)
  const doing = page.getByRole("group", { name: "What Claude is doing" })
  await expect(doing).toContainText("Thinking")
  await expect(page.getByRole("log")).toContainText("500")
  const measured = measure(page, "wait")
  await claude.edit("src/cart.ts")
  const frames = await measured
  await expect(doing).toContainText("Editing src/cart.ts")
  console.log(`New action: ${Math.max(...frames).toFixed(1)} ms at most`)
  expect(Math.max(...frames)).toBeLessThan(CLICK)
})

test("sub-agents at work on a long run", async ({ page, claude, run }) => {
  test.setTimeout(60_000)
  await longRun(claude, run)
  await expect(page.getByRole("log")).toContainText("500")
  const measured = measure(page, "wait")
  const all = []
  for (const name of ["One", "Two", "Three", "Four"])
    all.push(await claude.launch(name))
  await claude.start("Bash", { command: "npm test" }, all[0].id)
  const frames = await measured
  await expect(page.getByRole("group", { name: "Sub-agents" })).toContainText(
    "+1 agent"
  )
  console.log(`Sub-agents: ${Math.max(...frames).toFixed(1)} ms at most`)
  expect(Math.max(...frames)).toBeLessThan(CLICK)
})

test("500 actions unfolded", async ({ page, claude, run }) => {
  test.setTimeout(60_000)
  await longRun(claude, run)
  await expect(page.getByRole("log")).toContainText("500")
  const head = page.getByRole("log").locator("h3 button").nth(1)
  const took = await head.evaluate(
    (button: HTMLElement) =>
      new Promise<number>((done) => {
        const clicked = performance.now()
        button.click()
        const look = () =>
          requestAnimationFrame(() => {
            if (button.getAttribute("aria-expanded") !== "true") return look()
            // Once that frame is drawn.
            setTimeout(() => done(performance.now() - clicked))
          })
        look()
      })
  )
  console.log(`500 actions unfolded: ${took.toFixed(1)} ms`)
  expect(took).toBeLessThan(CLICK)
  const actions = page.getByRole("list", { name: /^Actions of/ })
  await expect(actions.getByRole("listitem")).toHaveCount(500)
  const measured = measure(page, "wait")
  await claude.edit("src/cart.ts")
  const frames = await measured
  await expect(actions.getByRole("listitem")).toHaveCount(501)
  console.log(
    `New action, unfolded: ${Math.max(...frames).toFixed(1)} ms at most`
  )
  expect(Math.max(...frames)).toBeLessThan(CLICK)
})

test("run-view: Long file opened", async ({ page, claude, run }) => {
  await run(line("Work", { name: "Plan", claude: {} }))
  for (const [name, size] of [
    ["small", 10],
    ["whole", 24_000],
    ["highlighted", 99_000],
    ["plain", 999_000],
  ] as const) {
    let content = ""
    for (let i = 0; content.length < size; i++)
      content += `export const ${name}${i} = compute("a", { count: ${i} })\n`
    writeFileSync(
      claude.path(`${name}.ts`),
      `${content.slice(0, size)}\n// the end`
    )
    await claude.read(`${name}.ts`)
  }
  await unfold(page, "Plan")
  const open = (name: string) =>
    page
      .getByRole("list", { name: /^Actions of/ })
      .getByRole("button", { name: `${name}.ts` })
      .click()
  const view = page.getByRole("region", { name: "Content of the file" })
  await open("small")
  await expect(view).toContainText("the end")
  for (const name of ["whole", "highlighted", "plain"]) {
    await page.evaluate(() => {
      let last = performance.now()
      const state = { longest: 0 }
      Object.assign(window, { state })
      const look = () => {
        const now = performance.now()
        state.longest = Math.max(state.longest, now - last)
        last = now
        requestAnimationFrame(look)
      }
      look()
    })
    await open(name)
    await expect(view).toContainText(`${name}3 `)
    const longest = await page.evaluate(
      () => (window as unknown as { state: { longest: number } }).state.longest
    )
    console.log(`Long file, ${name}: ${longest.toFixed(1)} ms at most`)
    // A frame may have to wait for the one before.
    expect(longest).toBeLessThan(CLICK + FRAME)
    await view.focus()
    await page.keyboard.press("End")
    await expect(view.getByText("// the end")).toBeInViewport()
  }
})

test("run-view: Map moved on a long run", async ({ page, claude, run }) => {
  test.setTimeout(60_000)
  await longRun(claude, run)
  await expect(page.getByRole("log")).toContainText("500")
  const frames = (await measure(page, "move")).toSorted((a, b) => a - b)
  console.log(
    `Map moved: ${frames[30].toFixed(1)} ms per frame, ${frames[59].toFixed(1)} at most`
  )
  expect(frames[30]).toBeLessThan(FRAME)
  // The map did move.
  await expect(
    page.getByRole("button", { name: "Follow Claude" })
  ).toBeVisible()
})

/** Every group is open, so that the 105 steps are drawn. */
const editable = {
  ...large,
  groups: (large.groups as object[]).map((g) => ({ ...g, folded: false })),
  steps: (large.steps as { start?: object }[]).map((s) =>
    s.start ? { ...s, name: "Start" } : s
  ),
}
const drawnSteps = (page: Page) =>
  canvas(page).locator(".react-flow__node-step")

test("run-view: Wave on a long run", async ({ page, claude, run }) => {
  await run(editable)
  await still(page)
  await claude.write("plans/discovery.md", "Nothing to change.")
  await claude.finish("plan0")
  await expect(page.locator(".wave-dots")).toBeAttached()
  // Two seconds: up to when the dots are all around.
  const frames = [
    ...(await measure(page, "wait")),
    ...(await measure(page, "wait")),
  ].toSorted((a, b) => a - b)
  console.log(
    `Wave: ${frames[60].toFixed(1)} ms per frame, ${frames[119].toFixed(1)} at most`
  )
  expect(frames[60]).toBeLessThan(FRAME)
})

test("workflow-editor: Step moved", async ({ page, claude, add, api }) => {
  expect(claude).toBeDefined()
  const { now } = await edit(page, { add, api }, editable)
  const before = (await now()).steps
  // Leaves the most room to the canvas.
  await page.getByRole("button", { name: "Close the conversation" }).click()
  await still(page)
  await page.getByRole("button", { name: "See everything" }).click()
  await still(page)
  await expect(drawnSteps(page)).toHaveCount(105)
  const step = drawnSteps(page).nth(50)
  const frames = await step.evaluate(
    (node) =>
      new Promise<number[]>((done) => {
        const box = node.getBoundingClientRect()
        const at = (type: string, by: number) =>
          node.dispatchEvent(
            new MouseEvent(type, {
              clientX: box.x + box.width / 2 + by,
              clientY: box.y + box.height / 2 + by,
              bubbles: true,
              cancelable: true,
              view: window,
            })
          )
        const { port1, port2 } = new MessageChannel()
        const frames: number[] = []
        let began = 0
        const frame = () => {
          began = performance.now()
          at("mousemove", frames.length * 2 + 4)
          // Comes once the frame is drawn.
          port2.postMessage(0)
        }
        port1.onmessage = () => {
          frames.push(performance.now() - began)
          if (frames.length < 60) return requestAnimationFrame(frame)
          at("mouseup", 124)
          done(frames)
        }
        at("mousedown", 0)
        requestAnimationFrame(frame)
      })
  )
  const sorted = frames.toSorted((a, b) => a - b)
  console.log(
    `Step moved: ${sorted[30].toFixed(1)} ms per frame, ${sorted[59].toFixed(1)} at most`
  )
  expect(sorted[30]).toBeLessThan(FRAME)
  await expect.poll(async () => (await now()).steps).not.toEqual(before)
})

test("workflow-editor: Group folded", async ({ page, claude, add, api }) => {
  expect(claude).toBeDefined()
  const { now } = await edit(page, { add, api }, editable)
  expect((await now()).groups.length).toBeGreaterThan(0)
  await page.getByRole("button", { name: "See everything" }).click()
  await still(page)
  const button = page.getByRole("button", { name: /^Fold / }).first()
  const took = await button.evaluate(
    (fold: HTMLElement) =>
      new Promise<number>((done) => {
        const began = performance.now()
        const viewport = document.querySelector(".react-flow__viewport")!
        const watch = new MutationObserver(() => {
          watch.disconnect()
          requestAnimationFrame(() =>
            setTimeout(() => done(performance.now() - began))
          )
        })
        watch.observe(viewport, {
          subtree: true,
          childList: true,
          attributes: true,
        })
        fold.click()
      })
  )
  console.log(`Group folded: ${took.toFixed(1)} ms`)
  expect(took).toBeLessThan(CLICK)
  await expect.poll(async () => (await now()).groups[0].folded).toBe(true)
})
