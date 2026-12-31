import type { Drawing } from "@/gen/factory/v1/drawing_pb"
import type { Workflow } from "@/gen/factory/v1/workflow_pb"
import type { WatchWorkflowResponse } from "@/gen/factory/v1/workflow_service_pb"
import {
  groupNodes,
  links,
  stepNodes,
  type Boxes,
  type FlowLink,
  type FlowNode,
} from "../flow/graph"

/** The problems of a step, in the words of the server. */
export const problemsOf = (view: WatchWorkflowResponse, id: string) =>
  view.problems.filter((p) => p.stepId === id).map((p) => p.text)

/** The cards and the links as the canvas draws them. */
export function shownIn({
  workflow,
  view,
  drawing,
  boxes,
  selected,
  selectedLinks,
  hovered,
  over,
}: {
  workflow: Workflow
  view: WatchWorkflowResponse
  drawing: Drawing
  boxes: Boxes
  selected: string[]
  selectedLinks: string[]
  hovered: string | undefined
  /** The group that a step held by the hand would join. */
  over: string | undefined
}): { nodes: FlowNode[]; edges: FlowLink[] } {
  // A folded group stands for the steps inside.
  const withLinks = [
    ...selected,
    ...workflow.groups
      .filter((g) => g.folded && g.steps.some((id) => selected.includes(id)))
      .map((g) => g.id),
  ]
  return {
    nodes: [
      ...groupNodes(workflow, drawing, boxes, (g) => ({
        over: g.id === over,
      })),
      ...stepNodes(workflow, drawing, boxes, (s) => ({
        problems: problemsOf(view, s.id),
        uses: view.uses[s.id],
      })).map((n) => ({ ...n, selected: selected.includes(n.id) })),
    ],
    edges: links(drawing).map((l) => {
      const isSelected = selectedLinks.includes(l.id)
      const highlighted =
        withLinks.includes(l.source) || withLinks.includes(l.target)
      return {
        ...l,
        selected: isSelected,
        zIndex: l.id === hovered ? 2 : isSelected || highlighted ? 1 : 0,
        data: { ...l.data, highlighted },
      }
    }),
  }
}
