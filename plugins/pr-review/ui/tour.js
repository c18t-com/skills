// The tour: what the page computes from the plan, and the closed lists the server checks the plan against.
// Nothing here is written by the session, so a count can never drift from the checks it is counted on.

// Who acts in a scene, and what they try: each name is a drawing of the page
export const WHO = ['person', 'robot', 'app', 'console']
export const TRY_ICONS = ['invite', 'db', 'terminal', 'trash', 'restore', 'key', 'page', 'edit', 'layers', 'box', 'tab', 'clock', 'toggle', 'bolt', 'save', 'list']
// What happens: it goes through, it asks first, it is refused; or nothing to judge (`none`: it did not exist, `info`: a plain fact)
export const OUTCOMES = ['ok', 'ask', 'no', 'none', 'info']

// What the tour opens on: the first sentence of the summary
export const lead = (summary) => String(summary ?? '').match(/^[^]*?[.!?…](?=\s|$)/)?.[0] ?? String(summary ?? '')

// How far a replay went. Without one the action was only read in the code.
export const replayOf = (check) => check.replay?.status ?? 'read'
// How far an action is proven: a reading that could not prove it, or found the opposite, shows without waiting for a replay
export const proofOf = (check) => (replayOf(check) === 'read' && ['unproven', 'contradicted'].includes(check.verdict) ? check.verdict : replayOf(check))
const ran = (check) => ['replayed', 'after-only'].includes(proofOf(check))

// One scene shows several actions: how many were replayed, how many a test of the repository guards, and which are not
export const sceneProof = (checks) => ({
  total: checks.length,
  replayed: checks.filter(ran).length,
  guarded: checks.filter((check) => ran(check) && check.replay.guarded).length,
  missing: checks.filter((check) => !ran(check) && proofOf(check) !== 'contradicted').map((check) => check.claim),
  contradicted: checks.filter((check) => proofOf(check) === 'contradicted').map((check) => check.claim),
  unguarded: checks.filter((check) => ran(check) && !check.replay.guarded).map((check) => check.claim),
})

// The screens of the tour, in order. A screen with nothing to show does not exist.
export function tourScreens({ groups, tour = {} }) {
  const staged = groups.filter((group) => group.scenes?.length)
  // without subjects, each group that has scenes is one
  const subjects = tour.subjects?.length ? tour.subjects : staged.map((group) => ({ title: group.title, question: group.title, groups: [group.id] }))
  const scenes = staged.flatMap((group) => group.scenes)
  return [
    { kind: 'subjects', subjects },
    ...subjects.map((subject) => ({ kind: 'subject', subject, groups: groups.filter((group) => subject.groups.includes(group.id)) })),
    scenes.some((scene) => scene.breaks) && { kind: 'breaks' },
    tour.moves?.length && { kind: 'moves' },
    tour.deps?.length && { kind: 'deps' },
    { kind: 'read' },
    { kind: 'found' },
  ].filter(Boolean)
}
