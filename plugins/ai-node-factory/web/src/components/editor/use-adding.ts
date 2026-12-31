import { useReactFlow, type OnConnectEnd } from "@xyflow/react"
import { useState, type DragEvent, type RefObject } from "react"
import type { Step, Workflow } from "@/gen/factory/v1/workflow_pb"
import type { Editor } from "@/lib/editor"
import type { Tile } from "@/lib/steps"
import type { FlowLink, FlowNode } from "../flow/graph"
import { DRAG } from "../flow/palette"
import {
  HELD,
  onGrid,
  under,
  type Place,
  type Output,
  type From,
  type Picking,
} from "./places"

/** Steps that are added: from the palette, on a link, or at the end of a link dropped on nothing. */
export function useAdding({
  editor,
  workflow,
  edges,
  area,
  onAdded,
  setHovered,
}: {
  editor: Editor
  workflow: Workflow
  edges: FlowLink[]
  area: RefObject<HTMLDivElement | null>
  onAdded: (steps: string[]) => void
  setHovered: (link: string | undefined) => void
}) {
  const flow = useReactFlow<FlowNode, FlowLink>()
  const [picking, setPicking] = useState<Picking>()
  const add = async (tile: Tile, at: Place | undefined, from?: From) => {
    const position = at && onGrid(at)
    const done = await editor.edit(
      tile === "group"
        ? { case: "addGroup", value: { at: position } }
        : {
            case: "addStep",
            value: {
              step: {
                kind: { case: tile, value: {} } as Step["kind"],
                position,
              },
              link: from,
            },
          }
    )
    if (done && tile !== "group") onAdded(done.added)
  }
  const outputOf = (link: string): Output | undefined => {
    const found = edges.find((e) => e.id === link)
    return found && { step: found.source, output: found.sourceHandle ?? "" }
  }

  const addInView = (tile: Tile) => {
    const box = area.current?.getBoundingClientRect()
    if (!box) return
    void add(
      tile,
      flow.screenToFlowPosition({
        x: box.x + box.width / 2 - HELD.x,
        y: box.y + box.height / 2 - HELD.y,
      })
    )
  }
  const dropTile = (e: DragEvent) => {
    const tile = e.dataTransfer.getData(DRAG) as Tile | ""
    if (!tile) return
    e.preventDefault()
    setHovered(undefined)
    const link = under(e.clientX, e.clientY, ".react-flow__edge")
    const on = link && tile !== "group" ? outputOf(link) : undefined
    void add(
      tile,
      flow.screenToFlowPosition({
        x: e.clientX - HELD.x,
        y: e.clientY - HELD.y,
      }),
      on && { case: "on", value: on }
    )
  }
  const dragTile = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "copy"
    setHovered(under(e.clientX, e.clientY, ".react-flow__edge"))
  }
  const insert = (link: string, x: number, y: number) => {
    const on = outputOf(link)
    if (!on) return
    setPicking({
      x,
      y,
      at: flow.screenToFlowPosition({ x, y }),
      from: { case: "on", value: on },
    })
  }
  const onConnectEnd: OnConnectEnd = (event, c) => {
    const { fromNode, fromHandle } = c
    if (c.isValid || fromHandle?.type !== "source" || !fromNode) return
    const point = "changedTouches" in event ? event.changedTouches[0] : event
    if (!point) return
    const { clientX: x, clientY: y } = point
    const from = {
      step: fromNode.id,
      output: fromHandle.id ?? "",
    }
    const card = under(x, y, ".react-flow__node")
    const step = workflow.steps.find((s) => s.id === card)
    // Dropping anywhere on a step is enough, no need to aim at its dot.
    if (step) {
      if (step.id !== from.step && step.kind.case !== "start")
        void editor.link(from.step, from.output, step.id)
      return
    }
    setPicking({
      x,
      y,
      at: flow.screenToFlowPosition({ x: x - 109, y }),
      from: { case: "after", value: from },
    })
  }
  return {
    picking,
    setPicking,
    add,
    addInView,
    dropTile,
    dragTile,
    insert,
    onConnectEnd,
  }
}
