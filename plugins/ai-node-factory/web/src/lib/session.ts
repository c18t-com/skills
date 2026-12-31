import { useSyncExternalStore } from "react"
import { create } from "zustand"
import type {
  Arrangement,
  Draft,
  WatchSessionResponse,
} from "@/gen/factory/v1/session_service_pb"
import { notify } from "./notify"
import { follow, send, session } from "./server"

type State = {
  now?: WatchSessionResponse
  /** "cut" while the page looks for the server again, "ended" once the session is over. */
  link: "opening" | "open" | "cut" | "ended"
  /** What the developer has just changed, until the session has it. */
  arrangement?: Arrangement
  draft?: Draft
  /** On a small screen the sidebar covers the page: it is open only when asked. */
  covered?: boolean
}

export const useSession = create<State>(() => ({ link: "opening" }))

const idOf = (now: WatchSessionResponse | undefined) =>
  now?.sessions.find((s) => s.here)?.id

export function watchSession() {
  const leave = follow(
    (options) => session.watchSession({}, options),
    (now) => {
      const before = useSession.getState()
      if (before.now && idOf(before.now) !== idOf(now)) {
        // This session was killed, and another one took its address: the page still shows this one.
        useSession.setState({ link: "ended" })
        leave()
        return
      }
      if (before.now && arrangementOf(before)?.notifications)
        notify(before.now.runs, now.runs)
      useSession.setState({ now, link: now.ended ? "ended" : "open" })
      forgetSaved()
    },
    () => {
      if (useSession.getState().link === "ended") return false
      useSession.setState({ link: "cut" })
      return true
    }
  )
  return leave
}

/** Nothing can be started or changed without the server. */
export const useFrozen = () => useSession((s) => s.link !== "open")

const PAUSE = 250

/** Sends a value once it has stopped changing, or at once with `flush`. */
function later<T>(save: (value: T) => Promise<unknown>) {
  let waiting: { value: T } | undefined
  let timer = 0
  const flush = async () => {
    clearTimeout(timer)
    const last = waiting
    waiting = undefined
    if (last) await save(last.value)
  }
  return {
    flush,
    set(value: T) {
      waiting = { value }
      clearTimeout(timer)
      timer = window.setTimeout(flush, PAUSE)
    },
  }
}

const arrangements = later(async (arrangement: Arrangement) => {
  saved(
    "arrangement",
    arrangement,
    await send(session.setArrangement({ arrangement }))
  )
})
const drafts = later(async (draft: Draft) => {
  saved("draft", draft, await send(session.setDraft({ draft })))
})

type Kept = "arrangement" | "draft"
/** The count of saves from which the session has each value. */
const reached = new Map<Kept, { value: unknown; saves: number }>()

/** The answer to a save may come before the session shows it: until then, the page keeps its own value. */
function saved(name: Kept, value: unknown, done?: { saves: number }) {
  reached.set(name, { value, saves: done?.saves ?? 0 })
  forgetSaved()
}

/** Shows what the server has again, unless something was changed meanwhile. */
function forgetSaved() {
  for (const [name, { value, saves }] of reached) {
    const state = useSession.getState()
    if ((state.now?.saves ?? 0) < saves) continue
    reached.delete(name)
    if (state[name] === value) useSession.setState({ [name]: undefined })
  }
}

const arrangementOf = (s: State) => s.arrangement ?? s.now?.arrangement
const draftOf = (s: State) => s.draft ?? s.now?.draft

export const useArrangement = () => useSession(arrangementOf)
export const useDraft = () => useSession(draftOf)

export function arrange(change: Partial<Arrangement>) {
  const before = arrangementOf(useSession.getState())
  if (!before) return
  const arrangement = { ...before, ...change }
  useSession.setState({ arrangement })
  arrangements.set(arrangement)
}

const small = matchMedia("(width < 64rem)")
const watchSize = (tell: () => void) => {
  small.addEventListener("change", tell)
  return () => small.removeEventListener("change", tell)
}

export function useSidebarFolded() {
  const isSmall = useSyncExternalStore(watchSize, () => small.matches)
  return useSession((s) =>
    isSmall ? !s.covered : (arrangementOf(s)?.sidebarFolded ?? false)
  )
}

export function foldSidebar(folded: boolean) {
  if (small.matches) useSession.setState({ covered: !folded })
  else arrange({ sidebarFolded: folded })
}

/** Something was chosen in the sidebar: it no longer covers the page. */
export const uncover = () => useSession.setState({ covered: false })

export function setDraft(change: Partial<Draft>) {
  const before = draftOf(useSession.getState())
  if (!before) return
  const draft = { ...before, ...change }
  useSession.setState({ draft })
  drafts.set(draft)
}

window.addEventListener("pagehide", () => {
  void arrangements.flush()
  void drafts.flush()
})

/** Sends the draft at once: the server empties it when the run starts. */
export const saveDraft = drafts.flush

export function useWidth(name: string, usual: number, least: number) {
  const kept = useSession((s) => arrangementOf(s)?.widths[name])
  return {
    width: kept ?? usual,
    least,
    resize: (width: number) =>
      arrange({
        widths: {
          ...arrangementOf(useSession.getState())?.widths,
          [name]: Math.round(
            Math.min(Math.max(width, least), innerWidth * 0.7)
          ),
        },
      }),
    reset: () =>
      arrange({
        widths: {
          ...arrangementOf(useSession.getState())?.widths,
          [name]: usual,
        },
      }),
  }
}
export type Width = ReturnType<typeof useWidth>
