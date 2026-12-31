import { Hand } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Page } from "@/lib/address"
import { useSession } from "@/lib/session"
import { openRequest } from "./ask-card"
import { Banner } from "./frame"

/** A run waits, and it is not the one on screen. */
export function WaitingBanner({ page }: { page: Page }) {
  const link = useSession((s) => s.link)
  const runs = useSession((s) => s.now?.runs)
  const here = page.name === "run" ? page.id : undefined
  const waiting =
    link === "open" ? runs?.filter((r) => r.waits && r.id !== here) : undefined
  const others = (waiting?.length ?? 0) - 1
  const run = waiting?.at(0)
  return (
    <Banner className="items-stretch gap-3 border-t-4 border-t-you border-b-border py-0 pr-2.5 pl-0">
      {run && (
        <>
          <div className="flex items-center gap-[7px] self-start rounded-br-[12px] bg-you pt-1 pr-3.5 pb-2 pl-3 font-semibold whitespace-nowrap text-on-you">
            <Hand className="size-4" />
            Claude needs you
          </div>
          <p className="flex min-w-0 flex-1 gap-1 self-center py-2">
            <b className="max-w-full shrink-0 truncate md:max-w-1/2">
              {run.title}
            </b>
            <span className="truncate">· {run.status}</span>
          </p>
          {others > 0 && <span className="self-center text-xs">+{others}</span>}
          <Button
            variant="outline"
            size="sm"
            className="self-center rounded-[7px] border-[1.5px] border-you px-3 text-[13px] font-semibold text-you hover:bg-you/10 hover:text-you dark:border-you dark:bg-transparent dark:hover:bg-you/10"
            onClick={() => openRequest(run.id)}
          >
            Answer
          </Button>
        </>
      )}
    </Banner>
  )
}
