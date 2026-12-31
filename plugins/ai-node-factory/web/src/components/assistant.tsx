import {
  ArrowUpRight,
  Hand,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  Undo2,
  X,
} from "lucide-react"
import { useDeferredValue, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Changed,
  Waiting,
  type Conversation,
  type Message,
} from "@/gen/factory/v1/conversation_pb"
import type { Step, Workflow } from "@/gen/factory/v1/workflow_pb"
import type { Editor } from "@/lib/editor"
import { useWidth } from "@/lib/session"
import { cn } from "@/lib/utils"
import { Composer } from "./composer"
import { Mine } from "./conversation"
import { Copyable } from "./copy"
import { Actions } from "./frame"
import { Moving } from "./motion"
import { Resizer } from "./resizer"
import { Words } from "./prose"
import { UNDO } from "./workflows"

type Props = {
  editor: Editor
  workflow: Workflow
  conversation: Conversation
  /** The only step selected, which the message is then about. */
  about?: Step
  onShow: (step: string) => void
}

const signs = {
  [Changed.UNSPECIFIED]: {
    icon: Hand,
    label: "Left as you changed it",
    tint: "text-you",
  },
  [Changed.ADDED]: { icon: Plus, label: "Added", tint: "text-done" },
  [Changed.SET]: { icon: Pencil, label: "Changed", tint: "text-work" },
  [Changed.REMOVED]: {
    icon: Minus,
    label: "Removed",
    tint: "text-muted-foreground",
  },
}

function Changes({
  message: { changes, commands },
  workflow,
  onShow,
}: { message: Message } & Pick<Props, "workflow" | "onShow">) {
  if (changes.length + commands.length === 0) return null
  return (
    <ul
      aria-label="What changed"
      className="mt-1.5 overflow-hidden rounded-lg border"
    >
      {changes.map((c) => {
        const { icon: Icon, label, tint } = signs[c.changed]
        // Without a step, it is about the settings of the workflow.
        const isThere =
          !c.step ||
          [...workflow.steps, ...workflow.groups].some((s) => s.id === c.step)
        return (
          <li key={c.step}>
            <button
              disabled={!isThere}
              onClick={() => onShow(c.step)}
              className="group flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] leading-5 transition-colors outline-none enabled:cursor-pointer enabled:hover:bg-accent enabled:focus-visible:bg-accent"
            >
              <Icon className={cn("size-3.5 shrink-0", tint)} />
              <span className="sr-only">{label}</span>
              <span
                className={cn(
                  "min-w-0 flex-1 truncate transition-colors",
                  !isThere && "text-muted-foreground line-through"
                )}
              >
                {c.name || "Untitled"}
              </span>
              {c.changed === Changed.UNSPECIFIED && (
                <span
                  aria-hidden
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {label}
                </span>
              )}
              {isThere && (
                <ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              )}
            </button>
          </li>
        )
      })}
      {commands.map((command) => (
        <li
          key={command}
          className="flex items-start gap-2 px-2.5 py-1.5 text-xs leading-5"
        >
          <Terminal className="mt-0.75 size-3.5 shrink-0 text-you" />
          <span className="sr-only">Command to accept before it runs</span>
          <code className="min-w-0 wrap-anywhere">{command}</code>
        </li>
      ))}
    </ul>
  )
}

function Said({
  message,
  onUndo,
  ...props
}: {
  message: Message
  /** Undoes all its changes, while nothing else changed. */
  onUndo?: () => void
} & Pick<Props, "workflow" | "onShow">) {
  if (!message.answer)
    return (
      <div>
        <Mine text={message.text} />
        {message.stepName && (
          <p className="pt-0.5 text-right text-[11px] text-muted-foreground">
            About {message.stepName}
          </p>
        )}
      </div>
    )
  return (
    <div className="animate-in duration-300 fade-in slide-in-from-bottom-1">
      <Copyable what="message" text={message.text}>
        <Words text={message.text} className="pr-8 text-[13px] leading-5" />
      </Copyable>
      <Changes message={message} {...props} />
      {onUndo && (
        <Actions>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 -ml-2 animate-in text-muted-foreground duration-200 fade-in"
            onClick={onUndo}
          >
            <Undo2 />
            Undo these changes
          </Button>
        </Actions>
      )}
    </div>
  )
}

