import { ChevronRight } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"

/** How long it takes, in milliseconds. */
export const UNFOLDING = 200

/** Opens and closes on its content, which leaves the page once it is closed. */
export function Unfold({
  id,
  open,
  children,
}: {
  id?: string
  open: boolean
  children: ReactNode
}) {
  const [kept, setKept] = useState(open)
  if (open && !kept) setKept(true)
  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setKept(false), UNFOLDING)
    return () => clearTimeout(timer)
  }, [open])
  if (!kept) return null
  return (
    <div
      id={id}
      style={{ transitionDuration: `${UNFOLDING}ms` }}
      className={cn(
        "grid transition-[grid-template-rows,opacity,visibility] ease-out starting:grid-rows-[0fr] starting:opacity-0",
        open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0"
      )}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
    </div>
  )
}

export const Chevron = ({ open }: { open: boolean }) => (
  <ChevronRight
    aria-hidden
    className={cn(
      "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
      open && "rotate-90"
    )}
  />
)
