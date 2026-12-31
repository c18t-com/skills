import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
} from "@xyflow/react"
import { Hand, LocateFixed } from "lucide-react"
import { useEffect, useEffectEvent, useState } from "react"
import { Button } from "@/components/ui/button"
import type { Drawing } from "@/gen/factory/v1/drawing_pb"
import type { Box, Workflow } from "@/gen/factory/v1/workflow_pb"
import { Action_Kind as Kind, type Run } from "@/gen/factory/v1/run_pb"
import {
  StepState,
  type WatchRunResponse,
} from "@/gen/factory/v1/run_service_pb"
import { underWay } from "@/lib/under-way"
import { isStepUnfolded, type Unfolded } from "@/lib/unfold"
import { showRequest } from "./ask-card"
import { Find, markZoom } from "./flow/find"
import { useComings, useGlide } from "./flow/glide"
import {
  groupNodes,
  links,
  stepNodes,
  type Boxes,
  type FlowLink,
  type FlowNode,
} from "./flow/graph"
import { GroupCard, GroupTools } from "./flow/group-card"
import { LinkLine, Obstacles } from "./flow/link"
import { StepCard } from "./flow/step-card"
import { DotsWave, useWave } from "./flow/wave"
import { MIN_ZOOM, Zoom } from "./flow/zoom"

export const nodeTypes = { step: StepCard, folder: GroupCard }
export const edgeTypes = { link: LinkLine }
const MAX_ZOOM = 1.4
const CLOSE = 0.9
const LIVE = 360 // what pops beside a step
const NODES = 290 // from the right of a card to the end of its sub-agents

export const Dots = () => (
  <Background
    variant={BackgroundVariant.Dots}
    gap={24}
    size={1.5}
    color="color-mix(in oklch, var(--muted-foreground) 28%, transparent)"
  />
)

type Size = { width: number; height: number }

/** At the edge of the map, shows where the step that waits is. */
function Beacon({
  box,
  asked,
  size: { width, height },
  onGo,
}: {
  box: Box
  asked: string
  size: Size
  onGo: () => void
}) {
  const { x, y, zoom } = useViewport()
  const left = box.x * zoom + x
  const top = box.y * zoom + y
  const [right, bottom] = [left + box.width * zoom, top + box.height * zoom]
  if (right > 0 && bottom > 0 && left < width && top < height) return null
  const [middleX, middleY] = [(left + right) / 2, (top + bottom) / 2]
  const [atX, atY] = [
    Math.min(Math.max(middleX, 90), width - 90),
    Math.min(Math.max(middleY, 70), height - 40),
  ]
  const angle = Math.atan2(middleY - atY, middleX - atX)
  return (
    <div
      style={{ left: atX, top: atY }}
      className="absolute z-10 -translate-1/2 animate-in duration-300 fade-in"
    >
      <button
        onClick={onGo}
        className="node-you relative flex max-w-44 cursor-pointer items-center gap-2 rounded-full border border-you bg-you px-3 py-1.5 text-xs font-medium text-on-you shadow-xl outline-none focus-visible:ring-3 focus-visible:ring-you/50"
      >
        <Hand className="size-3.5 shrink-0" />
        <span className="truncate">{asked}</span>
        <span aria-hidden style={{ rotate: `${angle}rad` }}>
          ➜
        </span>
        <span className="sr-only">Go to the step that waits</span>
      </button>
    </div>
  )
}

const currentStep = (run: Run) =>
  run.endedAt ? undefined : run.visits.at(-1)?.step

/** A folded group stands for the steps inside. */
const shownAs = (step: string, workflow: Workflow | undefined) =>
  workflow?.groups.find((g) => g.folded && g.steps.includes(step))?.id ?? step

/** A sub-agent has its own node: its launch is not an action of the step. */
const actionsOf = (run: Run, step: string) =>
  run.visits
    .filter((v) => v.step === step)
    .flatMap((v) => v.actions)
    .filter((a) => a.kind !== Kind.AGENT)

const isOpen = (run: Run, unfolded: Unfolded, step: string) =>
  isStepUnfolded(
    unfolded,
    run.visits.filter((v) => v.step === step).map((v) => v.id),
    step
  )

function nodesOf({
  run,
  workflow,
  view,
  drawing,
  boxes,
  wave,
  unfolded,
}: {
  run: Run
  workflow: Workflow
  view: WatchRunResponse
  drawing: Drawing
  boxes: Boxes
  wave: number | undefined
  unfolded: Unfolded
}): FlowNode[] {
  const { steps } = view
  const at = currentStep(run)
  const live = steps[at ?? ""] === StepState.WORKING
  const latest = drawing.links.find((l) => l.latest)
  const waves = (id: string) => ({
    left: id === latest?.from ? wave : undefined,
    reached: id === latest?.to ? wave : undefined,
  })
  return [
    ...groupNodes(workflow, drawing, boxes, (g, inside) => {
      const here = inside.find((s) => s.id === at)
      return {
        state: steps[g.id],
        states: steps,
        at: here?.name,
        asked: here && view.asked,
        live: here !== undefined && live && g.folded,
        actions: here && actionsOf(run, here.id),
        helpers: here && g.folded ? view.helpers : undefined,
        ...waves(g.id),
      }
    }),
    ...stepNodes(workflow, drawing, boxes, (s) => ({
      state: steps[s.id],
      asked: s.id === at ? view.asked : undefined,
      live: s.id === at && live,
      actions: actionsOf(run, s.id),
      helpers: s.id === at ? view.helpers : undefined,
      document: run.documents.findLast((d) => d.step === s.id),
      run: run.id,
      ...waves(s.id),
    })).map((node) => ({
      ...node,
      selected: isOpen(run, unfolded, node.id),
    })),
  ]
}

