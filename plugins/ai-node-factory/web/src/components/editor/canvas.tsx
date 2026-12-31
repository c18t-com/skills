import {
  MiniMap,
  Panel,
  ReactFlow,
  type Connection,
  type EdgeChangeset,
} from "@xyflow/react"
import { Folder } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { Workflow } from "@/gen/factory/v1/workflow_pb"
import type { WatchWorkflowResponse } from "@/gen/factory/v1/workflow_service_pb"
import { newGesture, type Editor } from "@/lib/editor"
import { useFrozen } from "@/lib/session"
import { Assistant } from "../assistant"
import { markZoom } from "../flow/find"
import { useComings, useGlide } from "../flow/glide"
import type { FlowLink, FlowNode } from "../flow/graph"
import { GroupTools } from "../flow/group-card"
import { LinkTools } from "../flow/link"
import { Palette } from "../flow/palette"
import { Picker, type StepTile } from "../flow/picker"
import { MIN_ZOOM, Zoom } from "../flow/zoom"
import { Actions } from "../frame"
import { Dots, edgeTypes, nodeTypes } from "../run-map"
import { Bar, SaveBanner } from "./bar"
import { GRID, isSmall } from "./places"
import { SettingsPanel } from "./settings-panel"
import { problemsOf, shownIn } from "./shown"
import { useAdding } from "./use-adding"
import { useMoves } from "./use-moves"
import { useShortcuts } from "./use-shortcuts"
import { useView } from "./use-view"

const MAX_ZOOM = 1.6

