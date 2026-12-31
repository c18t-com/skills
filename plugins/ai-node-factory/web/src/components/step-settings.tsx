import {
  CommandRule,
  Doubt,
  FileRule,
  type Command,
  type Step,
} from "@/gen/factory/v1/workflow_pb"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import {
  COMMANDS,
  EFFORTS,
  FILES,
  MEMORIES,
  MODELS,
  QUESTIONS,
} from "./settings/claude"
import {
  AFTER,
  CLAUDE_GETS,
  DOUBTS,
  ORDERS,
  SHOWN,
  SOURCES,
  SURE,
} from "./settings/kinds"

type Part = {
  title: string
  /** Nothing is shown for a part that is empty. */
  text?: string
  list?: string[]
  rows?: (readonly [label: string, value: string])[]
  mono?: boolean
}

/** The usual choice comes first. */
const named = <T,>(
  options: readonly (readonly [T, string])[],
  value: T | undefined
) => (options.find(([v]) => v === value) ?? options[0])?.[1] ?? ""

const chosen = <T,>(options: readonly (readonly [T, string])[], values: T[]) =>
  options.filter(([v]) => values.includes(v)).map(([, text]) => text)

const about = (c: Command) =>
  [
    c.name ? `${c.name}: ${c.run}` : c.run,
    c.folder && `in ${c.folder}`,
    c.minutes > 0 && `${c.minutes} min at most`,
    c.mayFail && "may fail",
  ]
    .filter(Boolean)
    .join(", ")

function partsOf({ kind }: Step, other: string | undefined): Part[] {
  switch (kind.case) {
    case "start":
      return [{ title: "Worth mentioning", list: kind.value.mentions }]
    case "claude": {
      const c = kind.value
      return [
        { title: "Instructions", text: c.instructions },
        { title: "File for you to read", text: c.document, mono: true },
        { title: "Done when", list: c.conditions },
        {
          title: "Permissions and model",
          rows: [
            ["Commands", named(COMMANDS, c.commands)],
            ["Files", named(FILES, c.files)],
            ["Questions", named(QUESTIONS, c.noQuestions)],
            ["Model", named(MODELS, c.model)],
            ["Effort", named(EFFORTS, c.effort)],
            ["Memory", named(MEMORIES, c.freshMemory)],
          ],
        },
        // As in the editor, only what the choices above use.
        {
          title: "Files it may change",
          list: c.files === FileRule.SOME ? c.paths : [],
          mono: true,
        },
        {
          title: "Commands always allowed",
          list: c.commands === CommandRule.UNSPECIFIED ? c.allowedCommands : [],
          mono: true,
        },
        { title: "Skills", list: c.skills, mono: true },
      ]
    }
    case "intersection": {
      const { paths, doubt, strict, fallback, looksAt, advice } = kind.value
      return [
        {
          title: "Paths",
          list: paths.map((p) => `${p.name}: ${p.condition}`),
        },
        {
          title: "Judgement",
          rows: [
            ["When unsure", named(DOUBTS, doubt)],
            ...(doubt === Doubt.ALWAYS_ASK
              ? []
              : [
                  ["Sure when", named(SURE, strict)] as const,
                  [
                    "If nothing fits",
                    paths.find((p) => p.id === fallback)?.name ??
                      "Treat as unsure",
                  ] as const,
                ]),
          ],
        },
        { title: "Claude looks at", list: chosen(SOURCES, looksAt) },
        { title: "Advice", text: advice },
      ]
    }
    case "check": {
      const { commands, order, attempts, goOnAnyway, fullOutput } = kind.value
      return [
        { title: "Commands", list: commands.map(about), mono: true },
        {
          title: "Rules",
          rows: [
            ["Run", named(ORDERS, order)],
            ["Attempts", String(attempts)],
            ["After the last one", named(AFTER, goOnAnyway)],
            ["Claude gets", named(CLAUDE_GETS, fullOutput)],
          ],
        },
      ]
    }
    case "approval": {
      const { message, shows, checklist, needsReason } = kind.value
      return [
        { title: "Message", text: message },
        { title: "Shown to you", list: chosen(SHOWN, shows) },
        { title: "Tick before approving", list: checklist },
        {
          title: "Answer",
          rows: [["Explain requested changes", needsReason ? "Yes" : "No"]],
        },
      ]
    }
    case "runWorkflow": {
      const { request, doNotWait } = kind.value
      return [
        {
          title: "Start",
          rows: [
            ["Workflow", other ?? "No longer there"],
            ["Wait for its result", doNotWait ? "No" : "Yes"],
          ],
        },
        { title: "Request", text: request || "The current request" },
      ]
    }
    case "end":
      return [{ title: "Final report", text: kind.value.report }]
    default:
      return []
  }
}

/** The settings of a step, as the run uses them. They are only read here. */
export function StepSettings({ step }: { step: Step }) {
  const target =
    step.kind.case === "runWorkflow" ? step.kind.value.workflowId : ""
  const other = useSession(
    (s) => s.now?.workflows.find((w) => w.preview?.id === target)?.preview?.name
  )
  const parts = [
    ...partsOf(step, other),
    { title: "Note", text: step.note },
  ].filter((p: Part) => p.text || p.list?.length || p.rows)
  return (
    <section
      aria-label={`Settings of ${step.name}`}
      className="mx-2 mt-1 mb-3 space-y-4 rounded-xl border bg-card p-3 text-[13px] leading-5"
    >
      {parts.length === 0 && (
        <p className="text-muted-foreground">Nothing is set.</p>
      )}
      {parts.map(({ title, text, list = [], rows = [], mono }: Part) => (
        <div key={title} className="space-y-1.5">
          <h4 className="font-medium">{title}</h4>
          {text && (
            <p
              className={cn(
                "wrap-anywhere whitespace-pre-wrap",
                mono && "font-mono text-xs"
              )}
            >
              {text}
            </p>
          )}
          {list.length > 0 && (
            <ul
              className={cn(
                "space-y-1 wrap-anywhere",
                mono ? "font-mono text-xs" : "list-disc pl-4.5"
              )}
            >
              {list.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <dl className="space-y-1.5 border-t pt-2">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </section>
  )
}
