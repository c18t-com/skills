import type { Helper } from "@/gen/factory/v1/run_service_pb"
import { Action_Kind as Kind } from "@/gen/factory/v1/run_pb"
import { plural } from "@/lib/steps"
import { cn } from "@/lib/utils"
import { ActionIcon, Thinking } from "./activity"
import { useGone } from "./use-gone"

const SHOWN = 3
/** From the right of the card to the nodes. */
const AWAY = 66
/** Below the bubble of the step and its row of last actions. */
const TOP = 104
/** Where the links leave the card: under the row of last actions, which would hide their start. */
const FROM = TOP - 8
const HEIGHT = 44
const STEP = 56
const BETWEEN = 90
/** As long as `helper-leaves` in index.css. */
const LEAVING = 200

const idOf = (helper: Helper) => helper.id

function Node({
  helper: { name, doing },
  leaving,
  wait,
}: {
  helper: Helper
  leaving: boolean
  wait: number
}) {
  const target =
    doing && doing.kind !== Kind.COMMAND
      ? doing.target.split("/").at(-1)
      : doing?.target
  return (
    <div
      title={`${name}: ${doing?.target ?? "Thinking"}`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{ height: HEIGHT, animationDelay: `${wait}ms` }}
      className={cn(
        "nodrag nopan pointer-events-auto flex w-53 cursor-default items-center gap-2.5 rounded-xl border border-work/40 bg-card px-2.5 shadow-[0_8px_24px_-12px_rgb(0_0_0/.35)]",
        leaving ? "helper-leaves pointer-events-none" : "helper-comes"
      )}
    >
      <span key={doing?.kind ?? 0} className="live-count shrink-0">
        {doing ? <ActionIcon kind={doing.kind} live /> : <Thinking />}
      </span>
      <span className="min-w-0 text-xs leading-4">
        <span className="block truncate font-semibold">{name}</span>
        <span
          key={target ?? "Thinking"}
          className="live-count block truncate font-mono text-muted-foreground"
        >
          {target ?? "Thinking"}
        </span>
      </span>
    </div>
  )
}

/** The sub-agents at work, each a small node linked to the right of a card. */
export function Helpers({
  helpers,
  height,
}: {
  helpers: Helper[]
  /** Of the card that they are linked to. */
  height: number
}) {
  const here = helpers.slice(0, SHOWN)
  const gone = useGone(here, idOf, LEAVING)
  const all = [
    ...here.map((helper, at) => ({ helper, at, leaving: false })),
    ...gone.map(({ item, at }) => ({ helper: item, at, leaving: true })),
  ]
  const more = helpers.length - here.length
  const counted = useGone(more > 0 ? [more] : [], () => "more", LEAVING)
  // How many others there are, or were while the label leaves.
  const others = more || counted.at(-1)?.item
  if (all.length === 0 && !others) return null
  const from = Math.min(FROM, height - 12)
  return (
    <div
      role="group"
      aria-label="Sub-agents"
      className="pointer-events-none absolute top-0 left-full z-10"
    >
      {all.map(({ helper, at, leaving }) => {
        const end = TOP + at * STEP + HEIGHT / 2
        // The one that leaves is drawn under those that take its place.
        return (
          <div
            key={helper.id}
            className={cn(leaving && "absolute top-0 left-0 -z-10")}
          >
            <svg
              aria-hidden
              width={AWAY}
              height={1}
              className={cn(
                "absolute top-0 left-0 overflow-visible",
                leaving ? "helper-leaves" : "helper-comes"
              )}
            >
              {/* Drawn 100 high then stretched, to move as its node does. From 1 high, the stroke came out smeared. */}
              <path
                d={`M0 0 C${AWAY / 2} 0 ${AWAY / 2} 100 ${AWAY} 100`}
                style={{
                  transform: `translateY(${from}px) scaleY(${(end - from) / 100})`,
                }}
                vectorEffect="non-scaling-stroke"
                className="edge-moving fill-none stroke-work stroke-2 opacity-70 transition-transform duration-300"
              />
            </svg>
            <div
              className="absolute top-0 left-0 transition-transform duration-300"
              style={{
                transform: `translate(${AWAY}px, ${TOP + at * STEP}px)`,
              }}
            >
              <Node
                helper={helper}
                leaving={leaving}
                wait={leaving ? 0 : at * BETWEEN}
              />
            </div>
          </div>
        )
      })}
      {others && (
        // Placed without a transform, which its movements use.
        <div
          style={{ left: AWAY, top: TOP + SHOWN * STEP }}
          className={cn(
            "absolute w-max",
            more > 0 ? "helper-comes" : "helper-leaves"
          )}
        >
          <span
            key={others}
            className="live-count grid h-8 place-items-center rounded-lg border bg-card px-3 text-xs text-muted-foreground tabular-nums"
          >
            +{plural(others, "agent")}
          </span>
        </div>
      )}
    </div>
  )
}
