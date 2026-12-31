import type { Locator, Page } from "@playwright/test"
import { card, expect, line, still, test, type Claude } from "./claude.ts"
import { head, log, unfold, work } from "./thread.ts"

const free = line(
  "Work",
  { name: "Review", claude: { commands: "COMMAND_RULE_RUN" } },
  { name: "Ship", claude: {} }
)
const nodes = (page: Page) => page.getByRole("group", { name: "Sub-agents" })
const node = (page: Page, name: string) => nodes(page).getByTitle(`${name}:`)
const doing = (page: Page) =>
  page.getByRole("group", { name: "What Claude is doing" })
const lastActions = (page: Page) =>
  page.getByRole("group", { name: "Last actions" })

declare global {
  interface Window {
    leaving?: Promise<unknown>
    arrived?: Promise<number>
    animated?: string[]
  }
}

/**
 * Notes the opacity that a thing ends on once it is told to leave: frames may be skipped on a busy machine. It watches
 * before it returns, so that nothing can leave unseen.
 */
const watchLeaving = (thing: Locator) =>
  thing.evaluate((t) => {
    window.leaving = new Promise((done) => {
      new MutationObserver((_, watch) => {
        watch.disconnect()
        const [animation] = t.getAnimations()
        const frames = (animation?.effect as KeyframeEffect).getKeyframes()
        done(frames.at(-1)?.opacity)
      }).observe(t, { attributeFilter: ["class"] })
    })
  })
const leftOn = (page: Page) => page.evaluate(() => window.leaving)

test("run-view: Sub-agents shown", async ({ page, claude, run }) => {
  await run(free)
  await still(page)
  // Where the steps are, then each point of their links.
  const places = async () => {
    const boxes = await Promise.all(
      ["Review", "Ship"].map((n) => card(page, n).boundingBox())
    )
    const links = await page
      .locator(".react-flow__edge path")
      .evaluateAll((all) => all.map((p) => p.getAttribute("d")!))
    return [
      ...boxes.flatMap((b) => [b!.x, b!.y, b!.height]),
      ...(links.join(" ").match(/[\d.]+/g) ?? []).map(Number),
    ]
  }
  const before = await places()
  const bugs = await claude.launch("Find bugs")
  const tests = await claude.launch("Check tests")
  const review = card(page, "Review")
  await expect(review.getByTitle("Find bugs:")).toBeVisible()
  await expect(review.getByTitle("Check tests:")).toBeVisible()
  await still(page)
  // The map may settle by a pixel.
  const after = await places()
  expect(after).toHaveLength(before.length)
  after.forEach((at, i) => expect(Math.abs(at - before[i])).toBeLessThan(2))
  await claude.start("Edit", { file_path: claude.path("src/cart.ts") }, bugs.id)
  await claude.start("Bash", { command: "npm test" }, tests.id)
  await expect(review.getByTitle("Find bugs:")).toBeVisible()
  await expect(node(page, "Find bugs")).toHaveText("Find bugscart.ts")
  await expect(node(page, "Check tests")).toHaveText("Check testsnpm test")
  await expect(node(page, "Find bugs")).toHaveAttribute(
    "title",
    "Find bugs: src/cart.ts"
  )
  await unfold(page, "Review")
  const lines = log(page).getByRole("list", { name: /^Actions of/ })
  const line = lines.getByRole("listitem").filter({ hasText: "Find bugs" })
  await expect(line).toContainText("In progress")
  await expect(line.getByRole("button")).toHaveCount(0)
  await bugs.stop()
  await expect(line).toContainText("Done")
  await expect(line).not.toContainText("Outside the project")
})

test("run-view: More than three sub-agents", async ({ page, claude, run }) => {
  await run(work)
  for (const name of ["One", "Two", "Three", "Four", "Five", "Six"])
    await claude.launch(name)
  for (const name of ["One", "Two", "Three"])
    await expect(node(page, name)).toHaveText(`${name}Thinking`)
  await expect(nodes(page)).toContainText("+3 agents")
  await expect(node(page, "Four")).toHaveCount(0)
})

