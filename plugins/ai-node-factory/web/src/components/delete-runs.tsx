import { Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { RunState, type RunLine } from "@/gen/factory/v1/session_service_pb"
import { go, usePage } from "@/lib/address"
import { runs, send } from "@/lib/server"
import { plural } from "@/lib/steps"
import { cn } from "@/lib/utils"
import { Actions } from "./frame"
import { UNDO } from "./workflows"

export const isOver = ({ state }: RunLine) =>
  state === RunState.FINISHED || state === RunState.STOPPED

async function deleteRuns(ids: string[], done: string) {
  if (!(await send(runs.deleteRun({ ids })))) return
  const { page } = usePage.getState()
  if (page.name === "run" && ids.includes(page.id)) go({ name: "home" })
  toast(done, {
    duration: UNDO,
    action: {
      label: "Undo",
      onClick: () => void send(runs.restoreRun({ ids })),
    },
  })
}

export const deleteRun = (id: string, title: string) =>
  deleteRuns([id], `"${title}" is deleted`)

/** Deletes a run that is over from its line, which it shows on when pointed at. */
export const Bin = ({
  line: { id, title },
  className,
}: {
  line: RunLine
  className: string
}) => (
  <Actions>
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Delete ${title}`}
      title="Delete this run"
      className={cn(
        "absolute top-1/2 -translate-y-1/2 opacity-0 group-hover/row:opacity-100 hover:text-destructive focus-visible:opacity-100",
        className
      )}
      onClick={() => void deleteRun(id, title)}
    >
      <Trash2 />
    </Button>
  </Actions>
)

/** Deletes the runs that were there when it was clicked: one that ends meanwhile is kept. */
export function DeleteAll({ ids, shown }: { ids: string[]; shown: boolean }) {
  const [asked, setAsked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  return (
    <>
      <Actions>
        <Button
          variant="ghost"
          size="xs"
          className={cn(
            "font-normal text-muted-foreground transition-[opacity,visibility] duration-200 hover:text-destructive",
            !shown && "invisible opacity-0"
          )}
          onClick={() => {
            setAsked(ids)
            setOpen(true)
          }}
        >
          Delete all
        </Button>
      </Actions>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {plural(asked.length, "finished run")}?
            </DialogTitle>
            <DialogDescription>
              Files of your project stay as they are.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Keep them
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setOpen(false)
                void deleteRuns(
                  asked,
                  asked.length === 1
                    ? "1 run is deleted"
                    : `${asked.length} runs are deleted`
                )
              }}
            >
              Delete all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
