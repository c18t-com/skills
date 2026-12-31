import { useReactFlow } from "@xyflow/react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FocusEvent,
  type RefObject,
} from "react"
import { Changed } from "@/gen/factory/v1/conversation_pb"
import type { Workflow } from "@/gen/factory/v1/workflow_pb"
import type { WatchWorkflowResponse } from "@/gen/factory/v1/workflow_service_pb"
import type { Editor } from "@/lib/editor"
import { underWay } from "@/lib/under-way"
import type { Boxes, FlowLink, FlowNode } from "../flow/graph"
import { useSettingsWidth } from "../settings"
import { isSmall, isStill } from "./places"

/** What the canvas shows: brings into view the steps that the developer looks for, and those that Claude adds. */
export function useView({
  editor,
  workflow,
  view: { drawing, conversation },
  area,
  onShow,
}: {
  editor: Editor
  workflow: Workflow
  view: WatchWorkflowResponse
  area: RefObject<HTMLDivElement | null>
  onShow: (step: string) => void
}) {
  const flow = useReactFlow<FlowNode, FlowLink>()
  const settings = useSettingsWidth()
  const [going, setGoing] = useState<{ step: string }>()
  const gone = useRef<typeof going>(undefined)
  const last = conversation?.messages.at(-1)
  const brought = (last?.changes ?? [])
    .filter((c) => c.changed === Changed.ADDED)
    .map((c) => c.step)

  /** Brings a step into the part of the canvas that no panel covers. */
  const show = (id: string) => {
    const folded = workflow.groups.find((g) => g.folded && g.steps.includes(id))
    if (folded)
      void editor.edit({
        case: "setGroup",
        value: { id: folded.id, folded: false },
      })
    onShow(id)
    setGoing({ step: id })
  }
  // Once its group is open.
  const target =
    going &&
    (drawing?.cards[going.step]?.box ??
      workflow.groups.find((g) => g.id === going.step)?.box)
  const goTo = useEffectEvent(({ x, y, width, height }: Boxes[string]) => {
    if (!area.current || gone.current === going) return
    gone.current = going
    const covered = isSmall() ? settings.width : 0
    const free = area.current.clientWidth - covered
    const zoom = Math.min(1, (free - 48) / width)
    void underWay(
      flow.setViewport(
        {
          x: free / 2 - (x + width / 2) * zoom,
          y: area.current.clientHeight / 2 - (y + height / 2) * zoom,
          zoom,
        },
        {
          duration: isStill() ? 0 : 400,
        }
      )
    )
  })
  useEffect(() => {
    if (target) goTo(target)
  }, [target, going])

  // What Claude has just added comes into view.
  const seen = useRef(last?.id)
  const isHere = brought.every((id) => drawing?.cards[id])
  const showBrought = useEffectEvent(() => {
    if (last?.id === seen.current) return
    seen.current = last?.id
    if (brought.length > 0)
      void underWay(
        flow.fitView({
          nodes: brought.map((id) => ({ id })),
          duration: isStill() ? 0 : 500,
          maxZoom: 0.9,
        })
      )
  })
  useEffect(() => {
    if (isHere) showBrought()
  }, [last?.id, isHere])

  const openOnStart = () => {
    const start = workflow.steps.find((s) => s.kind.case === "start")
    const box = start && drawing?.cards[start.id]?.box
    if (!box || !area.current) return
    const { clientWidth, clientHeight } = area.current
    const zoom = 0.8
    void flow.setViewport({
      x: clientWidth / 2 - (box.x + box.width / 2) * zoom,
      y: Math.min(48, clientHeight / 4) - box.y * zoom,
      zoom,
    })
  }
  // The zoom from before the glide to a link that is under way.
  const gliding = useRef<number>(undefined)
  // The library brings a step focused with the keyboard into view, but not a link.
  const showLink = ({ target, currentTarget }: FocusEvent) => {
    if (!target.matches(".react-flow__edge:focus-visible")) return
    const link = flow.getEdge(target.getAttribute("data-id") ?? "")
    const at = target.getBoundingClientRect()
    const canvas = currentTarget.getBoundingClientRect()
    const isWhole =
      at.top >= canvas.top &&
      at.bottom <= canvas.bottom &&
      at.left >= canvas.left &&
      at.right <= canvas.right
    // During a glide, a link that looks in view may be about to leave it.
    if (!link || (isWhole && gliding.current === undefined)) return
    gliding.current = gliding.current ?? flow.getZoom()
    void underWay(
      flow.fitView({
        nodes: [{ id: link.source }, { id: link.target }],
        maxZoom: gliding.current,
        duration: isStill() ? 0 : 400,
      })
    ).then(() => (gliding.current = undefined))
  }
  return { brought, show, openOnStart, showLink }
}
