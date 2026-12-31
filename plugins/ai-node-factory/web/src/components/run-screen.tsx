import { ArrowLeft, Pause, Play, Square, Trash2 } from "lucide-react"
import {
  useDeferredValue,
  useEffect,
  useState,
  type CSSProperties,
} from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Action_Kind as Kind,
  type Action,
  type Run,
} from "@/gen/factory/v1/run_pb"
import type { WatchRunResponse } from "@/gen/factory/v1/run_service_pb"
import { RunState } from "@/gen/factory/v1/session_service_pb"
import { go, to, usePage } from "@/lib/address"
import { follow, isGone, runs, send } from "@/lib/server"
import { useSession, useWidth } from "@/lib/session"
import { isStepUnfolded, unfoldStep, type Unfolded } from "@/lib/unfold"
import { cn } from "@/lib/utils"
import { showRequest } from "./ask-card"
import { Conversation } from "./conversation"
import { deleteRun } from "./delete-runs"
import { Files } from "./document-card"
import { OpenAction } from "./flow/activity"
import { Actions, Notice, TopBar } from "./frame"
import { Moving, scrolling } from "./motion"
import { OpenedView, useOpened } from "./opened"
import { NoLimits } from "./limits"
import { RunMap } from "./run-map"
import { StateDot } from "./run-state"
import { UNFOLDING } from "./unfold"

type Folded = Record<string, boolean>

type Kept = { folded?: Folded; unfolded?: Unfolded }

/** What is folded in this page only. The browser keeps it when the page is loaded again. */
function useFolded() {
  const [kept, set] = useState(() => (history.state as Kept | null) ?? {})
  useEffect(() => {
    history.replaceState(kept, "")
  }, [kept])
  const keep = (change: Kept) => set((before) => ({ ...before, ...change }))
  // Always the same object while it does not change: the run is asked again for another one.
  const [none] = useState({})
  return {
    /** Groups of the map. */
    folded: kept.folded ?? none,
    fold: (folded: Folded) => keep({ folded }),
    /** Steps and actions of the thread. */
    unfolded: kept.unfolded ?? none,
    unfold: (unfolded: Unfolded) => keep({ unfolded }),
  }
}

/** Leads to a part of the thread, once it is unfolded. */
const bring = (id: string, block: ScrollLogicalPosition = "start") =>
  setTimeout(
    () =>
      document
        .getElementById(id)
        ?.scrollIntoView({ block, behavior: scrolling() }),
    UNFOLDING
  )

function useRun(id: string, folded: Folded) {
  const [view, setView] = useState<WatchRunResponse>()
  const [gone, setGone] = useState(false)
  useEffect(
    () =>
      follow(
        (options) => runs.watchRun({ id, folded }, options),
        setView,
        (why) => {
          const { link } = useSession.getState()
          // Another session may answer at the address of the one that is over: what is shown stays.
          if (link === "ended") return false
          if (link === "cut") return true
          setGone(isGone(why))
          return !isGone(why)
        }
      ),
    [id, folded]
  )
  return { view, gone }
}

const going = [RunState.WORKING, RunState.WAITING, RunState.QUEUED]

function DeleteButton({
  id,
  title,
  state,
}: {
  id: string
  title: string
  state: RunState
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Delete this run"
        title="Delete this run"
        onClick={() =>
          going.includes(state) ? setAsking(true) : void deleteRun(id, title)
        }
      >
        <Trash2 />
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End and delete this run?</DialogTitle>
            <DialogDescription>
              It is still in progress: deleting it ends it. Files of your
              project stay as they are.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(false)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setAsking(false)
                void deleteRun(id, title)
              }}
            >
              End and delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

const words: Record<RunState, string> = {
  [RunState.UNSPECIFIED]: "",
  [RunState.WAITING]: "waiting for you",
  [RunState.WORKING]: "in progress",
  [RunState.QUEUED]: "waiting for its turn",
  [RunState.PAUSED]: "paused",
  [RunState.FINISHED]: "finished",
  [RunState.STOPPED]: "stopped",
}

/** Only the icon, its name still read aloud, when there is no room. */
const narrow = "max-lg:w-8 max-lg:px-0 max-lg:[&>span]:sr-only"

function Controls({
  id,
  state,
  noLimits,
  isOurs,
}: {
  id: string
  state: RunState
  noLimits: boolean
  isOurs: boolean
}) {
  if (state === RunState.FINISHED || state === RunState.STOPPED) return null
  const resting = state === RunState.PAUSED || state === RunState.QUEUED
  return (
    <>
      {isOurs && (
        <>
          <NoLimits
            checked={noLimits}
            onChange={(checked) =>
              void send(runs.setLimits({ id, noLimits: checked }))
            }
          />
          <span aria-hidden className="mx-1 h-5 w-px self-center bg-border" />
        </>
      )}
      <Button
        variant="outline"
        className={narrow}
        onClick={() =>
          void send<unknown>(
            resting ? runs.resumeRun({ id }) : runs.pauseRun({ id })
          )
        }
      >
        {resting ? <Play /> : <Pause />}
        <span>
          {state === RunState.QUEUED
            ? "Start now"
            : resting
              ? "Resume"
              : "Pause"}
        </span>
      </Button>
      <Button
        variant="outline"
        title="End this run for good"
        className={cn("hover:bg-destructive/10 hover:text-destructive", narrow)}
        onClick={() => void send(runs.endRun({ id }))}
      >
        <Square />
        <span>Stop</span>
      </Button>
    </>
  )
}

