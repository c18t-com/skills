import { useEffect, useEffectEvent, useState, type RefObject } from "react"
import type { Unfolded } from "@/lib/unfold"
import { scrolling } from "./motion"
import { UNFOLDING } from "./unfold"

/** Keeps the end in view, unless the developer has scrolled up. */
export function useEnd(
  box: RefObject<HTMLDivElement | null>,
  changes: unknown,
  unfolded: Unfolded
) {
  const [away, setAway] = useState(false)
  const [news, setNews] = useState(false)
  const [seen, setSeen] = useState(changes)
  if (seen !== changes) {
    setSeen(changes)
    if (away) setNews(true)
  }
  useEffect(() => {
    if (!away) box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [box, changes, away])
  const onScroll = () => {
    const {
      scrollHeight = 0,
      scrollTop = 0,
      clientHeight = 0,
    } = box.current ?? {}
    const isAway = scrollHeight - scrollTop - clientHeight > 40
    setAway(isAway)
    if (!isAway) setNews(false)
  }
  // What is unfolded pushes the end away without any scrolling.
  const look = useEffectEvent(onScroll)
  useEffect(() => {
    const timer = setTimeout(() => look(), UNFOLDING)
    return () => clearTimeout(timer)
  }, [unfolded])
  return {
    news: news && away,
    toEnd: () =>
      box.current?.scrollTo({
        top: box.current.scrollHeight,
        behavior: scrolling(),
      }),
    onScroll,
  }
}

/** Shows a request when it arrives, wherever the developer reads, or the run would wait for nothing. */
export function useRequestInView(asked: string) {
  useEffect(() => {
    if (asked)
      document.getElementById("request-to-answer")?.scrollIntoView({
        behavior: scrolling(),
      })
  }, [asked])
}