const texts: Partial<Record<Waiting, string>> = {
  [Waiting.WORKING]: "Working on the steps",
  [Waiting.AFTER_STEP]:
    "A run is in progress. Claude answers after its current step.",
  [Waiting.NOT_LISTENING]:
    "Claude is not listening. It gets your message once you type /ai-node-factory:start in its session.",
  [Waiting.NOT_ANSWERED]: "Claude stopped before answering.",
  [Waiting.STOPPED]: "You stopped Claude. The workflow is unchanged.",
}
const over = [Waiting.NOT_ANSWERED, Waiting.STOPPED]
/** A message waits for its answer: Claude can be stopped. */
const isAnswering = (waiting: Waiting) =>
  waiting !== Waiting.UNSPECIFIED && !over.includes(waiting)

function State({ waiting, editor }: { waiting: Waiting; editor: Editor }) {
  return (
    <div role="status">
      {texts[waiting] && (
        <div
          key={waiting}
          className="flex animate-in items-center gap-3 text-[13px] leading-5 text-muted-foreground duration-300 fade-in"
        >
          <p
            className={cn(
              "flex-1",
              waiting === Waiting.WORKING && "animate-pulse text-work"
            )}
          >
            {texts[waiting]}
          </p>
          {isAnswering(waiting) && (
            <Actions>
              <Button
                variant="outline"
                size="sm"
                className="hover:bg-destructive/10 hover:text-destructive"
                onClick={() => void editor.stopAnswer()}
              >
                <Square />
                Stop
              </Button>
            </Actions>
          )}
        </div>
      )}
      {over.includes(waiting) && (
        <Actions>
          <Button
            variant="outline"
            size="sm"
            className="mt-2 animate-in duration-300 fade-in"
            onClick={() => void editor.sendAgain()}
          >
            <RotateCcw />
            Send again
          </Button>
        </Actions>
      )}
    </div>
  )
}

const Suggestions = ({
  all,
  onPick,
}: {
  all: string[]
  onPick: (text: string) => void
}) => (
  <Actions>
    <ul
      aria-label="Suggestions"
      className="flex animate-in flex-wrap gap-1.5 duration-300 fade-in"
    >
      {all.map((text) => (
        <li key={text} className="animate-in duration-300 fade-in">
          <button
            onClick={() => onPick(text)}
            className="cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-xs leading-4.5 text-muted-foreground transition-colors outline-none hover:border-muted-foreground/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {text}
          </button>
        </li>
      ))}
    </ul>
  </Actions>
)

/** What the last clear removed, while it can be brought back. */
type Cleared = { count: number; at: number }

function ClearedBand({ count, onUndo }: { count: number; onUndo: () => void }) {
  return (
    <div
      role="status"
      className="relative mx-3 mb-2 flex shrink-0 items-center justify-between gap-3 overflow-hidden rounded-lg bg-secondary py-1.5 pr-1.5 pl-3 text-[13px]"
    >
      <p>
        {count} {count === 1 ? "message" : "messages"} cleared
      </p>
      <Actions>
        <Button variant="ghost" size="sm" onClick={onUndo}>
          Undo
        </Button>
      </Actions>
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left animate-[drain_linear_forwards] bg-muted-foreground/50 motion-reduce:hidden"
        style={{ animationDuration: `${UNDO}ms` }}
      />
    </div>
  )
}

