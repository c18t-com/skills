import { X } from "lucide-react"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { go } from "@/lib/address"
import { nameOf } from "@/lib/files"
import { DocumentIcon } from "./document-card"

/** A file in place of the map. */
export function FileFrame({
  run,
  path,
  about,
  tools,
  children,
  footer,
  shown = path,
}: {
  run: string
  path: string
  /** Changes with what is shown, which then starts at its top. */
  shown?: string
  /** Beside its name. */
  about?: ReactNode
  tools?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0
  }, [shown])
  return (
    <article
      aria-label={path}
      className="absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col bg-background"
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
        <DocumentIcon path={path} />
        <h2 className="truncate text-[13px] font-medium" title={path}>
          {nameOf(path)}
        </h2>
        {about}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {tools}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close the file"
            onClick={() => go({ name: "run", id: run })}
          >
            <X />
          </Button>
        </div>
      </header>
      <div
        ref={box}
        className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto"
        tabIndex={0}
        role="region"
        aria-label="Content of the file"
      >
        {children}
      </div>
      {footer}
    </article>
  )
}
