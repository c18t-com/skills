import { ArrowDown, ArrowUp, Trash2 } from "lucide-react"
import { createContext, useContext } from "react"
import { Button } from "@/components/ui/button"
import type { Step, Workflow } from "@/gen/factory/v1/workflow_pb"
import { Choice, Group } from "../fields"

export type Props<T> = {
  value: T
  /** Typing: undo goes back to when the field was entered. */
  change: (d: Partial<T>) => void
  /** Choosing, adding, removing: undone one by one. */
  pick: (d: Partial<T>) => void
}

/** The step whose settings are open, and where it can lead. */
export const Here = createContext<{
  step: Step
  workflow: Workflow
  link: (output: string, to: string) => void
} | null>(null)
export const useHere = () => {
  const here = useContext(Here)
  if (!here) throw new Error("There is no step.")
  return here
}

export function move<T>(list: T[], from: number, by: number) {
  const next = [...list]
  next.splice(from + by, 0, ...next.splice(from, 1))
  return next
}
export const toggled = <T,>(list: T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((x) => x !== item)
export const without = <T,>(list: T[], index: number) =>
  list.filter((_, i) => i !== index)

const NOWHERE = ""

/** Links an output without the mouse. */
export function LeadsTo({ output, label }: { output: string; label: string }) {
  const { step, workflow, link } = useHere()
  const to = workflow.links.find(
    (l) => l.from === step.id && l.output === output
  )?.to
  return (
    <Choice
      label={label}
      value={to ?? NOWHERE}
      options={[
        [NOWHERE, "Nowhere"],
        ...workflow.steps
          .filter((s) => s.id !== step.id && s.kind.case !== "start")
          .map((s): [string, string] => [s.id, s.name || "Untitled"]),
      ]}
      onChange={(id) => link(output, id)}
    />
  )
}

export const Next = () => (
  <Group title="Leads to">
    <LeadsTo output="out" label="Next step" />
  </Group>
)

/** Order and removal, shared by the paths and the commands. */
export function ItemActions({
  name,
  index,
  count,
  least,
  onMove,
  onRemove,
}: {
  name: string
  index: number
  count: number
  least: number
  onMove: (by: number) => void
  onRemove: () => void
}) {
  return (
    <div className="flex items-center gap-1 p-1.5">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto text-muted-foreground hover:text-destructive"
        disabled={count <= least}
        onClick={onRemove}
      >
        <Trash2 />
        Remove
      </Button>
    </div>
  )
}
