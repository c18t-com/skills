import { useEffect, useState } from "react"

/** What was just shown, each with the place that it had, for the time it takes to leave. */
export function useGone<T>(here: T[], key: (item: T) => string, ms: number) {
  const [before, setBefore] = useState(here)
  const [gone, setGone] = useState<{ item: T; at: number }[]>([])
  if (
    here.length !== before.length ||
    here.some((item, i) => item !== before[i])
  ) {
    const kept = new Set(here.map(key))
    const left = before.map((item, at) => ({ item, at }))
    setBefore(here)
    setGone([...gone, ...left].filter((g) => !kept.has(key(g.item))))
  }
  useEffect(() => {
    if (gone.length === 0) return
    const timer = setTimeout(() => setGone([]), ms)
    return () => clearTimeout(timer)
  }, [gone, ms])
  return gone
}
