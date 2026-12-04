import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../../features/agent/__testing__/fakeProvider"
import type { AgentRuntime } from "../../features/agent/runtime"
import { addAdmin, closeAll, harness, type Json, OWNER, settle } from "./__testing__/harness"

afterEach(closeAll)

const product = (name: string, slug: string, sku: string) => ({
  translations: [{ lang: "en", name, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
})

/** Provider that stays unset until the test knows the public ids it must send. */
function lateProvider(slot: { current?: AgentRuntime["provider"] }): AgentRuntime {
  return {
    effort: "high",
    get provider() {
      if (!slot.current) throw new Error("no provider")
      return slot.current
    },
  }
}

async function createProduct(
  call: (p: string, i?: unknown) => Promise<{ body: Json }>,
  data: unknown,
) {
  const { body } = await call("products/create", data)
  return body.publicId as string
}

describe("checkpoint undo", () => {
  it("deletes created drafts, restores updates and skips a record changed in between", async () => {
    const slot: { current?: AgentRuntime["provider"] } = {}
    const h = await harness(lateProvider(slot))
    // The session records the model name at creation, so a placeholder provider is set first.
    slot.current = fakeProvider([]).provider
    const updated = await createProduct(h.call, product("Updated", "updated", "U-1"))
    const touched = await createProduct(h.call, product("Touched", "touched", "T-1"))
    const { body: session } = await h.call("agent/sessions/create", {})
    const created = "prod_undo_created"

    slot.current = fakeProvider([
      {
        calls: [
          [
            "products_create",
            JSON.stringify({
              publicId: created,
              ...product("Fresh", "fresh", "F-1"),
              status: "active",
            }),
          ],
          [
            "products_update",
            JSON.stringify({ publicId: updated, version: 0, patch: { robots: "noindex" } }),
          ],
          [
            "products_update",
            JSON.stringify({ publicId: touched, version: 0, patch: { robots: "noindex" } }),
          ],
        ],
      },
      { text: "Drafts ready." },
    ]).provider

    await h.call("agent/send", { sessionId: session.id, text: "prepare drafts" })
    const view = await settle(h.call, session.id)
    expect(view.messages[0].undoable).toBe(true)
    expect((await h.call("products/get", { publicId: created })).body.status).toBe("draft")
    // Someone else edits `touched` after the turn, so its version no longer matches the before-image.
    expect(
      (
        await h.call("products/update", {
          publicId: touched,
          version: 1,
          patch: { robots: "index" },
        })
      ).status,
    ).toBe(200)

    const seq = view.messages[0].seq as number
    const { body: result } = await h.call("agent/undo", { sessionId: session.id, messageSeq: seq })
    expect(result).toEqual({
      undone: 2,
      skipped: [{ publicId: touched, reason: "changed by someone else" }],
    })
    expect((await h.call("products/get", { publicId: created })).status).toBe(404)
    expect((await h.call("products/get", { publicId: updated })).body.robots).toBeNull()
    expect((await h.call("products/get", { publicId: touched })).body.robots).toBe("index")

    const after = (await h.call("agent/sessions/get", { id: session.id })).body
    expect(after.messages.at(-1)).toMatchObject({
      role: "assistant",
      text: "Checkpoint reverted: 2 undone, 1 skipped (changed by someone else).",
    })
    // The skipped record stays pending (not reversed), so the turn is still flagged undoable.
    expect(after.messages[0].undoable).toBe(true)
    expect((await h.call("agent/undo", { sessionId: session.id, messageSeq: seq })).body).toEqual({
      undone: 0,
      skipped: [{ publicId: touched, reason: "changed by someone else" }],
    })
  })

  it("refuses another admin's session, a running session and one awaiting approval", async () => {
    const { provider } = fakeProvider([{ text: "hi" }])
    const h = await harness({ provider, effort: "high" })
    const { body: session } = await h.call("agent/sessions/create", {})
    expect((await h.call("agent/undo", { sessionId: session.id, messageSeq: 1 })).status).toBe(200)
    expect((await h.call("agent/undo", { sessionId: "ags_missing", messageSeq: 1 })).status).toBe(
      404,
    )

    await addAdmin(h.sqlite, {
      code: "other",
      email: "other@example.com",
      password: "other-pass-1",
      permissions: ["agent:use"],
    })
    expect(
      (await h.call("auth/login", { email: "other@example.com", password: "other-pass-1" })).status,
    ).toBe(200)
    expect((await h.call("agent/undo", { sessionId: session.id, messageSeq: 1 })).status).toBe(404)

    expect(
      (await h.call("auth/login", { email: OWNER.email, password: OWNER.password })).status,
    ).toBe(200)
    h.sqlite.write
      .prepare("UPDATE agent_sessions SET status = 'running' WHERE public_id = ?")
      .run(session.id)
    expect((await h.call("agent/undo", { sessionId: session.id, messageSeq: 1 })).status).toBe(409)
    h.sqlite.write
      .prepare("UPDATE agent_sessions SET status = 'awaiting_approval' WHERE public_id = ?")
      .run(session.id)
    expect((await h.call("agent/undo", { sessionId: session.id, messageSeq: 1 })).status).toBe(409)
  })
})
