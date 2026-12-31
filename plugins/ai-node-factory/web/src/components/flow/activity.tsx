import { Eye, FileText, Pencil, Terminal, Workflow } from "lucide-react"
import { createContext, useContext } from "react"
import {
  Action_Kind as Kind,
  Action_Outcome as Outcome,
  type Action,
} from "@/gen/factory/v1/run_pb"
import { cn } from "@/lib/utils"
import { useGone } from "./use-gone"

/** Opens what an action has to show. */
export const OpenAction = createContext<(action: Action) => void>(() => {})

/** Whether an action has something to show: a file of the project, an output or a run. */
export const canOpen = (action: Action) =>
  action.opens || action.kind === Kind.COMMAND || action.kind === Kind.WORKFLOW

/** A file with an eye when it is read, a pencil when it is edited, or a terminal for a command. */
export function ActionIcon({ kind, live }: { kind: Kind; live?: boolean }) {
  if (kind === Kind.WORKFLOW)
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-nested/15 text-nested">
        <Workflow className={cn("size-4", live && "live-run")} />
      </span>
    )
  if (kind === Kind.COMMAND)
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-check/15 text-check">
        <Terminal className={cn("size-4", live && "live-run")} />
      </span>
    )
  const reads = kind === Kind.READ
  const Badge = reads ? Eye : Pencil
  return (
    <span className="relative grid size-7 shrink-0 place-items-center">
      <FileText className="size-5.5 text-muted-foreground" strokeWidth={1.5} />
      <span
        className={cn(
          "absolute -right-0.5 -bottom-0.5 grid size-4.5 place-items-center rounded-full border-2 border-popover text-background",
          reads ? "bg-work" : "bg-you"
        )}
      >
        <Badge
          className={cn(
            "size-2.5",
            live && (reads ? "live-read" : "live-edit")
          )}
          strokeWidth={2.75}
        />
      </span>
    </span>
  )
}

export const verbs: Partial<Record<Kind, string>> = {
  [Kind.READ]: "Reading",
  [Kind.EDIT]: "Editing",
  [Kind.COMMAND]: "Running",
  [Kind.WORKFLOW]: "Waiting for",
  [Kind.AGENT]: "Sub-agent",
}

export const doingText = (action: Action | undefined) =>
  action?.outcome === Outcome.UNSPECIFIED
    ? `${verbs[action.kind]} ${action.target}`
    : "Thinking"

const SHOWN = 4
/** As long as the old action takes to slide out. */
const SLIDING = 220

export const Thinking = () => (
  <span className="flex gap-1 px-1" aria-hidden>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className="live-dot size-2 rounded-full bg-work"
        style={{ animationDelay: `${i * 160}ms` }}
      />
    ))}
  </span>
)

const idOf = (action: Action | null) => action?.id ?? ""

/** What is in the bubble: the action under way, or nothing while Claude thinks. */
function Current({ action }: { action: Action | null }) {
  if (!action)
    return (
      <>
        <Thinking />
        <span className="live-think font-medium">Thinking</span>
      </>
    )
  return (
    <>
      <ActionIcon kind={action.kind} live />
      <span className="truncate font-mono" title={action.target}>
        <span className="sr-only">{verbs[action.kind]} </span>
        {action.target}
      </span>
    </>
  )
}

const inBubble = "absolute inset-0 flex items-center gap-2.5 pr-4 pl-2.5"

/** Pops beside a step with what Claude does now, above the last things it did. */
export function Live({ actions }: { actions: Action[] }) {
  const open = useContext(OpenAction)
  const last = actions.at(-1)
  const now = last?.outcome === Outcome.UNSPECIFIED ? last : null
  const before = now ? actions.slice(0, -1) : actions
  const gone = useGone([now], idOf, SLIDING)
  const newest = before.at(-1)?.id
  return (
    <div
      aria-label="What Claude is doing"
      role="group"
      className="pointer-events-none absolute top-1.5 left-[calc(100%-18px)] z-10 w-max space-y-1.5"
    >
      <button
        disabled={!now || !canOpen(now)}
        onClick={(e) => {
          e.stopPropagation()
          if (now) open(now)
        }}
        className="live-pop nodrag nopan relative block h-12 w-67.5 overflow-hidden rounded-2xl border bg-popover text-left text-[13px] shadow-xl outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:pointer-events-auto enabled:hover:bg-accent"
      >
        {gone.map(({ item }) => (
          <span
            key={idOf(item)}
            aria-hidden
            className={cn(inBubble, "bubble-leaves")}
          >
            <Current action={item} />
          </span>
        ))}
        <span key={idOf(now)} className={cn(inBubble, "bubble-comes")}>
          <Current action={now} />
        </span>
      </button>
      {/* Drawn again for each finished action, so that they all move to make room for it. */}
      <div
        key={newest}
        role="group"
        aria-label="Last actions"
        className="flex gap-1 pl-5"
      >
        {before
          .slice(-SHOWN)
          .reverse()
          .map((a, i) => (
            <span
              key={a.id}
              title={a.target}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className={cn(
                // It takes the pointer, to show its title.
                "pointer-events-auto rounded-lg border bg-popover p-0.5 shadow-md",
                i === 0 ? "row-enters" : "row-shifts"
              )}
            >
              <ActionIcon kind={a.kind} />
            </span>
          ))}
        {before.length > SHOWN && (
          <span className="grid h-8.5 place-items-center rounded-lg border bg-popover px-2 text-xs text-muted-foreground tabular-nums shadow-md">
            +{before.length - SHOWN}
          </span>
        )}
      </div>
    </div>
  )
}

export function ChangedLines({ actions }: { actions: Action[] }) {
  const added = actions.reduce((sum, a) => sum + a.added, 0)
  const removed = actions.reduce((sum, a) => sum + a.removed, 0)
  if (!added && !removed) return null
  return (
    <span className="font-mono text-xs tabular-nums">
      <span className="text-done">+{added}</span>{" "}
      <span className="text-destructive">-{removed}</span>
    </span>
  )
}

/** What a step did so far, as small counters. */
export function Counts({ actions }: { actions: Action[] }) {
  if (actions.length === 0) return null
  const of = (kind: Kind) => actions.filter((a) => a.kind === kind)
  const files = (kind: Kind) => new Set(of(kind).map((a) => a.target)).size
  const counts = [
    { icon: Eye, n: files(Kind.READ), word: "read", color: "text-work" },
    { icon: Pencil, n: files(Kind.EDIT), word: "edited", color: "text-you" },
    {
      icon: Terminal,
      n: of(Kind.COMMAND).length,
      word: "run",
      color: "text-check",
    },
    {
      icon: Workflow,
      n: of(Kind.WORKFLOW).length,
      word: "started",
      color: "text-nested",
    },
  ]
  return (
    <span className="flex shrink-0 items-center gap-2.5 text-xs">
      {counts.map(
        ({ icon: Icon, n, word, color }) =>
          n > 0 && (
            <span
              key={word + n}
              className="live-count flex items-center gap-1 tabular-nums"
              title={`${n} ${word}`}
            >
              <Icon className={cn("size-3.5", color)} aria-hidden />
              {n}
              <span className="sr-only">{word}</span>
            </span>
          )
      )}
      <ChangedLines actions={actions} />
    </span>
  )
}