export function Canvas({
  editor,
  workflow,
  view,
}: {
  editor: Editor
  workflow: Workflow
  view: WatchWorkflowResponse
}) {
  const { drawing, conversation } = view
  const frozen = useFrozen()
  const area = useRef<HTMLDivElement>(null)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const [isSetting, setIsSetting] = useState(false)
  const { boxes, glide } = useGlide(drawing)
  const [selected, setSelected] = useState<string[]>([])
  const [selectedLinks, setSelectedLinks] = useState<string[]>([])
  const [hovered, setHovered] = useState<string>()
  const [over, setOver] = useState<string>()
  const [naming, setNaming] = useState("")
  const [isTalking, setIsTalking] = useState(() => !isSmall())

  const { brought, show, openOnStart, showLink } = useView({
    editor,
    workflow,
    view,
    area,
    onShow: (step) => setSelected([step]),
  })

  const chosen = workflow.steps.filter((s) => selected.includes(s.id))
  const only = chosen.length === 1 ? chosen[0] : undefined
  if (only && isSetting) setIsSetting(false)
  const now = drawing
    ? shownIn({
        workflow,
        view,
        drawing,
        boxes,
        selected,
        selectedLinks,
        hovered,
        over,
      })
    : { nodes: [], edges: [] }
  const { nodes, edges } = useComings<FlowNode, FlowLink>(now, drawing, brought)

  const { onNodesChange, onNodeDrag } = useMoves({
    editor,
    workflow,
    glide,
    nodes,
    selected,
    setSelected,
    setOver,
  })
  const {
    picking,
    setPicking,
    add,
    addInView,
    dropTile,
    dragTile,
    insert,
    onConnectEnd,
  } = useAdding({
    editor,
    workflow,
    edges,
    area,
    onAdded: setSelected,
    setHovered,
  })
  const onEdgesChange = (changes: EdgeChangeset<FlowLink>) =>
    setSelectedLinks((before) => {
      const next = new Set(before)
      for (const { id } of edges)
        for (const c of changes.getForEdge(id))
          if (c.type === "select") next[c.selected ? "add" : "delete"](id)
      return [...next]
    })

  const onConnect = (c: Connection) =>
    void editor.link(c.source, c.sourceHandle ?? "", c.target)

  const onReconnect = (old: FlowLink, c: Connection) => {
    const gesture = newGesture()
    if (old.source !== c.source || old.sourceHandle !== c.sourceHandle)
      void editor.link(old.source, old.sourceHandle ?? "", "", gesture)
    void editor.link(c.source, c.sourceHandle ?? "", c.target, gesture)
  }
  const group = () => {
    if (chosen.length === 0) return
    setSelected([])
    void editor.edit({
      case: "addGroup",
      value: { steps: chosen.map((s) => s.id) },
    })
  }
  const duplicate = async () => {
    const done = await editor.edit({
      case: "duplicate",
      value: { ids: chosen.map((s) => s.id) },
    })
    if (done?.added.length) setSelected(done.added)
  }
  const remove = (steps: string[], removed: string[] = []) => {
    const gesture = newGesture()
    for (const id of removed) {
      const link = workflow.links.find((l) => `${l.from}.${l.output}` === id)
      if (link) void editor.link(link.from, link.output, "", gesture)
    }
    if (steps.length > 0)
      void editor.edit({ case: "remove", value: { ids: steps } }, gesture)
  }
  useShortcuts(frozen, {
    z: (e) => (e.shiftKey ? editor.redo() : editor.undo()),
    d: duplicate,
    g: group,
  })
  const openSettings = () => {
    setSelected([])
    setIsSetting(true)
  }
  const close = () => {
    setSelected([])
    setIsSetting(false)
    if (isSetting) settingsButton.current?.focus()
    if (only)
      area.current
        ?.querySelector<HTMLElement>(`[data-id="${CSS.escape(only.id)}"]`)
        ?.focus()
  }

  return (
    <>
      <Bar
        editor={editor}
        workflow={workflow}
        view={view}
        isTalking={isTalking}
        onTalk={() => setIsTalking(!isTalking)}
        onImprove={() => {
          setIsTalking(true)
          void editor.improve()
        }}
        settings={settingsButton}
        isSetting={isSetting}
        onSet={isSetting ? close : openSettings}
        onShow={show}
      />
      <SaveBanner id={workflow.id} state={view.saveState} />
      <main className="relative flex min-h-0 flex-1">
        {conversation && (
          <Assistant
            open={isTalking}
            editor={editor}
            workflow={workflow}
            conversation={conversation}
            about={only}
            onShow={(step) => {
              if (isSmall()) setIsTalking(false)
              if (step) show(step)
              else openSettings()
            }}
            onClose={() => setIsTalking(false)}
          />
        )}
        <div ref={area} className="relative min-w-0 flex-1">
          <LinkTools
            value={
              frozen
                ? null
                : {
                    hovered,
                    hover: setHovered,
                    insert,
                    remove: (link) => remove([], [link]),
                  }
            }
          >
            <GroupTools
              value={{
                fold: (id, folded) =>
                  void editor.edit({ case: "setGroup", value: { id, folded } }),
                startNaming: () => setNaming(newGesture()),
                rename: (id, name) => void editor.renameGroup(id, name, naming),
                ungroup: (id) =>
                  void editor.edit({ case: "ungroup", value: id }),
              }}
            >
              <ReactFlow
                aria-label="Steps of the workflow"
                nodes={nodes}
                edges={edges}
                onlyRenderVisibleElements
                // The links say themselves which one is in front.
                elevateEdgesOnSelect={false}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                nodesDraggable={!frozen}
                nodesConnectable={!frozen}
                onNodesChange={onNodesChange}
                onNodeDrag={onNodeDrag}
                onEdgesChange={onEdgesChange}
                // The server removes them.
                onBeforeDelete={(gone) => {
                  remove(
                    gone.nodes.map((n) => n.id),
                    gone.edges.filter((e) => e.selected).map((e) => e.id)
                  )
                  return Promise.resolve(false)
                }}
                onConnect={onConnect}
                onReconnect={onReconnect}
                isValidConnection={(c) => c.source !== c.target}
                onConnectEnd={onConnectEnd}
                onFocus={showLink}
                onEdgeMouseEnter={(_, e) => setHovered(e.id)}
                onEdgeMouseLeave={() => setHovered(undefined)}
                onDragOver={dragTile}
                onDrop={dropTile}
                connectionRadius={36}
                // Beyond the dot of the step, which is above it.
                reconnectRadius={20}
                connectionLineStyle={{
                  stroke: "var(--work)",
                  strokeWidth: 2.5,
                }}
                deleteKeyCode={frozen ? null : ["Backspace", "Delete"]}
                zoomOnDoubleClick={false}
                panOnScroll
                snapToGrid
                snapGrid={[GRID, GRID]}
                minZoom={MIN_ZOOM}
                maxZoom={MAX_ZOOM}
                onInit={openOnStart}
                onMove={markZoom}
              >
                <Dots />
                <Zoom maxZoom={MAX_ZOOM} />
                <MiniMap
                  pannable
                  zoomable
                  position="bottom-right"
                  className="max-md:hidden"
                  nodeBorderRadius={24}
                  nodeColor={(n) =>
                    n.zIndex === -1
                      ? "color-mix(in oklch, var(--muted-foreground) 15%, transparent)"
                      : "var(--muted-foreground)"
                  }
                  bgColor="var(--card)"
                  maskColor="color-mix(in oklch, var(--canvas) 70%, transparent)"
                />
                <Panel position="top-left">
                  <Actions>
                    <Palette onAdd={addInView} />
                  </Actions>
                </Panel>
                {chosen.length > 1 && (
                  <Panel position="bottom-center">
                    <Button
                      variant="outline"
                      className="animate-in bg-popover shadow-lg duration-200 fade-in slide-in-from-bottom-2"
                      disabled={frozen}
                      onClick={group}
                    >
                      <Folder />
                      Group {chosen.length} steps
                      <kbd className="ml-1 font-sans text-xs opacity-60">
                        ⌘G
                      </kbd>
                    </Button>
                  </Panel>
                )}
              </ReactFlow>
            </GroupTools>
          </LinkTools>
        </div>
        <Actions>
          <SettingsPanel
            editor={editor}
            workflow={workflow}
            of={only ?? (isSetting ? "workflow" : undefined)}
            uses={view.uses}
            problems={only ? problemsOf(view, only.id) : []}
            onDuplicate={() => void duplicate()}
            onDelete={() => only && remove([only.id])}
            onClose={close}
          />
        </Actions>
      </main>
      {picking && (
        <Picker
          x={picking.x}
          y={picking.y}
          onClose={() => setPicking(undefined)}
          onPick={(kind: StepTile) => {
            void add(kind, picking.at, picking.from)
            setPicking(undefined)
          }}
        />
      )}
    </>
  )
}
