import { useEffect, useEffectEvent } from "react"

const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("input,textarea,[role=dialog]") !== null

/** The shortcuts of the canvas, held with ⌘ or Ctrl. */
export function useShortcuts(
  isOff: boolean,
  shortcuts: Record<string, (e: KeyboardEvent) => unknown>
) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isOff || isTyping(e.target) || !(e.metaKey || e.ctrlKey)) return
    const act = shortcuts[e.key.toLowerCase()]
    if (!act) return
    e.preventDefault()
    void act(e)
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])
}