/** What a click on a step or on an action does. */
function openers(
  { asked, inTerminal }: WatchRunResponse,
  run: Run,
  unfolded: Unfolded,
  unfold: (unfolded: Unfolded) => void
) {
  const openStep = (id: string) => {
    const visits = run.visits.filter((v) => v.step === id).map((v) => v.id)
    // What a run started by this step asks is answered in that run.
    const isAskedHere = run.asks.length > 0 || inTerminal !== ""
    const waits =
      asked !== "" &&
      isAskedHere &&
      !run.endedAt &&
      run.visits.at(-1)?.step === id
    const isOpen = isStepUnfolded(unfolded, visits, id)
    unfold(unfoldStep(unfolded, id, visits, waits || !isOpen))
    if (waits) {
      showRequest()
      bring("request-to-answer", "nearest")
    } else if (!isOpen) bring(`visit-${visits.at(-1) ?? id}`)
  }
  const openAction = (action: Action) => {
    if (action.kind === Kind.WORKFLOW) return go({ name: "run", id: action.id })
    if (action.kind !== Kind.COMMAND)
      return go({ name: "run", id: run.id, action: action.id })
    unfold({ ...unfolded, [action.id]: !unfolded[action.id] })
  }
  /** From where the step may be folded: the map, or the line that says what Claude does. */
  const openLive = (action: Action) => {
    if (action.kind !== Kind.COMMAND) return openAction(action)
    const visit = run.visits.find((v) =>
      v.actions.some((a) => a.id === action.id)
    )
    if (visit) unfold({ ...unfolded, [visit.id]: true, [action.id]: true })
    bring(`action-${action.id}`, "nearest")
  }
  return { openStep, openAction, openLive }
}

export function RunScreen({ id }: { id: string }) {
  const { folded, fold, unfolded, unfold } = useFolded()
  const { view, gone } = useRun(id, folded)
  const size = useWidth("conversation", 400, 300)
  const file = usePage((s) => (s.page.name === "run" ? s.page.file : undefined))
  const action = usePage((s) =>
    s.page.name === "run" ? s.page.action : undefined
  )
  const opened = useDeferredValue(useOpened(view?.run, file, action))
  if (gone)
    return (
      <>
        <TopBar>
          <h1 className="text-sm font-medium">Run</h1>
        </TopBar>
        <Notice>
          <p>This run no longer exists.</p>
          <Button asChild variant="outline">
            <a {...to({ name: "home" })}>Go to the home page</a>
          </Button>
        </Notice>
      </>
    )
  const run = view?.run
  if (!view || !run)
    return (
      <TopBar>
        <h1 className="sr-only">Run</h1>
      </TopBar>
    )
  const { state, title } = view
  const { openStep, openAction, openLive } = openers(
    view,
    run,
    unfolded,
    unfold
  )
  return (
    <>
      <TopBar>
        {view.parentTitle && (
          <Button asChild variant="ghost">
            <a {...to({ name: "run", id: run.parent })}>
              <ArrowLeft />
              <span className="max-w-40 truncate">{view.parentTitle}</span>
            </a>
          </Button>
        )}
        <StateDot state={state} />
        <h1 className="truncate text-sm font-medium">{title}</h1>
        {/* A long title is cut before the state is. */}
        <span className="flex min-w-0 items-baseline gap-1 text-sm text-muted-foreground max-md:hidden">
          <span className="max-w-40 min-w-0 truncate">
            {run.workflow?.name},
          </span>{" "}
          <span
            className={cn(
              "rounded-[6px] py-0.5 transition-[color,background-color,padding] duration-300",
              state === RunState.WAITING
                ? "shrink-0 bg-you px-[9px] font-semibold text-on-you"
                : "truncate"
            )}
          >
            {words[state]}
          </span>
        </span>
        <div className="ml-auto flex gap-1">
          <Files run={id} documents={run.documents} />
          <Actions>
            <Controls
              id={id}
              state={state}
              noLimits={view.noLimits}
              isOurs={view.ours}
            />
            <DeleteButton id={id} title={title} state={state} />
          </Actions>
        </div>
      </TopBar>
      <main
        style={{ "--talk": `${size.width}px` } as CSSProperties}
        className="grid min-h-0 flex-1 grid-cols-[var(--talk)_minmax(0,1fr)] max-lg:grid-cols-1 max-lg:grid-rows-[minmax(0,1fr)_40vh]"
      >
        <Conversation
          view={view}
          run={run}
          size={size}
          unfolded={unfolded}
          onUnfold={(change) => unfold({ ...unfolded, ...change })}
          onOpen={openAction}
          onOpenLive={openLive}
        />
        <div className="relative grid min-h-0 min-w-0">
          <OpenAction value={openLive}>
            <RunMap
              view={view}
              run={run}
              folded={folded}
              onFold={fold}
              unfolded={unfolded}
              onOpen={openStep}
            />
          </OpenAction>
          {opened && (
            <Moving>
              <OpenedView run={run} opened={opened} isOurs={view.ours} />
            </Moving>
          )}
        </div>
      </main>
    </>
  )
}
