import type { ReactNode } from "react"
import { Listening } from "@/gen/factory/v1/session_service_pb"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const links = {
  opening: "Connecting",
  open: "Connected",
  cut: "Reconnecting",
  ended: "Session ended",
}

/** Whether the server is there, in a word and a colour. */
export function ServerLink({ prefix }: { prefix?: string }) {
  const link = useSession((s) => s.link)
  const word = links[link]
  return (
    <>
      <span
        className={cn(
          "size-2 shrink-0 rounded-full bg-you transition-colors duration-300",
          link === "open" && "bg-done",
          link === "ended" && "bg-muted-foreground"
        )}
      />
      {prefix && link === "open" ? `${prefix} ${word.toLowerCase()}` : word}
    </>
  )
}

export const hears: Record<Listening, string> = {
  [Listening.UNSPECIFIED]: "–",
  [Listening.WAITING]: "Ready",
  [Listening.WORKING]: "Working",
  [Listening.NOT]: "Not listening",
}

/** Facts, one per line, with their name. */
export const Facts = ({ all }: { all: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 pt-3 text-[13px] leading-4.5 tabular-nums">
    {all.map(([name, value]) => (
      <div key={name} className="contents">
        <dt className="text-muted-foreground">{name}</dt>
        <dd className="text-right">{value}</dd>
      </div>
    ))}
  </dl>
)

type Fact =
  "Claude" | "Running for" | "Sessions open" | "Memory" | "Address" | "Version"

/** What is known of the server, by name. What may have changed since is not shown once the link is lost. */
export function ServerFacts({ names }: { names: Fact[] }) {
  const now = useSession((s) => s.now)
  const open = useSession((s) => s.link === "open")
  if (!now?.status) return null
  const { listening, sessions, status } = now
  const current = (value: ReactNode) => (open ? value : "–")
  const all = {
    Claude: current(hears[listening]),
    "Running for": current(status.runningFor),
    "Sessions open": current(sessions.length),
    Memory: current(`${status.megabytes} MB`),
    Address: status.address,
    Version: status.version,
  }
  return <Facts all={names.map((name) => [name, all[name]])} />
}

/** How the server is doing, beside the request. */
export function ServerBlock() {
  const known = useSession((s) => !!s.now?.status)
  if (!known) return null
  return (
    <section
      aria-label="Server"
      className="animate-in py-1 duration-300 fade-in max-xl:max-w-2xl xl:border-l xl:pl-7"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <ServerLink prefix="Server" />
      </h2>
      <ServerFacts
        names={["Claude", "Running for", "Sessions open", "Memory", "Version"]}
      />
    </section>
  )
}