/** Keeps the current step in the middle, as long as the developer does not look elsewhere. */
function useFollowed(
  follow: boolean,
  box: Box | undefined,
  {
    arrival,
    waits,
    width,
    wave,
  }: {
    /** Changes each time that the run comes to a step, even to the same one. */
    arrival: number
    waits: boolean
    width: number
    /** The map moves at its pace. */
    wave: number | undefined
  }
) {
  const flow = useReactFlow()
  const [boxX, boxY, boxWidth, boxHeight] = [
    box?.x ?? 0,
    box?.y ?? 0,
    box?.width ?? 0,
    box?.height ?? 0,
  ]
  const present = box !== undefined
  const paceOf = useEffectEvent(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return 0
    return wave ? 1400 : 600
  })
  useEffect(() => {
    if (!follow || !present) return
    // What pops on the right of the step is in view too.
    // A narrow map moves further aside for the sub-agents, never past the left edge of the step.
    const half = width / (2 * CLOSE)
    const aside = Math.max(
      width > 700 ? LIVE / 4 : 0,
      boxWidth / 2 + NODES - half
    )
    const x =
      boxX + boxWidth / 2 + Math.max(0, Math.min(aside, half - boxWidth / 2))
    void underWay(
      flow.setCenter(x, boxY + boxHeight / 2, {
        zoom: CLOSE,
        duration: paceOf(),
      })
    )
  }, [
    follow,
    present,
    arrival,
    waits,
    boxX,
    boxY,
    boxWidth,
    boxHeight,
    width,
    flow,
  ])
}

type Props = {
  view: WatchRunResponse
  run: Run
  folded: Record<string, boolean>
  onFold: (folded: Record<string, boolean>) => void
  unfolded: Unfolded
  /** Opens a step in the thread. */
  onOpen: (step: string) => void
}

function Map({
  view,
  run,
  folded,
  onFold,
  unfolded,
  onOpen,
  size,
}: Props & { size: Size }) {
  const flow = useReactFlow()
  const [follow, setFollow] = useState(true)
  const { workflow } = run
  const { drawing } = view
  const { boxes } = useGlide(drawing)
  const at = currentStep(run)
  const arrival = run.visits.length
  const shownAt = at && shownAs(at, workflow)
  const box = shownAt ? drawing?.cards[shownAt]?.box : undefined
  const waits = view.asked !== ""
  const wave = useWave(arrival)
  useFollowed(follow, box, { arrival, waits, width: size.width, wave })
  const reveal = (id: string) => {
    setFollow(false)
    const hidden = workflow?.groups.find(
      (g) => g.folded && g.steps.includes(id)
    )
    if (hidden) onFold({ ...folded, [hidden.id]: false })
    if (!isOpen(run, unfolded, id)) onOpen(id)
    // Once its group is open.
    setTimeout(
      () =>
        void underWay(
          flow.fitView({
            nodes: [{ id }],
            duration: 500,
            maxZoom: CLOSE,
            padding: 0.3,
          })
        ),
      hidden ? 150 : 0
    )
  }
  const { nodes, edges } = useComings<FlowNode, FlowLink>(
    {
      nodes:
        workflow && drawing
          ? nodesOf({ run, workflow, view, drawing, boxes, wave, unfolded })
          : [],
      edges: drawing ? links(drawing, undefined, wave) : [],
    },
    drawing
  )
  if (!workflow || !drawing) return null
  return (
    <>
      <GroupTools value={{ fold: (id, on) => onFold({ ...folded, [id]: on }) }}>
        <ReactFlow
          aria-label="Map of the run"
          nodes={nodes}
          edges={edges}
          onlyRenderVisibleElements
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesFocusable
          edgesFocusable={false}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          onMove={markZoom}
          panOnScroll
          onNodeClick={(_, n) => {
            if (n.type === "step") onOpen(n.id)
            else if (n.id === shownAt && waits) showRequest()
          }}
          onMoveStart={(e) => e && setFollow(false)}
        >
          <Dots />
          <DotsWave key={wave} wave={wave} view={view} />
          <Zoom maxZoom={MAX_ZOOM} onFitView={() => setFollow(false)} />
          {waits && box && !follow && (
            <Beacon
              box={box}
              size={size}
              asked={view.asked}
              onGo={() => setFollow(true)}
            />
          )}
        </ReactFlow>
      </GroupTools>
      <div className="absolute top-4 left-4 flex gap-2">
        <Find steps={workflow.steps} onPick={reveal} />
        {!follow && at && (
          <Button
            variant="secondary"
            className="animate-in duration-200 fade-in"
            onClick={() => setFollow(true)}
          >
            <LocateFixed />
            Follow Claude
          </Button>
        )}
      </div>
    </>
  )
}

export function RunMap(props: Props) {
  const [size, setSize] = useState<Size>()
  const measure = (box: HTMLDivElement) => {
    const watch = new ResizeObserver((entries) => {
      for (const { contentRect } of entries)
        setSize({ width: contentRect.width, height: contentRect.height })
    })
    watch.observe(box)
    return () => watch.disconnect()
  }
  return (
    <div ref={measure} className="relative min-h-0 min-w-0">
      {size && (
        <ReactFlowProvider>
          <Obstacles>
            <Map {...props} size={size} />
          </Obstacles>
        </ReactFlowProvider>
      )}
    </div>
  )
}
