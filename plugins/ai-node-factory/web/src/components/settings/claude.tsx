import type { ComponentProps } from "react"
import {
  CommandRule,
  Effort,
  FileRule,
  Model,
  type ClaudeStep,
} from "@/gen/factory/v1/workflow_pb"
import { Choice, Entry, Followed, Group, Lines, Text } from "../fields"
import { Next, type Props } from "./parts"

export const Work = ({ value, change, pick }: Props<ClaudeStep>) => (
  <>
    <Group title="Instructions">
      <Text
        label="Instructions"
        className="min-h-28"
        value={value.instructions}
        placeholder="Describe the work, as you would to a colleague"
        onChange={(e) => change({ instructions: e.target.value })}
      />
    </Group>
    <Group
      title="File for you to read"
      hint="Claude writes it during this step and puts it forward for you."
    >
      <Entry
        label="File"
        className="w-52"
        value={value.document}
        placeholder="specs/checkout.md"
        onChange={(e) => change({ document: e.target.value })}
      />
    </Group>
    <Lines
      title="Done when"
      add="Add a condition"
      placeholder="Every new rule has a test"
      hint="Claude checks these before it moves on."
      values={value.conditions}
      onChange={(conditions) => change({ conditions })}
      onStep={(conditions) => pick({ conditions })}
    />
    <Next />
  </>
)

export const COMMANDS: [CommandRule, string][] = [
  [CommandRule.ASK, "Ask me each time"],
  [CommandRule.RUN, "Run without asking"],
  [CommandRule.REFUSE, "Never run any"],
]
export const FILES: [FileRule, string][] = [
  [FileRule.ANY, "Change any file"],
  [FileRule.SOME, "Change some files"],
  [FileRule.NONE, "Read only"],
]
export const QUESTIONS: [boolean, string][] = [
  [false, "May ask me"],
  [true, "Never asks"],
]
export const MODELS: [Model, string][] = [
  [Model.SESSION, "Same as session"],
  [Model.OPUS, "Opus"],
  [Model.SONNET, "Sonnet"],
  [Model.HAIKU, "Haiku"],
]
export const EFFORTS: [Effort, string][] = [
  [Effort.SESSION, "Same as session"],
  [Effort.LOW, "Low"],
  [Effort.MEDIUM, "Medium"],
  [Effort.HIGH, "High"],
]
export const MEMORIES: [boolean, string][] = [
  [false, "Whole conversation"],
  [true, "Last result only"],
]

/** A setting of a step, or of the workflow itself. */
function Setting<T extends number | boolean>({
  value,
  workflow,
  options,
  ...props
}: Omit<ComponentProps<typeof Followed<T>>, "workflow"> & {
  /** Nothing for the settings of the workflow itself. */
  workflow?: { value: T | undefined }
}) {
  if (workflow)
    return (
      <Followed
        value={value}
        workflow={workflow.value}
        options={options}
        {...props}
      />
    )
  return (
    <Choice
      value={value === undefined || value === 0 ? options[0]?.[0] : value}
      options={options}
      {...props}
    />
  )
}

export type SettingsProps = Props<ClaudeStep> & {
  /** What the step follows, and what it uses in the end. Nothing for the settings of the workflow itself. */
  workflow?: ClaudeStep
  uses?: ClaudeStep
}

export const Permissions = ({
  value,
  change,
  pick,
  workflow,
  uses = value,
}: SettingsProps) => (
  <>
    <Group
      title={workflow ? undefined : "Permissions"}
      hint={
        uses.noQuestions
          ? "Claude decides alone and says what it assumed."
          : undefined
      }
    >
      <Setting
        label="Commands"
        value={value.commands}
        workflow={workflow && { value: workflow.commands }}
        options={COMMANDS}
        onChange={(commands = CommandRule.UNSPECIFIED) => pick({ commands })}
      />
      <Setting
        label="Files"
        value={value.files}
        workflow={workflow && { value: workflow.files }}
        options={FILES}
        onChange={(files = FileRule.UNSPECIFIED) => pick({ files })}
      />
      <Setting
        label="Questions"
        value={value.noQuestions}
        workflow={workflow && { value: workflow.noQuestions }}
        options={QUESTIONS}
        onChange={(noQuestions) => pick({ noQuestions })}
      />
    </Group>
    {uses.commands === CommandRule.UNSPECIFIED && (
      <Lines
        title="Commands always allowed"
        add="Add a command"
        placeholder="npm test"
        mono
        values={value.allowedCommands}
        followed={workflow?.allowedCommands}
        onChange={(allowedCommands) => change({ allowedCommands })}
        onStep={(allowedCommands) => pick({ allowedCommands })}
      />
    )}
    {value.files === FileRule.SOME && (
      <Lines
        title="Files it may change"
        add="Add a file or folder"
        placeholder="src/checkout/**"
        mono
        values={value.paths}
        onChange={(paths) => change({ paths })}
        onStep={(paths) => pick({ paths })}
      />
    )}
  </>
)

export const Claude = ({
  value,
  pick,
  workflow,
  uses = value,
}: SettingsProps) => (
  <Group
    title={workflow ? undefined : "Claude"}
    hint={
      uses.freshMemory
        ? "Suits a review: Claude judges the work without the reasons that led to it."
        : undefined
    }
  >
    <Setting
      label="Model"
      value={value.model}
      workflow={workflow && { value: workflow.model }}
      options={MODELS}
      onChange={(model = Model.UNSPECIFIED) => pick({ model })}
    />
    <Setting
      label="Effort"
      value={value.effort}
      workflow={workflow && { value: workflow.effort }}
      options={EFFORTS}
      onChange={(effort = Effort.UNSPECIFIED) => pick({ effort })}
    />
    <Setting
      label="Memory"
      value={value.freshMemory}
      workflow={workflow && { value: workflow.freshMemory }}
      options={MEMORIES}
      onChange={(freshMemory) => pick({ freshMemory })}
    />
  </Group>
)

export const Skills = ({ value, change, pick, workflow }: SettingsProps) => (
  <Lines
    title="Skills"
    add="Add a skill"
    placeholder="tdd"
    mono
    values={value.skills}
    followed={workflow?.skills}
    onChange={(skills) => change({ skills })}
    onStep={(skills) => pick({ skills })}
  />
)