/** Everything said about this workflow, and what to say next. */
function Discussion({
  editor,
  workflow,
  conversation,
  about,
  onShow,
  cleared,
  onRestore,
}: Props & { cleared?: Cleared; onRestore: (offer: Cleared) => void }) {
  // Deferred, so that the band comes and leaves with a movement.
  const band = useDeferredValue(cleared)
  const { messages, waiting, suggestions, canUndo } = conversation
  // Only emptying is deferred, for the messages to leave with a movement: a new one does not wait.
  const leaving = useDeferredValue(messages)
  const said = messages.length > 0 ? messages : leaving
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" })
  }, [said.length, waiting])
  return (
    <>
      {/* The log stays, for a screen reader to announce the first message. */}
      <div
        role="log"
        aria-label="What was said"
        className="flex min-h-0 flex-1 flex-col"
      >
        {/* The whole scrolled area leaves on a clear: a movement of the messages alone would spill over the panel. */}
        <Moving key={said.length > 0 ? "said" : "empty"}>
          <div
            tabIndex={0}
            className="min-h-0 flex-1 [scrollbar-width:thin] space-y-4 overflow-y-auto p-4"
          >
            {said.length === 0 && (
              <div className="animate-in duration-300 fade-in">
                <h3 className="text-base font-semibold text-balance">
                  Describe how you want to work
                </h3>
                <p className="pt-1 text-[13px] leading-5 text-muted-foreground">
                  Claude draws the steps on the canvas. You can edit them, and
                  keep talking to improve them.
                </p>
              </div>
            )}
            {said.length > 0 && (
              <div className="space-y-4">
                {said.map((m, i) => (
                  <Said
                    key={m.id}
                    message={m}
                    workflow={workflow}
                    onShow={onShow}
                    onUndo={
                      canUndo && i === said.length - 1
                        ? () => void editor.undo()
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
            <State waiting={waiting} editor={editor} />
            {waiting === Waiting.UNSPECIFIED && (
              <Suggestions
                all={suggestions}
                onPick={(text) => void editor.tell(text)}
              />
            )}
            <div ref={end} />
          </div>
        </Moving>
      </div>
      {about && (
        <p className="animate-in truncate px-4 pb-1.5 text-xs text-muted-foreground duration-200 fade-in">
          About{" "}
          <span className="text-foreground">{about.name || "Untitled"}</span>
        </p>
      )}
      {band && (
        <Moving key={band.at}>
          <ClearedBand count={band.count} onUndo={() => onRestore(band)} />
        </Moving>
      )}
      <Composer
        label="Message to Claude"
        placeholder={
          about ? "Change this step, or add one after it" : "Describe a change"
        }
        onSend={(text) => editor.tell(text, about?.id)}
      />
    </>
  )
}

/** A column on the left, as during a run. It slides like the sidebar. */
export function Assistant({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  const size = useWidth("conversation", 400, 300)
  const { editor, conversation } = props
  // Kept here, and the panel is mounted for one workflow: leaving it forgets the offer.
  const [cleared, setCleared] = useState<Cleared>()
  useEffect(() => {
    if (!cleared) return
    const end = setTimeout(() => setCleared(undefined), UNDO)
    return () => clearTimeout(end)
  }, [cleared])
  const panel = useRef<HTMLElement>(null)
  // The button used goes away: the keyboard goes on in the message box. Moved at once, since React would put it back
  // after a commit that waits for a view transition.
  const write = () => panel.current?.querySelector("textarea")?.focus()
  const clear = async () => {
    write()
    const done = await editor.clearConversation()
    if (done?.cleared) setCleared({ count: done.cleared, at: Date.now() })
  }
  const restore = async (offer: Cleared) => {
    write()
    if (await editor.restoreConversation()) return setCleared(undefined)
    // It failed: offered for as long again, even if it ran out meanwhile.
    setCleared((last) => ({ ...(last ?? offer), at: Date.now() }))
  }
  return (
    <div className="group/talk relative shrink-0 max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30">
      <div
        inert={!open}
        style={{ width: open ? size.width : 0 }}
        className={cn(
          "h-full max-w-dvw overflow-clip transition-[width] duration-350 ease-[cubic-bezier(0.16,1,0.3,1)] group-has-[[role=separator]:active]/talk:transition-none",
          open && "max-lg:shadow-2xl"
        )}
      >
        <aside
          ref={panel}
          aria-label="Build with Claude"
          style={{ width: size.width }}
          className={cn(
            "flex h-full max-w-dvw flex-col border-r bg-background transition-[opacity,translate] duration-350 ease-[cubic-bezier(0.16,1,0.3,1)]",
            !open && "-translate-x-10 opacity-0"
          )}
        >
          <header className="flex h-11 shrink-0 items-center justify-between border-b pr-2 pl-4">
            <h2 className="text-sm font-medium">Build with Claude</h2>
            <div className="flex items-center gap-1">
              <Actions>
                {/* Hidden rather than removed, to fade both ways: a view transition would hold the page back. */}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "text-muted-foreground hover:bg-destructive/10 hover:text-destructive",
                    conversation.messages.length === 0 && "invisible opacity-0"
                  )}
                  aria-label="Clear the conversation"
                  title="Clear the conversation"
                  disabled={!conversation.canClear}
                  onClick={() => void clear()}
                >
                  <Trash2 />
                </Button>
              </Actions>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close the conversation"
                onClick={onClose}
              >
                <X />
              </Button>
            </div>
          </header>
          <Discussion
            {...props}
            cleared={cleared}
            onRestore={(offer) => void restore(offer)}
          />
        </aside>
      </div>
      {open && (
        <Resizer label="Width of the conversation" edge="right" size={size} />
      )}
    </div>
  )
}