test("run-view: Sub-agents of a folded group", async ({
  page,
  claude,
  run,
}) => {
  await run({
    ...work,
    groups: [
      {
        id: "g",
        name: "Making",
        steps: ["plan", "build"],
        folded: true,
        box: { x: 0, y: 220, width: 280, height: 440 },
      },
    ],
  })
  await claude.launch("Find bugs")
  await expect(card(page, "Making").locator(nodes(page))).toContainText(
    "Find bugs"
  )
})

test("run-view: Sub-agents after a reload", async ({ page, claude, run }) => {
  await run(free)
  const bugs = await claude.launch("Find bugs")
  await claude.launch("Check tests")
  await claude.start("Bash", { command: "npm test" }, bugs.id)
  const shown = ["Find bugsnpm test", "Check testsThinking"]
  await expect(nodes(page).locator("[title]")).toHaveText(shown)
  await page.reload()
  await expect(nodes(page).locator("[title]")).toHaveText(shown)
})

test("run-view: Next action in the same bubble", async ({
  page,
  claude,
  run,
}) => {
  await run(free)
  await still(page)
  await claude.start("Bash", { command: "npm run first" })
  const bubble = doing(page).getByRole("button")
  await expect(bubble).toContainText("npm run first")
  await bubble.evaluate((b) =>
    Promise.all(
      b.getAnimations({ subtree: false }).map((a) => a.finished)
    ).then(() => Object.assign(b, { same: true }))
  )
  // Its place beside the step: the map itself may move meanwhile.
  const place = async () => {
    const [at, step] = await Promise.all(
      [bubble, card(page, "Review")].map((l) => l.boundingBox())
    )
    return [at!.x - step!.x, at!.y - step!.y, at!.width]
  }
  await still(page)
  const before = await place()
  await claude.start("Bash", { command: "npm run second" })
  await expect(bubble).toContainText("npm run second")
  await still(page)
  const after = await place()
  after.forEach((at, i) => expect(at).toBeCloseTo(before[i], 0))
  expect(await bubble.evaluate((b) => "same" in b)).toBe(true)
  await expect(
    page
      .getByRole("group", { name: "Last actions" })
      .getByTitle("npm run first")
  ).toBeVisible()
})

test("run-view: Node leaving", async ({ page, claude, run }) => {
  await run(work)
  const bugs = await claude.launch("Find bugs")
  await expect(node(page, "Find bugs")).toBeVisible()
  await watchLeaving(node(page, "Find bugs"))
  await bugs.stop()
  expect(await leftOn(page)).toBe("0")
  await expect(node(page, "Find bugs")).toHaveCount(0)
})

test("the links stay on their nodes, which cover the one that leaves", async ({
  page,
  claude,
  run,
}) => {
  await run(free)
  await still(page)
  const all = []
  for (const name of ["One", "Two", "Three", "Four"])
    all.push(await claude.launch(name))
  await expect(nodes(page)).toContainText("+1 agent")
  await still(page)
  // At each frame, until all is still again: how far the links end from their nodes. And whether the node that leaves
  // is under the others.
  await nodes(page).evaluate((group) => {
    let [apart, seen, over] = [0, false, false]
    const leaving = () => group.querySelector("[title].helper-leaves")
    const holder = (node: Element) => {
      let one = node
      while (!one.querySelector("path")) one = one.parentElement!
      return one
    }
    // Frames may be skipped on a busy machine, the change of class never is.
    new MutationObserver(() => {
      const gone = leaving()
      if (!gone) return
      seen = true
      over ||= !(Number(getComputedStyle(holder(gone)).zIndex) < 0)
    }).observe(group, { subtree: true, attributeFilter: ["class"] })
    window.leaving = new Promise((done) => {
      const look = () => {
        for (const node of group.querySelectorAll("[title]")) {
          if (node === leaving() || getComputedStyle(node).opacity !== "1")
            continue
          const path = holder(node).querySelector("path")!
          const end = path
            .getPointAtLength(path.getTotalLength())
            .matrixTransform(path.getScreenCTM()!)
          const box = node.getBoundingClientRect()
          apart = Math.max(
            apart,
            Math.abs(end.y - box.y - box.height / 2) / box.height
          )
        }
        const moving = group
          .getAnimations({ subtree: true })
          .some((a) => a instanceof CSSTransition)
        if (!seen || leaving() || moving) requestAnimationFrame(look)
        else done({ apart: apart > 0.1, over })
      }
      look()
    })
  })
  await all[0].stop()
  expect(await leftOn(page)).toEqual({ apart: false, over: false })
})

