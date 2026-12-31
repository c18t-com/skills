import { toast } from "sonner"
import { create } from "zustand"
import { openRequest } from "@/components/ask-card"
import type { RunLine } from "@/gen/factory/v1/session_service_pb"
import { arrange } from "./session"

const REFUSED =
  "Your browser refuses notifications from this page. Allow them in the settings of the site, on the left of its address, then turn them on again."

/** Whether the browser allows them at this address. */
const isAllowed = () =>
  "Notification" in window && Notification.permission === "granted"

/** `isAllowed`, read again after each question to the browser. */
export const useAllowed = create(() => ({ allowed: isAllowed() }))

async function ask() {
  const answer = await Notification.requestPermission()
  useAllowed.setState({ allowed: isAllowed() })
  return answer
}

/** Asks a browser that was never answered. It must be called within the gesture of the developer. */
export function askOnce() {
  if ("Notification" in window && Notification.permission === "default")
    void ask().then((answer) => {
      // Refused or closed: off in every session, never to be asked again here.
      if (answer !== "granted") arrange({ notifications: false })
    })
}

export async function turnNotifications(on: boolean) {
  const granted = on && (await ask()) === "granted"
  if (on && !granted) toast.error(REFUSED, { duration: 10000 })
  arrange({ notifications: granted })
}

const waitingRuns = (lines: RunLine[]) => lines.filter((r) => r.waits)

/** Tells about the runs that began to wait since `before`, when the page is not in front. */
export function notify(before: RunLine[], now: RunLine[]) {
  if (document.hasFocus() || !isAllowed()) return
  const known = new Map(waitingRuns(before).map((r) => [r.id, r.status]))
  for (const run of waitingRuns(now)) {
    if (known.get(run.id) === run.status) continue
    // The tag keeps two tabs of the same session from notifying twice.
    const notification = new Notification(run.title, {
      body: run.status,
      tag: run.id,
    })
    notification.onclick = () => {
      window.focus()
      openRequest(run.id)
      notification.close()
    }
  }
}
