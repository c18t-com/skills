import type { Page } from "@playwright/test"

/** Once the page is loaded again, lets the test cut the stream of the session, then find it again. */
export async function cuttable(page: Page) {
  await page.addInitScript(() => {
    const ask = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const res = await ask(input, init)
      const url = input instanceof Request ? input.url : String(input)
      if (!url.endsWith("/WatchSession") || !res.body) return res
      const cut = new AbortController()
      window.addEventListener("cut", () => cut.abort(new TypeError("cut")))
      const through = new TransformStream<Uint8Array<ArrayBuffer>>()
      void res.body.pipeTo(through.writable, cut).catch(() => {})
      return new Response(through.readable, res)
    }
  })
  return async () => {
    await page.route("**/WatchSession", (route) => route.abort())
    await page.evaluate(() => window.dispatchEvent(new Event("cut")))
    return () => page.unroute("**/WatchSession")
  }
}