test("what changes on the sub-agents moves", async ({ page, claude, run }) => {
  await run(free)
  const all = []
  for (const name of ["One", "Two", "Three", "Four", "Five"])
    all.push(await claude.launch(name))
  const more = nodes(page).getByText("+2 agents")
  await expect(more).toBeVisible()
  // The animations of what comes in from now on.
  await nodes(page).evaluate((group) => {
    window.animated = []
    group.addEventListener("animationstart", (e) =>
      window.animated!.push((e as AnimationEvent).animationName)
    )
  })
  const came = () => page.evaluate(() => window.animated)
  await claude.start("Bash", { command: "npm test" }, all[0].id)
  await expect.poll(came).toContain("live-count")
  await page.evaluate(() => (window.animated = []))
  await all[4].stop()
  await expect(nodes(page).getByText("+1 agent")).toBeVisible()
  await expect.poll(came).toContain("live-count")
  await watchLeaving(nodes(page).getByText("+1 agent").locator(".."))
  await all[3].stop()
  expect(await leftOn(page)).toBe("0")
  await expect(nodes(page)).not.toContainText("agent")
})

test('"+N agents" arrives in its place', async ({ page, claude, run }) => {
  await run(free)
  for (const name of ["One", "Two", "Three"]) await claude.launch(name)
  await expect(node(page, "Three")).toBeVisible()
  await still(page)
  // Watches before it returns, so that nothing can arrive unseen.
  await nodes(page).evaluate((group) => {
    window.arrived = new Promise((done) => {
      new MutationObserver((_, watch) => {
        const pill = [...group.querySelectorAll("*")].find(
          (e) => e.textContent === "+1 agent"
        )
        if (!pill) return
        watch.disconnect()
        const at = pill.getBoundingClientRect().x
        void Promise.all(pill.getAnimations().map((a) => a.finished)).then(() =>
          done(Math.abs(pill.getBoundingClientRect().x - at))
        )
      }).observe(group, { childList: true, subtree: true })
    })
  })
  await claude.launch("Four")
  expect(await page.evaluate(() => window.arrived)).toBeLessThan(30)
})

test("a launch is no action of the step, the latest of which comes first", async ({
  page,
  claude,
  run,
}) => {
  await run(free)
  for (const command of ["npm run first", "npm run second"])
    await (await claude.start("Bash", { command })).end()
  await claude.launch("Find bugs")
  await expect(node(page, "Find bugs")).toBeVisible()
  await expect(doing(page).getByRole("button")).toHaveText("Thinking")
  const row = lastActions(page).locator("[title]")
  await expect(row).toHaveCount(2)
  await expect(row.first()).toHaveAttribute("title", "npm run second")
  await expect(row.last()).toHaveAttribute("title", "npm run first")
  // Hovered, it tells which action it was.
  await row.first().hover()
})

test("the nodes follow the current step", async ({ page, claude, run }) => {
  await run(free)
  await claude.launch("Find bugs")
  await expect(card(page, "Review").locator(nodes(page))).toContainText(
    "Find bugs"
  )
  await claude.finish("s1")
  await expect(card(page, "Ship").locator(nodes(page))).toContainText(
    "Find bugs"
  )
  await expect(card(page, "Review").locator(nodes(page))).toHaveCount(0)
})

