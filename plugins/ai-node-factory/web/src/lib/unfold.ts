/** What is unfolded in the thread, by visit, step or action. A visit follows its step until it is folded by itself. */
export type Unfolded = Record<string, boolean>

export const settingsOf = (id: string) => `${id} settings`

export const isUnfolded = (all: Unfolded, visit: string, step: string) =>
  all[visit] ?? all[step] ?? false

/** Whether a step is unfolded somewhere in the thread. */
export const isStepUnfolded = (all: Unfolded, visits: string[], step: string) =>
  (visits.length ? visits : [step]).some((v) => isUnfolded(all, v, step))

/** Unfolds a step on its settings, or folds it, with all its visits. */
export function unfoldStep(
  all: Unfolded,
  step: string,
  visits: string[],
  on: boolean
): Unfolded {
  const own = new Set(visits.flatMap((v) => [v, settingsOf(v)]))
  return {
    ...Object.fromEntries(Object.entries(all).filter(([id]) => !own.has(id))),
    [step]: on,
    [settingsOf(step)]: on,
  }
}
