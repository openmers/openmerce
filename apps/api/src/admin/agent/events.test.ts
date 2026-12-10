import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../../features/agent/__testing__/fakeProvider"
import { closeAll, HOST, harness, settle } from "./__testing__/harness"

afterEach(closeAll)

type H = Awaited<ReturnType<typeof harness>>

const events = (h: H, sessionId: string, cookie = h.cookie()) =>
  h.app.request(`http://${HOST}/rpc/admin/agent/events`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ sessionId }),
  })

/** `data:` payloads of an SSE body, in order. */
const dataOf = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice("data: ".length)) as { type: string; status?: string })

describe("admin agent events (SSE)", () => {
  it("an idle session answers one `done` event and closes", async () => {
    const h = await harness()
    const { body } = await h.call("agent/sessions/create", {})
    const res = await events(h, body.id)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/)
    expect(dataOf(await res.text())).toEqual([{ type: "done", status: "idle" }])
  })

  it("follows a running loop until `done`", async () => {
    let open = () => {}
    const gate = new Promise<void>((resolve) => {
      open = resolve
    })
    const { provider } = fakeProvider([{ text: "Hello." }], gate)
    const h = await harness({ provider, effort: "high" })
    const { body } = await h.call("agent/sessions/create", {})
    expect((await h.call("agent/send", { sessionId: body.id, text: "hi" })).status).toBe(200)
    const res = await events(h, body.id)
    open()
    const received = dataOf(await res.text())
    expect(received.at(-1)).toEqual({ type: "done", status: "idle" })
    expect(received.some((event) => event.type === "step")).toBe(true)
    expect((await settle(h.call, body.id)).session.status).toBe("idle")
  })

  it("answers JSON errors before streaming: 401 without a session, 404 for an unknown session", async () => {
    const h = await harness()
    const anonymous = await events(h, "ags_missing", "")
    expect(anonymous.status).toBe(401)
    expect(await anonymous.json()).toMatchObject({ code: "UNAUTHENTICATED" })
    const missing = await events(h, "ags_missing")
    expect(missing.status).toBe(404)
    expect(await missing.json()).toMatchObject({ code: "NOT_FOUND" })
  })
})
