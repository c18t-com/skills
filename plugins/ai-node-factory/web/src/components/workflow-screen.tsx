import { ReactFlowProvider } from "@xyflow/react"
import { useEffect, useState } from "react"
import { useStore } from "zustand"
import { Button } from "@/components/ui/button"
import { to } from "@/lib/address"
import { openWorkflow } from "@/lib/editor"
import { Canvas } from "./editor/canvas"
import { Obstacles } from "./flow/link"
import { Notice, TopBar } from "./frame"

export function WorkflowScreen({ id }: { id: string }) {
  const [editor] = useState(() => openWorkflow(id))
  useEffect(() => editor.follow(), [editor])
  const { view, workflow, gone } = useStore(editor.store)
  if (gone)
    return (
      <>
        <TopBar>
          <h1 className="text-sm font-medium">Workflow</h1>
        </TopBar>
        <Notice>
          <p>This workflow no longer exists.</p>
          <Button asChild variant="outline">
            <a {...to({ name: "workflows" })}>See the others</a>
          </Button>
        </Notice>
      </>
    )
  if (!view || !workflow)
    return (
      <TopBar>
        <h1 className="sr-only">Workflow</h1>
      </TopBar>
    )
  return (
    <ReactFlowProvider>
      <Obstacles>
        <Canvas editor={editor} workflow={workflow} view={view} />
      </Obstacles>
    </ReactFlowProvider>
  )
}
