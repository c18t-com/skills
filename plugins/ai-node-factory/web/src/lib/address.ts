import type { MouseEvent } from "react"
import { create } from "zustand"

export type Page =
  | { name: "home" }
  | { name: "workflows" }
  | { name: "workflow"; id: string }
  | { name: "run"; id: string; file?: string; action?: string }

function read(path: string, search: string): Page {
  const [first, id] = path.split("/").filter(Boolean).map(decodeURIComponent)
  if (first === "runs" && id) {
    const open = new URLSearchParams(search)
    return {
      name: "run",
      id,
      file: open.get("file") ?? undefined,
      action: open.get("action") ?? undefined,
    }
  }
  if (first === "workflows")
    return id ? { name: "workflow", id } : { name: "workflows" }
  return { name: "home" }
}

export function address(page: Page) {
  switch (page.name) {
    case "home":
      return "/"
    case "workflows":
      return "/workflows"
    case "workflow":
      return `/workflows/${encodeURIComponent(page.id)}`
    case "run": {
      const { id, file, action } = page
      const open = new URLSearchParams({
        ...(file && { file }),
        ...(action && { action }),
      }).toString()
      return `/runs/${encodeURIComponent(id)}${open && `?${open}`}`
    }
  }
}

/** The screen behind a link written by Claude, if it leads to one of this page. */
export const screenAt = (href = "") =>
  /^\/(workflows|runs)\/\w+$/.test(href) ? read(href, "") : undefined

export const usePage = create<{ page: Page }>(() => ({
  page: read(location.pathname, location.search),
}))

window.addEventListener("popstate", () =>
  usePage.setState({ page: read(location.pathname, location.search) })
)

export function go(page: Page) {
  const to = address(page)
  if (to === location.pathname + location.search) return
  // What is folded stays so while a file is opened and closed.
  const isSame = to.split("?")[0] === location.pathname
  history.pushState(isSame ? history.state : null, "", to)
  usePage.setState({ page })
}

/** What makes a link open a screen without loading the page again. */
export const to = (page: Page) => ({
  href: address(page),
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    go(page)
  },
})
