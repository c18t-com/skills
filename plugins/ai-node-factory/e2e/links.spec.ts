import type { Page } from "@playwright/test"
import {
  canvas,
  card,
  edit,
  expect,
  flow,
  select,
  settings,
  still,
  test,
} from "./claude.ts"
import { abc } from "./editor.ts"

test.use({ viewport: { width: 1440, height: 900 } })
// Every test needs a session.
test.beforeEach(({ claude }) => expect(claude).toBeDefined())

const long = flow("Shop", "start > a, a > b, b > c, c > d, d > e, e > end", {})
/** The links from A to D and from B to C cross, and the one of B is above. */
const cross = flow("Shop", "start > a, a > d, b > c", {})
const places: Record<string, { x: number; y: number }> = {
  start: { x: 140, y: 0 },
  a: { x: 0, y: 220 },
  b: { x: 280, y: 220 },
  c: { x: 0, y: 620 },
  d: { x: 280, y: 620 },
}
const crossed = {
  ...cross,
  steps: cross.steps.map((s) => ({ ...s, position: places[s.id] })),
}

/** The links whose highlight is visible and flows. */
const highlighted = (page: Page) =>
  canvas(page)
    .locator(".react-flow__edge")
    .evaluateAll((links) =>
      links
        .filter((l) => {
          const line = l.querySelector(".edge-highlight")!
          return (
            getComputedStyle(line).opacity === "1" &&
            line
              .getAnimations()
              .some(
                (a) => a instanceof CSSAnimation && a.playState === "running"
              )
          )
        })
        .map((l) => l.getAttribute("data-id"))
        .toSorted()
    )

/** The places of the screen that a link goes through. */
const along = (page: Page, link: string) =>
  page
    .locator(`.react-flow__edge[data-id="${link}"] .react-flow__edge-path`)
    .evaluate((el) => {
      const path = el as SVGPathElement
      return Array.from({ length: 101 }, (_, i) => {
        const { x, y } = path
          .getPointAtLength((path.getTotalLength() * i) / 100)
          .matrixTransform(path.getScreenCTM()!)
        return { x, y }
      })
    })

