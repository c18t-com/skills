export const GRID = 8
/** From the pointer to the corner of the step that it holds. */
export const HELD = { x: 100, y: 24 }
export const isSmall = () => matchMedia("(width < 64rem)").matches
export const isStill = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches

export type Place = { x: number; y: number }
export type Output = { step: string; output: string }
export type From = { case: "on" | "after"; value: Output }
export type Picking = Place & { at: Place; from: From }

export const onGrid = ({ x, y }: Place) => ({
  x: Math.round(x / GRID) * GRID,
  y: Math.round(y / GRID) * GRID,
})

export const under = (x: number, y: number, selector: string) =>
  document
    .elementsFromPoint(x, y)
    .map((el) => el.closest<HTMLElement>(selector))
    .find(Boolean)?.dataset.id
