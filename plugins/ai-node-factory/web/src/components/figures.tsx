import type { ReactNode } from "react"
import type { Figures, Figures_Day } from "@/gen/factory/v1/session_service_pb"
import { count, plural } from "@/lib/steps"
import { cn } from "@/lib/utils"

export const ChangedLines = ({ figures: f }: { figures: Figures }) => (
  <>
    <span className="text-done">+{count(f.added)}</span> −{count(f.removed)}
  </>
)

/** Runs finished on each day, today last. */
export function Days({
  days,
  className,
}: {
  days: Figures_Day[]
  className?: string
}) {
  const most = Math.max(1, ...days.map((d) => d.finished))
  return (
    <ul className={cn("flex items-stretch gap-1.5", className)}>
      {days.map((d, i) => {
        const today = i === days.length - 1
        return (
          <li
            key={d.name}
            title={plural(d.finished, "run")}
            className={cn(
              "flex max-w-11 flex-1 flex-col items-center gap-1 text-[11px] leading-3.5 text-muted-foreground",
              today && "text-foreground"
            )}
          >
            <span className="sr-only">
              {d.name}: {plural(d.finished, "run")}
            </span>
            <span aria-hidden className="flex w-full flex-1 border-b">
              <span
                style={{ scale: `1 ${d.finished / most}` }}
                className={cn(
                  "h-full w-full origin-bottom rounded-t bg-work/55 transition-[scale] duration-300 ease-out",
                  today && "bg-work"
                )}
              />
            </span>
            <span aria-hidden>{d.name}</span>
          </li>
        )
      })}
    </ul>
  )
}

function Figure({
  name,
  value,
  children,
}: {
  name: string
  value: string
  children: ReactNode
}) {
  return (
    <div className="py-4 md:px-5 md:not-first:border-l md:first:pl-0">
      <h3 className="text-xs text-muted-foreground">{name}</h3>
      <p
        key={value}
        className="live-count pt-0.5 text-xl leading-7 font-semibold tracking-tight"
      >
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{children}</p>
    </div>
  )
}

/** What the runs did lately. */
export const Week = ({ figures: f }: { figures: Figures }) => (
  <section
    aria-label="Last 7 days"
    className="mt-9 grid grid-cols-2 border-y tabular-nums md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(220px,1.6fr)]"
  >
    <Figure name="Runs finished" value={count(f.finished)}>
      {count(f.stopped)} stopped
    </Figure>
    <Figure name="Usual duration" value={f.usualDuration || "–"}>
      from start to end
    </Figure>
    <Figure name="Lines changed" value={count(f.lines)}>
      <ChangedLines figures={f} />
    </Figure>
    <Figure name="Commands run" value={count(f.commands)}>
      {count(f.failed)} failed
    </Figure>
    <div className="flex flex-col py-4 max-md:col-span-full md:border-l md:pl-5">
      <h3 className="text-xs text-muted-foreground">Runs per day</h3>
      <Days days={f.days} className="mt-1 h-16" />
    </div>
  </section>
)
