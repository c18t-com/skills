import { create } from "@bufbuild/protobuf"
import {
  Copy,
  MoreHorizontal,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react"
import { useState, type ComponentProps, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  ClaudeStepSchema,
  type ClaudeStep,
  type Step,
  type Workflow,
} from "@/gen/factory/v1/workflow_pb"
import { newGesture, type Editor } from "@/lib/editor"
import { useWidth } from "@/lib/session"
import { lookOf } from "@/lib/steps"
import { cn } from "@/lib/utils"
import { Group, Text } from "./fields"
import { Resizer } from "./resizer"
import {
  Work,
  Permissions,
  Claude,
  Skills,
  type SettingsProps,
} from "./settings/claude"
import {
  Paths,
  Judgement,
  Commands,
  Failure,
  Display,
  Answer,
  Request,
  Result,
  Other,
} from "./settings/kinds"
import { Here, type Props } from "./settings/parts"

type View = readonly [title: string, content: ReactNode]

/** The tabs of a step, by its kind. */
function views(
  { kind }: Step,
  follows: Pick<SettingsProps, "workflow" | "uses">,
  save: (kind: Step["kind"], isTyping: boolean) => void
): View[] {
  const props = <C, T extends object>(of: { case: C; value: T }): Props<T> => {
    const set = (isTyping: boolean) => (d: Partial<T>) =>
      save(
        { ...of, value: { ...of.value, ...d } } as unknown as Step["kind"],
        isTyping
      )
    return { value: of.value, change: set(true), pick: set(false) }
  }
  switch (kind.case) {
    case "start":
      return [["Request", <Request {...props(kind)} />]]
    case "claude":
      return [
        ["Work", <Work {...props(kind)} />],
        ["Permissions", <Permissions {...props(kind)} {...follows} />],
        [
          "Claude",
          <>
            <Claude {...props(kind)} {...follows} />
            <Skills {...props(kind)} {...follows} />
          </>,
        ],
      ]
    case "intersection":
      return [
        ["Paths", <Paths {...props(kind)} />],
        ["Judgement", <Judgement {...props(kind)} />],
      ]
    case "check":
      return [
        ["Commands", <Commands {...props(kind)} />],
        ["On failure", <Failure {...props(kind)} />],
      ]
    case "approval":
      return [
        ["Display", <Display {...props(kind)} />],
        ["Answer", <Answer {...props(kind)} />],
      ]
    case "runWorkflow":
      return [["Start", <Other {...props(kind)} />]]
    case "end":
      return [["Result", <Result {...props(kind)} />]]
    default:
      return []
  }
}

export const useSettingsWidth = () => useWidth("settings", 340, 280)

/** Beside the canvas, or over it on a small screen. */
function Side({
  isLeaving,
  onType,
  children,
  ...props
}: ComponentProps<"aside"> & {
  isLeaving: boolean
  /** A field is entered: what is typed there is undone together. */
  onType: (gesture: string) => void
}) {
  const size = useSettingsWidth()
  return (
    <aside
      style={{ width: size.width }}
      inert={isLeaving}
      className={cn(
        "relative z-20 flex max-w-[calc(100vw-3rem)] shrink-0 animate-in flex-col border-l bg-background duration-300 ease-out fade-in slide-in-from-right-3 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:shadow-2xl",
        isLeaving &&
          "animate-out duration-200 fill-mode-forwards fade-out slide-out-to-right-3"
      )}
      onFocus={(e) =>
        e.target.matches("input,textarea") && onType(newGesture())
      }
      {...props}
    >
      <Resizer label="Width of the settings" edge="left" size={size} />
      {children}
    </aside>
  )
}

const CloseButton = ({ onClick }: { onClick: () => void }) => (
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label="Close settings"
    onClick={onClick}
  >
    <X />
  </Button>
)

/** What every Claude step of the workflow follows. */
export function WorkflowSettings({
  editor,
  workflow,
  isLeaving,
  onClose,
}: {
  editor: Editor
  workflow: Workflow
  isLeaving: boolean
  onClose: () => void
}) {
  const [gesture, setGesture] = useState("")
  const value = workflow.settings ?? create(ClaudeStepSchema)
  const set = (gesture: string) => (d: Partial<ClaudeStep>) =>
    void editor.setSettings({ ...value, ...d }, gesture)
  const props = { value, change: set(gesture), pick: set("") }
  return (
    <Side
      aria-label="Workflow settings"
      isLeaving={isLeaving}
      onType={setGesture}
    >
      <header className="flex items-center gap-3 border-b px-4 pt-4 pb-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">
          <SlidersHorizontal className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-6 font-semibold">
            Workflow settings
          </h2>
          <p className="text-xs text-muted-foreground">
            Followed by every Claude step
          </p>
        </div>
        <div className="flex self-start">
          <CloseButton onClick={onClose} />
        </div>
      </header>
      <div className="flex-1 [scrollbar-width:thin] space-y-6 overflow-y-auto p-4">
        <Claude {...props} />
        <Permissions {...props} />
        <Skills {...props} />
      </div>
    </Side>
  )
}

/** The settings of a step. */
export function Settings({
  editor,
  workflow,
  step,
  uses,
  problems,
  isLeaving,
  onDuplicate,
  onDelete,
  onClose,
}: {
  editor: Editor
  workflow: Workflow
  step: Step
  /** What a Claude step uses, once it follows the workflow. */
  uses?: ClaudeStep
  problems: string[]
  isLeaving: boolean
  onDuplicate: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const [gesture, setGesture] = useState("")
  const { icon: Icon, label, tint } = lookOf(step)
  const all: View[] = [
    ...views(
      step,
      { workflow: workflow.settings ?? create(ClaudeStepSchema), uses },
      (kind, isTyping) =>
        void editor.setStep({ ...step, kind }, isTyping ? gesture : "")
    ),
    [
      "Note",
      <Group hint="For the people who read this workflow. Claude does not see it.">
        <Text
          label="Note"
          className="min-h-28"
          value={step.note}
          placeholder="Why this step exists"
          onChange={(e) =>
            void editor.setStep({ ...step, note: e.target.value }, gesture)
          }
        />
      </Group>,
    ],
  ]
  return (
    <Side
      aria-label={`Settings of ${step.name}`}
      isLeaving={isLeaving}
      onType={setGesture}
    >
      <Here
        value={{
          step,
          workflow,
          link: (output, to) => void editor.link(step.id, output, to),
        }}
      >
        <Tabs defaultValue={all[0]?.[0]} className="min-h-0 flex-1 gap-0">
          <header className="flex items-center gap-3 px-4 pt-4 pb-3">
            <span
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-xl",
                tint
              )}
            >
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <input
                aria-label={
                  step.kind.case === "intersection"
                    ? "Question to settle"
                    : "Name"
                }
                value={step.name}
                placeholder="Untitled"
                onChange={(e) =>
                  void editor.setStep(
                    { ...step, name: e.target.value },
                    gesture
                  )
                }
                className="-ml-1.5 w-full truncate rounded-md bg-transparent px-1.5 text-base leading-6 font-semibold outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="text-xs text-muted-foreground">{label}</p>
            </div>
            <div className="flex self-start">
              {step.kind.case !== "start" && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Step actions"
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={onDuplicate}>
                      <Copy />
                      Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                      <Trash2 />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <CloseButton onClick={onClose} />
            </div>
          </header>
          <TabsList
            variant="line"
            className="w-full shrink-0 justify-start gap-4 border-b px-4 group-data-horizontal/tabs:h-10"
          >
            {all.map(([title]) => (
              <TabsTrigger
                key={title}
                value={title}
                className="h-full flex-none px-0 group-data-horizontal/tabs:after:bottom-[-4px]"
              >
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="flex-1 [scrollbar-width:thin] overflow-y-auto">
            {problems.length > 0 && (
              <ul className="mx-4 mt-4 animate-in space-y-1.5 rounded-xl bg-you/10 px-3 py-2.5 text-sm duration-200 fade-in">
                {problems.map((text) => (
                  <li key={text} className="flex gap-2">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-you" />
                    {text}
                  </li>
                ))}
              </ul>
            )}
            {all.map(([title, content]) => (
              <TabsContent
                key={title}
                value={title}
                className="animate-in space-y-6 p-4 duration-200 fade-in"
              >
                {content}
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </Here>
    </Side>
  )
}