test("the nodes leave a folded group with the current step", async ({
  page,
  claude,
  run,
}) => {
  await run({
    ...work,
    groups: [
      {
        id: "g",
        name: "Making",
        steps: ["plan"],
        folded: true,
        box: { x: 0, y: 220, width: 280, height: 220 },
      },
    ],
  })
  await claude.launch("Find bugs")
  await expect(card(page, "Making").locator(nodes(page))).toContainText(
    "Find bugs"
  )
  await claude.finish("plan")
  await expect(card(page, "Build").locator(nodes(page))).toContainText(
    "Find bugs"
  )
  await expect(card(page, "Making").locator(nodes(page))).toHaveCount(0)
})

test("a click on a node or on a last action does nothing", async ({
  page,
  claude,
  run,
}) => {
  await run(free)
  await (await claude.start("Bash", { command: "npm run first" })).end()
  await claude.launch("Find bugs")
  await unfold(page, "Review")
  const heading = head(page, "Review")
  const before = await heading.getAttribute("aria-expanded")
  await heading.click()
  await expect(heading).not.toHaveAttribute("aria-expanded", before!)
  const folded = await heading.getAttribute("aria-expanded")
  await node(page, "Find bugs").click()
  await node(page, "Find bugs").dblclick()
  const last = lastActions(page).getByTitle("npm run first")
  await last.click()
  await last.dblclick()
  // As long as the thread would take to unfold the step.
  await page.waitForTimeout(300)
  await expect(heading).toHaveAttribute("aria-expanded", folded!)
})

/** Narrows the window until the map is that wide, with a sub-agent at work beside the followed step. */
const onMap = async (page: Page, claude: Claude, width: number) => {
  const map = page.getByLabel("Map of the run")
  const size = page.viewportSize()!
  const now = (await map.boundingBox())!.width
  await page.setViewportSize({ ...size, width: size.width + width - now })
  await claude.launch("Find bugs")
  await still(page)
  await expect
    .poll(async () => Math.round((await map.boundingBox())!.width))
    .toBe(width)
  return async () => {
    const [of, step, one] = await Promise.all(
      [map, card(page, "Review"), node(page, "Find bugs")].map((l) =>
        l.boundingBox()
      )
    )
    return {
      /** From the left of the map to the step, and from the step to where the middle would put it. */
      left: step!.x - of!.x,
      aside: of!.width / 2 - step!.width / 2 - (step!.x - of!.x),
      cut: one!.x + one!.width - (of!.x + of!.width),
    }
  }
}

for (const width of [500, 600])
  test(`the nodes are in view on a map ${width} wide`, async ({
    page,
    claude,
    run,
  }) => {
    await run(free)
    await still(page)
    const places = await onMap(page, claude, width)
    await expect.poll(async () => (await places()).cut).toBeLessThanOrEqual(0)
    expect((await places()).left).toBeGreaterThan(-1)
  })

test("a wide map moves the step aside no more than for the bubble", async ({
  page,
  claude,
  run,
}) => {
  await run(free)
  await still(page)
  const places = await onMap(page, claude, 800)
  // 90 on the workflow, seen at a zoom of 0.9.
  await expect.poll(async () => (await places()).aside).toBeCloseTo(81, 0)
})

test("run-view: Actions with reduced motion", async ({ page, claude, run }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await run(free)
  const moving = () =>
    page
      .getByLabel("Map of the run")
      .evaluate((map) => map.getAnimations({ subtree: true }).length)
  const bugs = await claude.launch("Find bugs")
  await claude.start("Bash", { command: "npm run first" })
  await claude.start("Bash", { command: "npm run second" })
  await expect(doing(page)).toContainText("npm run second")
  await expect(node(page, "Find bugs")).toBeVisible()
  expect(await moving()).toBe(0)
  await bugs.stop()
  await expect(node(page, "Find bugs")).toHaveCount(0)
  expect(await moving()).toBe(0)
})
