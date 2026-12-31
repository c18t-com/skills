import {
  DEFAULT_VIRTUAL_FILE_METRICS,
  getFiletypeFromFileName,
  preloadHighlighter,
  Virtualizer,
} from "@pierre/diffs"
import { File, PatchDiff, VirtualizerContext } from "@pierre/diffs/react"
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useDark } from "./theme"

const theme = { dark: "github-dark-default", light: "github-light-default" }

// Sizes of a text, in characters, over which the page would freeze.
/** Up to this size every line is drawn, so that the browser can search them. */
const WHOLE = 25_000
/** A longer text is shown plain. */
const HIGHLIGHTED = 100_000

/** The height of the lines, as .code-view sets it. */
const metrics = { ...DEFAULT_VIRTUAL_FILE_METRICS, lineHeight: 21 }

/** Loads the language of a file, so that it is shown highlighted at once. */
export const prepare = (path: string) =>
  preloadHighlighter({
    themes: Object.values(theme),
    langs: [getFiletypeFromFileName(path)],
  })

/** Draws only the lines that are on screen, as the view of the file scrolls. */
function OnScreen({ children }: { children: ReactNode }) {
  const [lines] = useState(() => new Virtualizer())
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = box.current?.closest<HTMLElement>("[role=region]")
    if (view) lines.setup(view)
    return () => lines.cleanUp()
  }, [lines])
  return (
    <VirtualizerContext value={lines}>
      <div ref={box}>{children}</div>
    </VirtualizerContext>
  )
}

/** A file with its syntax highlighted, or what changed in it when `changes` is set. */
export function Code({
  path,
  text,
  changes,
}: {
  path: string
  text: string
  changes: boolean
}) {
  const options = {
    theme,
    themeType: useDark() ? "dark" : "light",
    disableFileHeader: true,
    overflow: "wrap",
    diffStyle: "unified",
    // In lines: none for a long text.
    tokenizeMaxLength: text.length > HIGHLIGHTED ? 0 : undefined,
    unsafeCSS: "[data-diff], [data-file] { --diffs-bg: var(--background) }",
  } as const
  const code = changes ? (
    <PatchDiff
      className="code-view"
      patch={text}
      options={options}
      metrics={metrics}
    />
  ) : (
    <File
      className="code-view"
      // The end of the last line does not make another one.
      file={{ name: path, contents: text.replace(/\n$/, "") }}
      options={options}
      metrics={metrics}
    />
  )
  return text.length > WHOLE ? <OnScreen>{code}</OnScreen> : code
}
