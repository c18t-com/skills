import type { NodeChangeset } from "@xyflow/react"
import type { Workflow } from "@/gen/factory/v1/workflow_pb"
import type { Editor } from "@/lib/editor"
import { useGlide } from "../flow/glide"
import type { Boxes, FlowNode } from "../flow/graph"
import type { Place } from "./places"

/** Steps and groups that are selected, or that follow the hand and are saved once dropped. */
export function useMoves({
  editor,
  workflow,
  glide,
  nodes,
  selected,
  setSelected,
  setOver,
}: {
  editor: Editor
  workflow: Workflow
  glide: ReturnType<typeof useGlide>["glide"]
  nodes: FlowNode[]
  selected: string[]
  setSelected: (steps: string[]) => void
  setOver: (group: string | undefined) => void
}) {
  const drop = async (
    places: Record<string, Place>,
    gesture: string,
    hold: number
  ) => {
    setOver(undefined)
    const done = await editor.edit({ case: "move", value: { places } }, gesture)
    if (done) await editor.shown(done.version)
    glide.release(hold)
  }
  /** What is selected and what has moved, once these changes are made. */
  const read = (changes: NodeChangeset<FlowNode>) => {
    const next = new Set(selected)
    const moved: Record<string, Place> = {}
    let isOver = false
    for (const { id } of nodes)
      for (const c of changes.getForNode(id)) {
        if (c.type === "select") next[c.selected ? "add" : "delete"](id)
        if (c.type !== "position" || !c.position) continue
        moved[id] = c.position
        if (!c.dragging) isOver = true
      }
    return { next, moved, isOver }
  }
  const onNodesChange = (changes: NodeChangeset<FlowNode>) => {
    const { next, moved, isOver } = read(changes)
    if (next.size !== selected.length || selected.some((id) => !next.has(id)))
      setSelected([...next])
    const places = Object.entries(moved)
    if (places.length === 0) return
    const held: Boxes = {}
    const hold = (id: string, x: number, y: number) => {
      const box = glide.boxOf(id)
      if (box) held[id] = { ...box, x, y }
    }
    for (const place of places) {
      const [id, { x, y }] = place
      // The steps of a group go with it.
      const from = glide.boxOf(id)
      for (const inside of workflow.groups.find((g) => g.id === id)?.steps ??
        []) {
        const box = glide.boxOf(inside)
        if (from && box) hold(inside, box.x + x - from.x, box.y + y - from.y)
      }
      hold(id, x, y)
    }
    const release = glide.hold(held)
    // Moves made with the arrows are undone together.
    if (isOver)
      void drop(moved, `move ${Object.keys(moved).join(" ")}`, release)
  }
  /** The group that a step would join, or stay in. */
  const groupUnder = (id: string) => {
    const box = glide.boxOf(id)
    if (!box) return
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    return workflow.groups.findLast((g) => {
      const frame = glide.boxOf(g.id)
      return (
        frame &&
        x > frame.x &&
        x < frame.x + frame.width &&
        y > frame.y &&
        y < frame.y + frame.height
      )
    })?.id
  }
  const onNodeDrag = (_: unknown, node: FlowNode) =>
    setOver(node.type === "step" ? groupUnder(node.id) : undefined)
  return { onNodesChange, onNodeDrag }
}
