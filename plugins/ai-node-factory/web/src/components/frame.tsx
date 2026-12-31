import { PanelLeft, Unplug } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Listening } from "@/gen/factory/v1/session_service_pb"
import {
  foldSidebar,
  useFrozen,
  useSession,
  useSidebarFolded,
} from "@/lib/session"
import { cn } from "@/lib/utils"

/** Everything that starts or changes something goes in here: unavailable once the server is gone. */
export function Actions({ children }: { children: ReactNode }) {
  return (
    <fieldset disabled={useFrozen()} className="contents">
      {children}
    </fieldset>
  )
}

export function TopBar({ children }: { children: ReactNode }) {
  const folded = useSidebarFolded()
  return (
    <header className="@container flex h-14 shrink-0 items-center gap-2.5 border-b bg-background px-3">
      <Button
        variant="ghost"
        size="icon"
        aria-label={folded ? "Show sidebar" : "Hide sidebar"}
        aria-expanded={!folded}
        onClick={() => foldSidebar(!folded)}
      >
        <PanelLeft />
      </Button>
      {children}
    </header>
  )
}

/** Something to know about the whole screen, under its top bar. Without anything to say, it takes no room. */
export function Banner({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  // Kept while the banner folds back.
  const [last, setLast] = useState(children)
  if (children && children !== last) setLast(children)
  const said = children || last
  return (
    <div
      role="status"
      className={cn(
        "grid shrink-0 grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out",
        children && "grid-rows-[1fr]"
      )}
    >
      {/* Folding back, what it says is over: its buttons do nothing. */}
      <div
        inert={!children}
        className={cn(
          "overflow-hidden transition-[visibility] duration-300",
          !children && "invisible"
        )}
      >
        {said && (
          <div
            className={cn(
              "flex items-center gap-2.5 border-b border-you/40 bg-you/10 px-4 py-2.5 text-sm text-foreground",
              className
            )}
          >
            {said}
          </div>
        )}
      </div>
    </div>
  )
}

const START = "/ai-node-factory:start"

/** Says what keeps the page from working, and what to do about it. */
export function LinkState() {
  const link = useSession((s) => s.link)
  const deaf = useSession((s) => s.now?.listening === Listening.NOT)
  const start = <code className="font-mono text-foreground">{START}</code>
  const texts = {
    ended: (
      <>
        This session has ended. Everything can still be read here. To go on,
        type {start} in Claude Code.
      </>
    ),
    cut: <>The link with the session is cut. Looking for it again.</>,
    deaf: <>Claude is not listening. Type {start} in its session to resume.</>,
  }
  const wrong: keyof typeof texts | undefined =
    link === "ended" || link === "cut"
      ? link
      : link === "open" && deaf
        ? "deaf"
        : undefined
  return (
    <Banner>
      {wrong && (
        <>
          <Unplug className="size-4 shrink-0 text-you" />
          <span>{texts[wrong]}</span>
        </>
      )}
    </Banner>
  )
}

/** A screen without its subject: deleted, or still on its way. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <main className="grid flex-1 place-items-center p-6">
    <div className="flex max-w-md flex-col items-center gap-4 text-center text-sm text-muted-foreground">
      {children}
    </div>
  </main>
)
