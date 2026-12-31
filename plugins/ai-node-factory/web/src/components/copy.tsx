import { Check, Copy } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type Props = {
  /** What it copies, such as "message". */
  what: string
  text: string
  className?: string
}

/** Copies a text as Claude wrote it, and says so for a while. */
export function CopyButton({ what, text, className }: Props) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const label = copied ? "Copied" : `Copy this ${what}`
  const Icon = copied ? Check : Copy
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      className={cn("text-muted-foreground", className)}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast.error("It could not be copied: the browser refuses it.")
        )
      }}
    >
      <Icon
        key={label}
        className={cn("live-count size-3.5", copied && "text-done")}
      />
    </Button>
  )
}

/** A text of Claude, with its button in the corner while it is pointed at. */
export const Copyable = ({
  className,
  children,
  ...props
}: Props & { children: ReactNode }) => (
  <div className={cn("group/copy relative", className)}>
    {children}
    <CopyButton
      {...props}
      className="absolute top-0 right-0 bg-background/80 opacity-0 group-hover/copy:opacity-100 focus-visible:opacity-100"
    />
  </div>
)
