import {
  ChartColumn,
  Copy,
  Download,
  LayoutGrid,
  MessageSquare,
  MoreHorizontal,
  Play,
  Redo2,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Undo2,
} from "lucide-react"
import {
  useDeferredValue,
  useState,
  type ComponentProps,
  type Ref,
} from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { Workflow } from "@/gen/factory/v1/workflow_pb"
import {
  SaveState,
  type WatchWorkflowResponse,
} from "@/gen/factory/v1/workflow_service_pb"
import { go } from "@/lib/address"
import { newGesture, type Editor } from "@/lib/editor"
import { send, workflows } from "@/lib/server"
import { Find } from "../flow/find"
import { Actions, Banner, TopBar } from "../frame"
import { Moving } from "../motion"
import { chooseWorkflow, deleteWorkflow } from "../workflows"

function IconAction({
  label,
  keys,
  ...props
}: { label: string; keys?: string } & ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} {...props} />
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {keys && <span className="ml-2 opacity-60">{keys}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

/** Says that the work is not on the disk, and what the developer can do about it. */
export function SaveBanner({ id, state }: { id: string; state: SaveState }) {
  return (
    <Banner>
      {state === SaveState.CHANGED_ELSEWHERE && (
        <>
          <TriangleAlert className="size-4 shrink-0 text-you" />
          <span className="flex-1">
            This workflow was changed in another session. Your changes are not
            saved.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void send(workflows.loadOtherVersion({ id }))}
          >
            Load the other version
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              const copy = await send(workflows.keepAsCopy({ id }))
              if (copy) go({ name: "workflow", id: copy.id })
            }}
          >
            <Copy />
            Keep mine as a copy
          </Button>
        </>
      )}
    </Banner>
  )
}

async function download({ id, name }: Workflow) {
  const exported = await send(workflows.exportWorkflow({ id }))
  if (!exported) return
  const a = document.createElement("a")
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(exported.file)], { type: "application/json" })
  )
  a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "workflow"}.json`
  a.click()
  URL.revokeObjectURL(a.href)
  toast.success("Workflow exported")
}

export function Bar({
  editor,
  workflow,
  view,
  isTalking,
  onTalk,
  onImprove,
  settings,
  isSetting,
  onSet,
  onShow,
}: {
  editor: Editor
  workflow: Workflow
  view: WatchWorkflowResponse
  isTalking: boolean
  onTalk: () => void
  onImprove: () => void
  /** The button that opens the settings. */
  settings: Ref<HTMLButtonElement>
  isSetting: boolean
  onSet: () => void
  onShow: (step: string) => void
}) {
  const [gesture, setGesture] = useState("")
  const { id, name, steps } = workflow
  const { problems } = view
  // Deferred, so that the button fades both ways.
  const hasRuns = useDeferredValue(view.hasRuns)
  return (
    <TopBar>
      <h1 className="sr-only">{name || "Untitled"}</h1>
      <Actions>
        <input
          aria-label="Workflow name"
          value={name}
          placeholder="Untitled"
          onFocus={() => setGesture(newGesture())}
          onChange={(e) => void editor.rename(e.target.value, gesture)}
          className="field-sizing-content max-w-80 min-w-24 shrink rounded-md px-2 py-1 text-sm font-medium outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button
          ref={settings}
          variant={isSetting ? "secondary" : "ghost"}
          aria-pressed={isSetting}
          onClick={onSet}
        >
          <SlidersHorizontal />
          <span className="max-md:sr-only">Settings</span>
        </Button>
      </Actions>
      <span role="status" className="text-sm whitespace-nowrap text-you">
        {view.saveState === SaveState.NOT_SAVED && (
          <span className="animate-in duration-200 fade-in">Not saved</span>
        )}
      </span>
      <div className="ml-auto flex items-center gap-1">
        {problems.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="animate-in text-you duration-200 fade-in"
              >
                <TriangleAlert />
                {problems.length} to fix
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              {problems.map((p) => (
                <DropdownMenuItem
                  key={p.stepId + p.text}
                  onSelect={() => onShow(p.stepId)}
                  className="block"
                >
                  <span className="block font-medium">
                    {steps.find((s) => s.id === p.stepId)?.name || "Untitled"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {p.text}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {/* Outside the condition: a fieldset that comes with the button would take its movement. */}
        <Actions>
          {hasRuns && (
            <Moving>
              <Button
                variant="ghost"
                title="Improve from runs"
                onClick={onImprove}
              >
                <ChartColumn />
                {/* The bar, not the window: the sidebar takes its part, and "Run it" would leave the screen. */}
                <span className="@max-5xl:sr-only">Improve from runs</span>
              </Button>
            </Moving>
          )}
        </Actions>
        <Button
          variant={isTalking ? "secondary" : "ghost"}
          aria-pressed={isTalking}
          onClick={onTalk}
        >
          <MessageSquare />
          <span className="max-md:sr-only">Build with Claude</span>
        </Button>
        <Find steps={steps} onPick={onShow} />
        <Actions>
          <IconAction
            label="Undo"
            keys="⌘Z"
            disabled={!view.canUndo}
            onClick={editor.undo}
          >
            <Undo2 />
          </IconAction>
          <IconAction
            label="Redo"
            keys="⇧⌘Z"
            disabled={!view.canRedo}
            onClick={editor.redo}
          >
            <Redo2 />
          </IconAction>
          <IconAction
            label="Tidy up"
            onClick={() => void editor.edit({ case: "tidy", value: {} })}
          >
            <LayoutGrid />
          </IconAction>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void download(workflow)}>
                <Download />
                Export as JSON
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  go({ name: "workflows" })
                  void deleteWorkflow(id, name)
                }}
              >
                <Trash2 />
                Delete workflow
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            className="ml-2"
            disabled={problems.length > 0}
            onClick={() => chooseWorkflow(id)}
          >
            <Play />
            Run it
          </Button>
        </Actions>
      </div>
    </TopBar>
  )
}
