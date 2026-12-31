import { ViewportPortal } from "@xyflow/react"
import { useEffect, useState } from "react"
import {
  StepState,
  type WatchRunResponse,
} from "@/gen/factory/v1/run_service_pb"

// Once every part of it has faded, see "The wave" in index.css.
const LENGTH = 3000

/** Names the wave under way, if any, from the number of steps reached. None when the page opens. */
export function useWave(arrival: number) {
  const [over, setOver] = useState(arrival)
  useEffect(() => {
    const timer = setTimeout(() => setOver(arrival), LENGTH)
    return () => clearTimeout(timer)
  }, [arrival])
  return arrival === over ? undefined : arrival
}

const toneOf = (state: StepState | undefined) => {
  if (state === StepState.WAITING) return "var(--you)"
  return state === StepState.DONE ? "var(--done)" : "var(--work)"
}

/** What crosses a card when the run leaves it, and when it reaches it. */
export function CardWave({
  left,
  reached,
  state,
}: {
  left?: number
  reached?: number
  state?: StepState
}) {
  if (!left && !reached) return null
  return (
    <span className="wave" aria-hidden>
      {left && <span key={`left ${left}`} className="wave-left" />}
      {reached && (
        <span
          key={`reached ${reached}`}
          className="wave-reached"
          style={{ color: toneOf(state) }}
        />
      )}
    </span>
  )
}

/** What runs through the link between them. */
export const LinkWave = ({ wave, path }: { wave?: number; path: string }) =>
  wave && <path key={wave} d={path} pathLength={1} className="wave-link" />

/** The dots of the canvas, lit around the card that the run reaches. */
export function DotsWave({
  wave,
  view: { drawing, steps },
}: {
  wave: number | undefined
  view: WatchRunResponse
}) {
  const reached = drawing?.links.find((l) => l.latest)?.to ?? ""
  const box = drawing?.cards[reached]?.box
  if (!wave || !box) return null
  const [left, top] = [box.x + box.width / 2, box.y + box.height / 2]
  return (
    <ViewportPortal>
      <div
        aria-hidden
        className="wave-dots"
        style={{
          left,
          top,
          color: toneOf(steps[reached]),
          // On the dots of the canvas, wherever the card is.
          backgroundPosition: `${-left}px ${-top}px`,
        }}
      />
    </ViewportPortal>
  )
}
