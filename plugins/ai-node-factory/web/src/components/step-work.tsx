import {
  Bot,
  Eye,
  Pencil,
  SlidersHorizontal,
  Terminal,
  Workflow,
} from "lucide-react"
import { useEffect, useId, useState } from "react"
import {
  Action_Kind as Kind,
  Action_Outcome as Outcome,
  type Action,
  type Run,
} from "@/gen/factory/v1/run_pb"
import type { ReadActionResponse } from "@/gen/factory/v1/run_service_pb"
import type { Step } from "@/gen/factory/v1/workflow_pb"
import { usePage } from "@/lib/address"
import { runs, send } from "@/lib/server"
import { settingsOf, type Unfolded } from "@/lib/unfold"
import { cn } from "@/lib/utils"
import { canOpen, ChangedLines, verbs } from "./flow/activity"
import { Copyable } from "./copy"
import { StepSettings } from "./step-settings"
import { Chevron, Unfold } from "./unfold"

const row =
  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1 text-left text-[13px] leading-5"
const click =
  "cursor-pointer transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"

const comes = "animate-in duration-200 fade-in"

const icons = {
  [Kind.UNSPECIFIED]: { icon: Eye, color: "" },
  [Kind.READ]: { icon: Eye, color: "text-work" },
  [Kind.EDIT]: { icon: Pencil, color: "text-you" },
  [Kind.COMMAND]: { icon: Terminal, color: "text-check" },
  [Kind.WORKFLOW]: { icon: Workflow, color: "text-nested" },
  [Kind.AGENT]: { icon: Bot, color: "text-work" },
}

function Status({ action }: { action: Action }) {
  if (action.outcome === Outcome.FAILED)
    return <span className="shrink-0 text-xs text-destructive">Failed</span>
  if (action.outcome === Outcome.UNSPECIFIED)
    return <span className="shrink-0 text-xs text-work">In progress</span>
  if (action.outcome === Outcome.INTERRUPTED)
    return (
      <span className="shrink-0 text-xs text-muted-foreground">
        Interrupted
      </span>
    )
  if (action.kind === Kind.COMMAND || action.kind === Kind.AGENT)
    return <span className="shrink-0 text-xs text-done">Done</span>
  return <ChangedLines actions={[action]} />
}

/** What a command wrote, read again once it is over. */
function Output({ run, action }: { run: string; action: Action }) {
  const [shown, setShown] = useState<ReadActionResponse["shown"]>()
  useEffect(() => {
    let left = false
    void send(runs.readAction({ id: run, action: action.id })).then(
      (read) =>
        !left &&
        setShown(
          read?.shown ?? {
            case: "nothing",
            value: "Its output could not be read.",
          }
        )
    )
    return () => {
      left = true
    }
  }, [run, action])
  return shown?.case === "output" ? (
    <Copyable what="output" text={shown.value} className="mx-2 mt-1 mb-2">
      <pre
        tabIndex={0}
        aria-label="Output"
        className="max-h-65 animate-in [scrollbar-width:thin] overflow-auto rounded-lg border bg-canvas py-2.5 pr-9 pl-3 font-mono text-xs leading-4.5 wrap-anywhere whitespace-pre-wrap duration-200 outline-none fade-in focus-visible:ring-2 focus-visible:ring-ring"
      >
        {shown.value}
      </pre>
    </Copyable>
  ) : (
    <p className="mx-2 mt-1 mb-2 min-h-4 pl-6 text-xs text-muted-foreground">
      {shown?.value}
    </p>
  )
}

function ActionLine({
  run,
  action,
  open,
  onOpen,
}: {
  run: string
  action: Action
  open: boolean
  onOpen: (action: Action) => void
}) {
  const id = useId()
  const isShown = usePage(
    ({ page }) => page.name === "run" && page.action === action.id
  )
  const { icon: Icon, color } = icons[action.kind]
  const isCommand = action.kind === Kind.COMMAND
  const isAgent = action.kind === Kind.AGENT
  const content = (
    <>
      {isCommand ? <Chevron open={open} /> : <span className="w-3.5" />}
      <Icon className={cn("size-4 shrink-0", color)} aria-hidden />
      <span className="sr-only">{verbs[action.kind]}</span>
      <span
        title={action.target}
        className={cn(
          "min-w-0 flex-1 text-xs",
          !isAgent && "font-mono",
          open ? "wrap-anywhere whitespace-pre-wrap" : "truncate"
        )}
      >
        {action.target}
      </span>
      <Status action={action} />
    </>
  )
  if (!canOpen(action))
    return (
      <li className={cn(row, comes, "text-muted-foreground")}>
        {content}
        {!isAgent && (
          <span className="shrink-0 text-xs">Outside the project</span>
        )}
      </li>
    )
  return (
    <li id={`action-${action.id}`} className={comes}>
      <button
        className={cn(row, click, isShown && "bg-accent")}
        aria-current={isShown || undefined}
        aria-expanded={isCommand ? open : undefined}
        aria-controls={isCommand && open ? id : undefined}
        onClick={() => onOpen(action)}
      >
        {content}
      </button>
      {isCommand && (
        <Unfold id={id} open={open}>
          <Output run={run} action={action} />
        </Unfold>
      )}
    </li>
  )
}

/** The settings of a step, then everything Claude did there during a visit. */
export function StepWork({
  run,
  step,
  visit,
  actions = [],
  unfolded,
  onUnfold,
  onOpen,
}: {
  run: Run
  step: Step
  /** Its own id when the run has not reached it. */
  visit: string
  actions?: Action[]
  unfolded: Unfolded
  onUnfold: (change: Unfolded) => void
  onOpen: (action: Action) => void
}) {
  const id = useId()
  const settings = settingsOf(visit)
  const open = unfolded[settings] ?? unfolded[settingsOf(step.id)] ?? false
  return (
    <div className="-ml-2 pt-1.5">
      <button
        className={cn(row, click)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => onUnfold({ [settings]: !open })}
      >
        <Chevron open={open} />
        <SlidersHorizontal
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        Settings
      </button>
      <Unfold id={id} open={open}>
        <StepSettings step={step} />
      </Unfold>
      {actions.length === 0 ? (
        <p className="px-2 py-1 text-[13px] text-muted-foreground">
          Claude has not read, edited or run anything here.
        </p>
      ) : (
        <ul aria-label={`Actions of ${step.name}`}>
          {actions.map((action) => (
            <ActionLine
              key={action.id}
              run={run.id}
              action={action}
              open={unfolded[action.id] ?? false}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
