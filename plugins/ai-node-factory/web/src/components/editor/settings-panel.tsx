import { useEffect, useState, type ComponentProps } from "react"
import type { Step } from "@/gen/factory/v1/workflow_pb"
import type { WatchWorkflowResponse } from "@/gen/factory/v1/workflow_service_pb"
import { Settings, WorkflowSettings } from "../settings"

const LEAVING = 200

/** Keeps the settings on screen while they go away. */
export function SettingsPanel({
  of,
  uses,
  ...props
}: Omit<ComponentProps<typeof Settings>, "step" | "uses" | "isLeaving"> & {
  of: Step | "workflow" | undefined
  uses: WatchWorkflowResponse["uses"]
}) {
  const [last, setLast] = useState(of)
  if (of && of !== last) setLast(of)
  useEffect(() => {
    if (of) return
    const timer = setTimeout(() => setLast(undefined), LEAVING)
    return () => clearTimeout(timer)
  }, [of])
  const shown = of ?? last
  if (!shown) return null
  if (shown === "workflow")
    return <WorkflowSettings isLeaving={!of} {...props} />
  return (
    <Settings
      key={shown.id}
      step={shown}
      uses={uses[shown.id]}
      isLeaving={!of}
      {...props}
    />
  )
}