/** Where a link crosses another one, and where it is the furthest from it. */
async function crossing(page: Page, link: string, other: string) {
  const theirs = await along(page, other)
  const gap = (p: { x: number; y: number }) =>
    Math.min(...theirs.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
  // Away from the cards.
  const places = (await along(page, link))
    .slice(15, 86)
    .toSorted((p, q) => gap(p) - gap(q))
  return { at: places[0], away: places.at(-1)! }
}

/** The link or the step that is above everything else at a place. */
const above = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(
    ({ x, y }) =>
      document
        .elementsFromPoint(x, y)
        .map((el) => el.closest(".react-flow__edge, .react-flow__node"))
        .find(Boolean)
        ?.getAttribute("data-id"),
    at
  )
const aboveCrossing = async (page: Page) =>
  above(page, (await crossing(page, "a.out", "b.out")).at)

async function pointAt(page: Page, link: string, other: string) {
  const { away } = await crossing(page, link, other)
  await page.mouse.move(away.x, away.y)
}

test("workflow-editor: Links of the selected step", async ({
  page,
  add,
  api,
}) => {
  await edit(page, { add, api }, long)
  await expect(
    page.locator(`.react-flow__edge[data-id="c.out"]`)
  ).toBeAttached()
  expect(await highlighted(page)).toEqual([])
  await card(page, "B").click()
  await expect.poll(() => highlighted(page)).toEqual(["a.out", "b.out"])
  await expect(
    page.getByRole("button", { name: "Insert a step here" })
  ).toBeHidden()
})

test("workflow-editor: Links of several steps", async ({ page, add, api }) => {
  await page.setViewportSize({ width: 1440, height: 1300 })
  await edit(page, { add, api }, long)
  await expect(
    page.locator(`.react-flow__edge[data-id="d.out"]`)
  ).toBeAttached()
  await select(page, "A", "B")
  await expect
    .poll(() => highlighted(page))
    .toEqual(["a.out", "b.out", "start.out"])
})

test("workflow-editor: Selection left", async ({ page, add, api }) => {
  await edit(page, { add, api }, long)
  await card(page, "B").click()
  await expect.poll(() => highlighted(page)).toEqual(["a.out", "b.out"])
  await canvas(page).click({ position: { x: 150, y: 600 } })
  await expect(settings(page)).toBeHidden()
  await expect.poll(() => highlighted(page)).toEqual([])
})

test("workflow-editor: Step inside a folded group", async ({
  page,
  add,
  api,
}) => {
  await edit(
    page,
    { add, api },
    {
      ...long,
      groups: [
        {
          id: "g",
          name: "Inside",
          steps: ["b"],
          box: { x: -40, y: 380, width: 300, height: 200 },
        },
      ],
    }
  )
  await select(page, "B")
  await expect.poll(() => highlighted(page)).toEqual(["a.out", "b.out"])
  await page.getByRole("button", { name: /^Fold / }).click()
  await expect(card(page, "B")).toBeHidden()
  await still(page)
  expect(await highlighted(page)).toEqual(["a.out", "b.out"])
})

test("a link that was clicked stays in front", async ({ page, add, api }) => {
  await edit(page, { add, api }, crossed)
  const { away } = await crossing(page, "a.out", "b.out")
  await page.mouse.click(away.x, away.y)
  await page.mouse.move(0, 0)
  await expect(
    page.getByRole("button", { name: "Remove this link" })
  ).toBeVisible()
  expect(await aboveCrossing(page)).toBe("a.out")
})

test("workflow-editor: Pointed at under another link", async ({
  page,
  add,
  api,
}) => {
  await edit(page, { add, api }, crossed)
  expect(await aboveCrossing(page)).toBe("b.out")
  await pointAt(page, "a.out", "b.out")
  await expect.poll(() => highlighted(page)).toEqual(["a.out"])
  expect(await aboveCrossing(page)).toBe("a.out")
})

test("workflow-editor: Step selected under another link", async ({
  page,
  add,
  api,
}) => {
  // The settings would cover the crossing.
  await page.setViewportSize({ width: 1800, height: 900 })
  await edit(page, { add, api }, crossed)
  expect(await aboveCrossing(page)).toBe("b.out")
  await select(page, "A")
  await expect.poll(() => aboveCrossing(page)).toBe("a.out")
})

test("workflow-editor: Pointed at over the links of the selected step", async ({
  page,
  add,
  api,
}) => {
  await page.setViewportSize({ width: 1800, height: 900 })
  await edit(page, { add, api }, crossed)
  await select(page, "A")
  await expect(settings(page)).toBeVisible()
  await expect.poll(() => aboveCrossing(page)).toBe("a.out")
  await pointAt(page, "b.out", "a.out")
  await expect.poll(() => aboveCrossing(page)).toBe("b.out")
})

test("workflow-editor: Card kept in front", async ({ page, add, api }) => {
  await page.setViewportSize({ width: 1800, height: 900 })
  // C covers the top of B, where the link from A arrives.
  await edit(
    page,
    { add, api },
    {
      ...abc,
      steps: abc.steps.map((s) =>
        s.id === "c" ? { ...s, position: { x: 0, y: 400 } } : s
      ),
    }
  )
  await select(page, "A")
  await expect.poll(() => highlighted(page)).toContain("a.out")
  const box = (await card(page, "C").boundingBox())!
  const covered = (await along(page, "a.out")).filter(
    ({ x, y }) =>
      x > box.x + 4 &&
      x < box.x + box.width - 4 &&
      y > box.y + 4 &&
      y < box.y + box.height - 4
  )
  expect(covered.length).toBeGreaterThan(0)
  for (const at of covered) expect(await above(page, at)).toBe("c")
})

test("A link reached with the keyboard comes into view from the side", async ({
  page,
  add,
  api,
}) => {
  const wide = flow("Shop", "start > a, a > end", {})
  const at: Record<string, { x: number; y: number }> = {
    start: { x: 0, y: 0 },
    a: { x: 2000, y: 150 },
    end: { x: 2000, y: 350 },
  }
  await edit(
    page,
    { add, api },
    {
      ...wide,
      steps: wide.steps.map((s) => ({ ...s, position: at[s.id] })),
    }
  )
  const link = page.locator(`.react-flow__edge[data-id="start.out"]`)
  const beyond = async () =>
    (await link.boundingBox())!.x +
    (await link.boundingBox())!.width -
    (await canvas(page).boundingBox())!.x -
    (await canvas(page).boundingBox())!.width
  expect(await beyond()).toBeGreaterThan(0)
  // Watched from before, for the glide may be over by the time the test looks.
  const glided = await page.locator("html").evaluateHandle((html) => {
    const seen = { moving: false }
    new MutationObserver(() => (seen.moving = true)).observe(html, {
      attributeFilter: ["data-moving"],
    })
    return seen
  })
  await link.focus()
  // It glides there.
  await expect.poll(() => glided.evaluate(({ moving }) => moving)).toBe(true)
  await still(page)
  expect(await beyond()).toBeLessThanOrEqual(0)
})

test("A second link reached during the glide comes into view", async ({
  page,
  add,
  api,
}) => {
  const wide = flow("Shop", "start > a, a > c, c > end", {})
  const at: Record<string, { x: number; y: number }> = {
    start: { x: 0, y: 0 },
    a: { x: 3000, y: 0 },
    c: { x: -400, y: 150 },
    end: { x: -400, y: 350 },
  }
  await edit(
    page,
    { add, api },
    {
      ...wide,
      steps: wide.steps.map((s) => ({ ...s, position: at[s.id] })),
    }
  )
  const link = page.locator(`.react-flow__edge[data-id="c.out"]`)
  // Both before the view has moved: the second one still looks in view.
  await page.evaluate(() => {
    for (const id of ["start.out", "c.out"])
      document
        .querySelector<SVGElement>(`.react-flow__edge[data-id="${id}"]`)!
        .focus()
  })
  await still(page)
  await expect(link).toBeFocused()
  const shownAt = (await link.boundingBox())!
  const box = (await canvas(page).boundingBox())!
  expect(shownAt.x).toBeGreaterThanOrEqual(box.x)
  expect(shownAt.x + shownAt.width).toBeLessThanOrEqual(box.x + box.width)
})
