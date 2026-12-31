import { ChartColumn, Hand, SquareTerminal } from "lucide-react"
import { useDeferredValue, useState, type ReactNode } from "react"
import { Listening } from "@/gen/factory/v1/session_service_pb"
import { useSession } from "@/lib/session"
import { count, plural } from "@/lib/steps"
import { cn } from "@/lib/utils"
import { ChangedLines, Days } from "./figures"
import { Facts, hears, ServerFacts, ServerLink } from "./server-facts"

const part = "flex items-center gap-1.5 px-2.5 whitespace-nowrap"
// Not with Moving: while it starts, the whole page misses the keys and the clicks.
const coming = cn(part, "animate-in duration-300 fade-in")

/** A part of the bar that opens a panel above it. The browser closes it on Escape, or when another one opens. */
function Panel({
  id,
  name,
  side,
  opener,
  children,
}: {
  id: string
  name: string
  side: "left" | "right"
  opener: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <button
        popoverTarget={id}
        className={cn(
          part,
          "transition-colors outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset has-[+:popover-open]:bg-sidebar-accent has-[+:popover-open]:text-foreground"
        )}
      >
        {opener}
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={name}
        className={cn(
          "fixed inset-auto bottom-9.5 m-0 w-85 max-w-[calc(100vw-1rem)] translate-y-2.5 rounded-xl border bg-popover p-4 text-popover-foreground opacity-0 shadow-xl transition-[opacity,translate,display,overlay] transition-discrete duration-240 ease-[cubic-bezier(0.16,1,0.3,1)] open:translate-y-0 open:opacity-100 starting:open:translate-y-2.5 starting:open:opacity-0",
          side === "left" ? "left-2" : "right-2"
        )}
      >
        <h2 className="text-sm font-semibold">{name}</h2>
        {children}
      </div>
    </>
  )
}

/** Under every screen: the server, what the session is on, and what the runs did lately. */
export function StatusBar() {
  const now = useDeferredValue(useSession((s) => s.now))
  const open = useDeferredValue(useSession((s) => s.link === "open"))
  const status = now?.status
  const figures = status?.figures
  const waiting = (open && now?.waiting) || 0
  // Still written while it fades out.
  const [lastWaiting, setLastWaiting] = useState(waiting)
  if (waiting && waiting !== lastWaiting) setLastWaiting(waiting)
  const works = now?.listening === Listening.WORKING
  return (
    <footer
      aria-label="Status"
      className="flex h-7.5 shrink-0 [scrollbar-width:none] items-stretch overflow-x-auto border-t bg-sidebar text-xs text-muted-foreground tabular-nums"
    >
      <Panel
        id="server-panel"
        name="Server"
        side="left"
        opener={<ServerLink />}
      >
        <ServerFacts names={["Running for", "Memory", "Address", "Version"]} />
      </Panel>
      {open && now && (
        <span className={coming}>
          <span
            className={cn(
              "size-2 rounded-full bg-muted-foreground transition-colors duration-300",
              works && "animate-pulse bg-work"
            )}
          />
          {now.listening === Listening.NOT
            ? hears[now.listening]
            : `Claude is ${hears[now.listening].toLowerCase()}`}
        </span>
      )}
      {open && now && (
        <span className={coming}>
          <SquareTerminal className="size-3.5" />
          {plural(now.sessions.length, "session")}
        </span>
      )}
      <span
        className={cn(
          part,
          "text-you transition-[opacity,display] transition-discrete duration-300 starting:opacity-0",
          !waiting && "hidden opacity-0"
        )}
      >
        <Hand className="size-3.5" />
        <span key={lastWaiting} className="live-count">
          {lastWaiting} waiting for you
        </span>
      </span>
      <span className="flex-1" />
      {status && figures && (
        <>
          <Panel
            id="week-panel"
            name="Last 7 days"
            side="right"
            opener={
              <>
                <ChartColumn className="size-3.5" />
                {plural(figures.finished, "run")} in 7 days
              </>
            }
          >
            <Days days={figures.days} className="mt-3.5 h-23" />
            <Facts
              all={[
                ["Usual duration", figures.usualDuration || "–"],
                ["Lines changed", <ChangedLines figures={figures} />],
                ["Commands run", count(figures.commands)],
              ]}
            />
          </Panel>
          {open && <span className={coming}>Up {status.runningFor}</span>}
          <span className={part}>v{status.version}</span>
        </>
      )}
    </footer>
  )
}
