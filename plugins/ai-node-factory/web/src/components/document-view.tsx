import { ChevronLeft, ChevronRight } from "lucide-react"
import { useEffect, useState, type ComponentProps } from "react"
import type { Components, ExtraProps } from "react-markdown"
import { Button } from "@/components/ui/button"
import type { Document } from "@/gen/factory/v1/run_pb"
import type { ReadDocumentResponse } from "@/gen/factory/v1/run_service_pb"
import { formatOf, imageType } from "@/lib/files"
import { runs, send } from "@/lib/server"
import { Composer } from "./composer"
import { CopyButton } from "./copy"
import { FileFrame } from "./file-frame"
import { Prose } from "./prose"

type Block = "p" | "li" | "h1" | "h2" | "h3" | "h4" | "tr" | "pre"

/** Markdown, with its new lines marked. */
function MarkedProse({ text, newLines }: { text: string; newLines: number[] }) {
  const fresh = new Set(newLines)
  const mark = (Tag: Block) =>
    function Marked({ node, ...props }: ComponentProps<Block> & ExtraProps) {
      const { start, end } = node?.position ?? {}
      const isNew =
        start && end
          ? Array.from(
              { length: end.line - start.line + 1 },
              (_, i) => start.line + i
            ).some((line) => fresh.has(line))
          : false
      const Any = Tag as "p"
      return (
        <Any
          {...(props as ComponentProps<"p">)}
          data-new={isNew || undefined}
        />
      )
    }
  const components: Components = {
    p: mark("p"),
    li: mark("li"),
    h1: mark("h1"),
    h2: mark("h2"),
    h3: mark("h3"),
    h4: mark("h4"),
    tr: mark("tr"),
    pre: mark("pre"),
  }
  return (
    <Prose
      text={text}
      className="prose-doc px-6 py-8"
      components={components}
    />
  )
}

function Lines({ text, newLines }: { text: string; newLines: number[] }) {
  const fresh = new Set(newLines)
  return (
    <pre className="p-6 font-mono text-[13px] leading-5.5 wrap-anywhere whitespace-pre-wrap">
      {text.split("\n").map((line, i) => (
        <span
          key={i}
          data-new={fresh.has(i + 1) || undefined}
          className="block min-h-5.5 data-new:bg-done/15"
        >
          {line}
        </span>
      ))}
    </pre>
  )
}

function Content({
  run,
  path,
  version,
  source,
  read,
}: {
  run: string
  path: string
  version: number
  source: boolean
  read: ReadDocumentResponse
}) {
  const format = formatOf(path)
  if (format === "image" && !source)
    return (
      <img
        alt={path}
        src={`data:${imageType(path)};base64,${btoa(Array.from(read.content, (b) => String.fromCharCode(b)).join(""))}`}
        className="mx-auto h-full max-w-full object-contain p-8"
      />
    )
  if (format === "html" && !source)
    // The page runs confined: it can reach neither this app nor the network.
    return (
      <iframe
        title={path}
        sandbox="allow-scripts"
        src={`/page-of-a-run?${new URLSearchParams({ run, path, version: String(version) })}`}
        className="size-full bg-white"
      />
    )
  const text = new TextDecoder().decode(read.content)
  return format === "markdown" && !source ? (
    <MarkedProse text={text} newLines={read.newLines} />
  ) : (
    <Lines text={text} newLines={read.newLines} />
  )
}

type Read = { version: number; read: ReadDocumentResponse }

/** Reads a version of a file, and shows it again only when it is another one. */
function useVersion(run: string, path: string, version: number, first: Read) {
  const [now, setNow] = useState(first)
  const isFirst = version === first.version
  useEffect(() => {
    if (isFirst) return
    let left = false
    void send(runs.readDocument({ id: run, path, version })).then(
      (read) => read && !left && setNow({ version, read })
    )
    return () => {
      left = true
    }
  }, [run, path, version, isFirst])
  return isFirst ? first : now
}

export function DocumentView({
  run,
  document: d,
  first,
  onRevise,
}: {
  run: string
  document: Document
  /** The version already read when it opens. */
  first: Read
  onRevise?: (text: string) => Promise<unknown>
}) {
  const [picked, setPicked] = useState<number>()
  const [source, setSource] = useState(false)
  const last = d.versions.length
  const version = Math.min(picked ?? last, last)
  const shown = useVersion(run, d.path, version, first)
  return (
    <FileFrame
      run={run}
      path={d.path}
      about={
        d.gone && (
          <span className="truncate text-xs text-you">
            Deleted from the project
          </span>
        )
      }
      tools={
        <>
          {last > 1 && (
            <div className="flex items-center text-xs tabular-nums">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous version"
                disabled={version === 1}
                onClick={() => setPicked(version - 1)}
              >
                <ChevronLeft />
              </Button>
              Version {version} of {last}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Next version"
                disabled={version === last}
                onClick={() =>
                  setPicked(version + 1 === last ? undefined : version + 1)
                }
              >
                <ChevronRight />
              </Button>
            </div>
          )}
          {formatOf(d.path) !== "text" && (
            <Button
              variant={source ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={source}
              onClick={() => setSource(!source)}
            >
              Source
            </Button>
          )}
          {formatOf(d.path) !== "image" && (
            <CopyButton
              what="file"
              text={new TextDecoder().decode(shown.read.content)}
            />
          )}
        </>
      }
      footer={
        onRevise && (
          <Composer
            label="Change to this file"
            placeholder="Say what to change in this file"
            onSend={onRevise}
          />
        )
      }
    >
      <div
        key={shown.version}
        className="h-full animate-in duration-200 fade-in"
      >
        <Content
          run={run}
          path={d.path}
          version={shown.version}
          source={source}
          read={shown.read}
        />
      </div>
    </FileFrame>
  )
}
