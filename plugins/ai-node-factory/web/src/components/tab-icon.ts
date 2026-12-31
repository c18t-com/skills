import { useEffect } from "react"
import { useSession } from "@/lib/session"
import { useDark } from "./theme"

/** The icon of the tab: the one of the app, or an orange disc while a run waits. */
export function useTabIcon() {
  const waits = useSession((s) => s.link === "open" && !!s.now?.waiting)
  const dark = useDark()
  useEffect(() => {
    // An image cannot read the variables of the page.
    const style = getComputedStyle(document.documentElement)
    const colour = (name: string) => style.getPropertyValue(name)
    const shape = waits
      ? `<circle cx="12" cy="12" r="11" fill="${colour("--you")}"/>
        <circle cx="12" cy="12" r="4" fill="${colour("--on-you")}"/>`
      : `<rect width="24" height="24" rx="6" fill="${colour("--work")}"/>
        <g transform="translate(3 3) scale(.75)" fill="none" stroke="${colour("--background")}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="8" height="8" rx="2"/>
          <path d="M7 11v4a2 2 0 0 0 2 2h4"/>
          <rect x="13" y="13" width="8" height="8" rx="2"/>
        </g>`
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${shape}</svg>`
    document
      .querySelector('link[rel="icon"]')
      ?.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(svg)}`)
  }, [waits, dark])
}
