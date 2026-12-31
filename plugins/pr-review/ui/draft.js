// The review draft: what the server checks and the page shows the same way.

// One label per posted comment, in bold at its start. None says how serious it is: `blocking` does, apart.
export const LABELS = ['issue', 'question', 'suggestion', 'minor', 'thought']

// What goes out: neither dismissed nor set aside as out of scope
export const posted = (item) => item.decision !== 'drop' && item.decision !== 'out'

// The verdict the comments kept call for, and why. `own`: the reviewer wrote the PR, and GitHub only takes a comment from its author.
export function suggestVerdict(items, own) {
  const kept = items.filter(posted)
  if (own) return { verdict: 'COMMENT', why: 'own' }
  if (kept.some((item) => item.blocking)) return { verdict: 'REQUEST_CHANGES', why: 'blocking' }
  if (kept.length) return { verdict: 'COMMENT', why: 'kept' }
  // a blocking point left to a thread still open is not settled: no approval on top of it
  if (items.some((item) => item.blocking && item.decision === 'drop' && item.duplicate && item.duplicate.resolved === false)) return { verdict: 'COMMENT', why: 'thread' }
  return { verdict: 'APPROVE', why: 'none' }
}
