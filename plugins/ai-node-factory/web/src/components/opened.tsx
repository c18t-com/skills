import { useEffect, useState } from "react"
import {
  Action_Kind as Kind,
  Action_Outcome as Outcome,
  type Action,
  type Run,
} from "@/gen/factory/v1/run_pb"
import type {
  ReadActionResponse,
  ReadDocumentResponse,
} from "@/gen/factory/v1/run_service_pb"
import { go } from "@/lib/address"
import { runs, send } from "@/lib/server"
import { CopyButton } from "./copy"
import { DocumentView } from "./document-view"
import { FileFrame } from "./file-frame"
import { ChangedLines } from "./flow/activity"

type Opened =
  | { path: string; version: number; read: ReadDocumentResponse }
  | {
      action: Action
      shown: ReadActionResponse["shown"]
      Code: typeof import("./code").Code
    }

async function readAction(run: string, action: Action): Promise<Opened> {
  const [read, { Code, prepare }] = await Promise.all([
    send(runs.readAction({ id: run, action: action.id })),
    import("./code"),
  ])
  await prepare(action.target)
  const shown = read?.shown ?? {
    case: "nothing",
    value: "This file could not be read.",
  }
  return { action, shown, Code }
}

async function readDocument(
  run: string,
  path: string,
  version: number
): Promise<Opened | undefined> {
  const read = await send(runs.readDocument({ id: run, path, version }))
  return read && { path, version, read }
}

/** What may have changed a file since: the edits of this file and the commands that are over. */
const changesOf = (run: Run | undefined, file: string) =>
  run?.visits
    .flatMap((v) => v.actions)
    .filter(
      (a) =>
        a.outcome !== Outcome.UNSPECIFIED &&
        (a.kind === Kind.COMMAND || (a.kind === Kind.EDIT && a.target === file))
    ).length

/** Whether it shows the same thing: a long file is not drawn again for nothing. */
const isSame = (a: Opened | undefined, b: Opened | undefined) =>
  a &&
  b &&
  "action" in a &&
  "action" in b &&
  a.action === b.action &&
  a.shown.value === b.shown.value

/** What is open in place of the map. It stays there until the next one is ready to be shown. */
export function useOpened(run: Run | undefined, file = "", action = "") {
  const [opened, setOpened] = useState<Opened>()
  const isOpen = file !== "" || action !== ""
  if (!isOpen && opened) setOpened(undefined)
  const document = run?.documents.find((d) => d.path === file)
  const did = run?.visits
    .flatMap((v) => v.actions)
    .find((a) => a.id === action && a.opens)
  const id = run?.id
  const last = document?.versions.length
  const changes = did && changesOf(run, did.target)
  useEffect(() => {
    let left = false
    const reading =
      id && did
        ? readAction(id, did)
        : id && last
          ? readDocument(id, file, last)
          : undefined
    void reading?.then(
      (next) =>
        !left && setOpened((before) => (isSame(before, next) ? before : next))
    )
    return () => {
      left = true
    }
  }, [id, did, file, last, changes])
  // Listens before the file is there: Escape must work while it comes in.
  useEffect(() => {
    if (!id || !isOpen) return
    const onKey = (e: KeyboardEvent) => {
      // It closes a panel of the status bar first.
      const panel = window.document.querySelector(":popover-open")
      if (e.key === "Escape" && !e.defaultPrevented && !panel)
        go({ name: "run", id })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [id, isOpen])
  return isOpen ? opened : undefined
}

export function OpenedView({
  run,
  opened,
  isOurs,
}: {
  run: Run
  opened: Opened
  isOurs: boolean
}) {
  if ("action" in opened) {
    const { action, shown, Code } = opened
    const isDiff = shown.case === "changes"
    return (
      <FileFrame
        run={run.id}
        path={action.target}
        shown={action.id}
        about={
          <span className="truncate text-xs text-muted-foreground">
            {action.target.split("/").slice(0, -1).join("/")}
          </span>
        }
        tools={
          <>
            <span className="px-2 text-xs text-muted-foreground">
              {isDiff ? (
                <ChangedLines actions={[action]} />
              ) : (
                (shown.case === "file" || shown.case === "image") &&
                "As it is now"
              )}
            </span>
            {shown.case === "file" && (
              <CopyButton what="file" text={shown.value} />
            )}
          </>
        }
      >
        {shown.case === "file" || isDiff ? (
          <Code path={action.target} text={shown.value} changes={isDiff} />
        ) : shown.case === "image" ? (
          <img
            alt={action.target}
            src={shown.value}
            className="mx-auto h-full max-w-full object-contain p-8"
          />
        ) : (
          <p className="p-6 text-sm text-muted-foreground">{shown.value}</p>
        )}
      </FileFrame>
    )
  }
  const document = run.documents.find((d) => d.path === opened.path)
  if (!document) return null
  return (
    <DocumentView
      key={document.path}
      run={run.id}
      document={document}
      first={opened}
      onRevise={
        isOurs && !run.endedAt
          ? (text) =>
              send(
                runs.reviseDocument({ id: run.id, path: document.path, text })
              )
          : undefined
      }
    />
  )
}
