import { once } from "node:events"
import { createServer, request } from "node:http"
import type { AddressInfo } from "node:net"
import { expect, line, newFolder, sidebar, test } from "./claude.ts"

const work = line("Work", { name: "Build", claude: {} })

test("session: Wait interrupted in the terminal", async ({ page, claude }) => {
  await claude.begins("listen")
  const deaf = page.getByText("Claude is not listening")
  await expect(deaf).toBeHidden()
  await claude.interrupt()
  await expect(deaf).toBeVisible()
  await expect(page.getByText("/ai-node-factory:start")).toBeVisible()
})

test("session: Listening again", async ({ page, claude }) => {
  await claude.begins("listen")
  await claude.interrupt()
  const deaf = page.getByText("Claude is not listening")
  await expect(deaf).toBeVisible()
  await page.evaluate(() => Object.assign(window, { same: true }))
  await claude.begins("listen")
  await expect(deaf).toBeHidden()
  expect(await page.evaluate(() => "same" in window)).toBe(true)
})

/** An address that leads to a session, then to the next one, whatever the other tests open meanwhile. */
async function sharedAddress() {
  let to = ""
  const server = createServer((req, res) => {
    const headers = { ...req.headers, host: to }
    if (headers.origin) headers.origin = `http://${to}`
    const [hostname, port] = to.split(":")
    const asked = request(
      { hostname, port, path: req.url, method: req.method, headers },
      (answer) => {
        res.writeHead(answer.statusCode!, answer.headers)
        answer.pipe(res)
        answer.on("error", () => res.destroy())
      }
    )
    asked.on("error", () => res.destroy())
    req.pipe(asked)
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  const { port } = server.address() as AddressInfo
  return {
    /** Gives the address of the page of a session, once it is the one that answers. */
    lead(address: string) {
      const { host, pathname, search } = new URL(address)
      to = host
      return `http://127.0.0.1:${port}${pathname}${search}`
    },
    close: () => server.close(),
  }
}

test("session: Address taken by another session", async ({ context, open }) => {
  test.setTimeout(60_000)
  for (const end of ["close", "kill"] as const) {
    const shared = await sharedAddress()
    const first = await open()
    const page = await context.newPage()
    await page.goto(shared.lead(first.address))
    const at = (method: string) =>
      new URL(`/factory.v1.${method}`, page.url()).href
    const file = Buffer.from(JSON.stringify(work)).toString("base64")
    const added = await page.request.post(
      at("WorkflowService/ImportWorkflow"),
      { data: { file } }
    )
    const { id: workflow } = (await added.json()) as { id: string }
    const started = await page.request.post(at("RunService/StartRun"), {
      data: { workflow, request: "Go" },
    })
    const { id } = (await started.json()) as { id: string }
    await page.goto(new URL(`/runs/${id}`, page.url()).href)
    await expect(page.getByRole("log")).toContainText("Build")
    await first.claude[end]()
    await expect(
      page.getByText(
        end === "close" ? "has ended" : "The link with the session is cut"
      )
    ).toBeVisible()
    const next = await open(newFolder("billing"))
    const theirs = await context.newPage()
    await theirs.goto(shared.lead(next.address))
    await expect(sidebar(theirs)).toContainText("billing")
    await expect(page.getByText("This session has ended")).toBeVisible()
    // Longer than the page takes to try again.
    await page.waitForTimeout(1500)
    await expect(page.getByRole("log")).toContainText("Build")
    await expect(page.getByText("no longer exists")).toHaveCount(0)
    await expect(sidebar(page)).not.toContainText("billing")
    await page.close()
    shared.close()
  }
})

test("session: Session closed", async ({ page, claude, add, api }) => {
  const workflow = await add(work)
  const { id } = await api("RunService/StartRun", { workflow, request: "Go" })
  await sidebar(page).getByRole("link", { name: /Go/ }).click()
  await expect(page.getByRole("button", { name: "Pause" })).toBeEnabled()
  await claude.close()
  await expect(page.getByText("This session has ended")).toBeVisible()
  // Still readable, and nothing can be started or changed.
  await expect(page.getByRole("log")).toContainText("Build")
  expect(page.url()).toContain(id as string)
  await expect(page.getByRole("button", { name: "Pause" })).toBeDisabled()
  await expect(page.getByLabel("Message to Claude")).toBeDisabled()
  await page.getByRole("link", { name: "Home" }).click()
  await expect(page.locator("#request")).toBeDisabled()
  await page.getByRole("link", { name: "All workflows" }).first().click()
  await expect(
    page.getByRole("button", { name: "New workflow" }).last()
  ).toBeDisabled()
})
