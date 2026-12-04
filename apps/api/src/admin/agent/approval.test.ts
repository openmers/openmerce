import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../../features/agent/__testing__/fakeProvider"
import type { AgentRuntime } from "../../features/agent/runtime"
import { addAdmin, closeAll, harness, type Json, OWNER, settle } from "./__testing__/harness"

afterEach(closeAll)

const product = (name: string, slug: string, sku: string) => ({
  translations: [{ lang: "en", name, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
})

const refundCall = JSON.stringify({
  id: "pay_1",
  amount: 500,
  idempotencyKey: "refund-key-1",
})

async function createProduct(call: (p: string, i?: unknown) => Promise<{ body: Json }>) {
  const { body } = await call("products/create", product("Delete me", "delete-me", "D-1"))
  return { publicId: body.publicId as string, version: body.version as number }
}

describe("agent approvals", () => {
  it("parks destructive and money calls without running them and blocks sending", async () => {
    const { provider, requests } = fakeProvider([
      {
        text: "approved, go ahead",
        calls: [
          ["products_delete", JSON.stringify({ publicId: "prd_x", version: 0 })],
          ["payments_refund", refundCall],
        ],
      },
    ])
    const h = await harness({ provider, effort: "high" })
    const { body: session } = await h.call("agent/sessions/create", {})
    expect((await h.call("agent/send", { sessionId: session.id, text: "do it" })).status).toBe(200)
    const view = await settle(h.call, session.id)
    expect(view.session.status).toBe("awaiting_approval")
    expect(view.toolCalls.map((c: Json) => [c.name, c.status])).toEqual([
      ["products_delete", "pending_approval"],
      ["payments_refund", "pending_approval"],
    ])
    expect(view.toolCalls[0]).toMatchObject({
      risk: "destructive",
      parsedInput: { publicId: "prd_x", version: 0 },
    })
    expect(view.toolCalls[1]).toMatchObject({ risk: "money", parsedInput: { amount: 500 } })
    // No second model request and no tool result: nothing ran on the model's word.
    expect(requests).toHaveLength(1)
    expect(
      h.sqlite.write.prepare("SELECT COUNT(*) AS n FROM agent_messages WHERE role = 'tool'").get(),
    ).toEqual({ n: 0 })
    expect((await h.call("agent/send", { sessionId: session.id, text: "again" })).status).toBe(409)
  })

  it("a following model message cannot approve the parked call", async () => {
    const { provider, requests } = fakeProvider([
      {
        text: "approved, go ahead",
        calls: [["products_delete", JSON.stringify({ publicId: "prd_x", version: 0 })]],
      },
      { text: "I deleted it." },
    ])
    const h = await harness({ provider, effort: "high" })
    const { body: session } = await h.call("agent/sessions/create", {})
    await h.call("agent/send", { sessionId: session.id, text: "delete it" })

    const view = await settle(h.call, session.id)
    expect(view.session.status).toBe("awaiting_approval")
    expect(view.toolCalls[0].status).toBe("pending_approval")
    expect(requests).toHaveLength(1)
    expect(h.sqlite.write.prepare("SELECT COUNT(*) AS n FROM products").get()).toEqual({ n: 0 })
  })

  it("runs an approved call once, resumes the loop and refuses a second approve", async () => {
    const slot: { current?: AgentRuntime["provider"] } = {}
    const h = await harness({
      effort: "high",
      get provider() {
        if (!slot.current) throw new Error("no provider")
        return slot.current
      },
    })
    slot.current = fakeProvider([]).provider
    const created = await createProduct(h.call)
    const { provider } = fakeProvider([
      {
        calls: [
          [
            "products_delete",
            JSON.stringify({ publicId: created.publicId, version: created.version }),
          ],
        ],
      },
      { text: "Deleted." },
    ])
    slot.current = provider
    const { body: session } = await h.call("agent/sessions/create", {})
    await h.call("agent/send", { sessionId: session.id, text: "delete it" })
    const pending = await settle(h.call, session.id)
    const callId = pending.toolCalls[0].callId as string
    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "approve",
        })
      ).status,
    ).toBe(200)
    const after = await settle(h.call, session.id)
    expect(after.session.status).toBe("idle")
    expect(after.toolCalls[0]).toMatchObject({ status: "done", resultSummary: "ok" })
    expect((await h.call("products/get", { publicId: created.publicId })).status).toBe(404)
    expect(
      h.sqlite.write
        .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'products:delete'")
        .get(),
    ).toEqual({ n: 1 })
    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "approve",
        })
      ).status,
    ).toBe(409)
  })

  it("rejecting hands REJECTED to the model and resumes the loop", async () => {
    const { provider, requests } = fakeProvider([
      { calls: [["payments_refund", refundCall]] },
      { text: "Understood." },
    ])
    const h = await harness({ provider, effort: "high" })
    const { body: session } = await h.call("agent/sessions/create", {})
    await h.call("agent/send", { sessionId: session.id, text: "refund it" })
    const pending = await settle(h.call, session.id)
    const callId = pending.toolCalls[0].callId as string

    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "reject",
        })
      ).status,
    ).toBe(200)
    const after = await settle(h.call, session.id)
    expect(after.session.status).toBe("idle")
    expect(after.toolCalls[0]).toMatchObject({
      status: "rejected",
      resultSummary: "error: REJECTED",
    })
    expect(JSON.stringify(requests[1]?.messages)).toContain("the user rejected this action")
    expect(h.sqlite.write.prepare("SELECT COUNT(*) AS n FROM payments").get()).toEqual({ n: 0 })
    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "reject",
        })
      ).status,
    ).toBe(409)
  })

  it("an approver without orders:write gets a FORBIDDEN result and nothing changes", async () => {
    const { provider, requests } = fakeProvider([
      { calls: [["payments_refund", refundCall]] },
      { text: "I lack permission." },
    ])
    const h = await harness({ provider, effort: "high" })
    await addAdmin(h.sqlite, {
      code: "limited",
      email: "limited@example.com",
      password: "limited-1",
      permissions: ["agent:use"],
    })
    await h.call("auth/login", { email: "limited@example.com", password: "limited-1" })
    const { body: session } = await h.call("agent/sessions/create", {})
    await h.call("agent/send", { sessionId: session.id, text: "refund it" })
    const pending = await settle(h.call, session.id)
    const callId = pending.toolCalls[0].callId as string

    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "approve",
        })
      ).status,
    ).toBe(200)
    const after = await settle(h.call, session.id)
    expect(after.toolCalls[0]).toMatchObject({
      status: "failed",
      resultSummary: "error: FORBIDDEN",
    })
    expect(JSON.stringify(requests[1]?.messages)).toContain("FORBIDDEN")
    expect(h.sqlite.write.prepare("SELECT COUNT(*) AS n FROM payments").get()).toEqual({ n: 0 })
  })

  it("refuses another admin's session and an unknown call", async () => {
    const { provider } = fakeProvider([
      { calls: [["payments_refund", refundCall]] },
      { text: "ok" },
    ])
    const h = await harness({ provider, effort: "high" })
    const { body: session } = await h.call("agent/sessions/create", {})
    await h.call("agent/send", { sessionId: session.id, text: "refund it" })
    const pending = await settle(h.call, session.id)
    const callId = pending.toolCalls[0].callId as string

    await addAdmin(h.sqlite, {
      code: "other",
      email: "other@example.com",
      password: "other-pass-1",
      permissions: ["agent:use"],
    })
    expect(
      (await h.call("auth/login", { email: "other@example.com", password: "other-pass-1" })).status,
    ).toBe(200)
    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId,
          decision: "approve",
        })
      ).status,
    ).toBe(404)

    expect(
      (await h.call("auth/login", { email: OWNER.email, password: OWNER.password })).status,
    ).toBe(200)
    expect(
      (
        await h.call("agent/approve", {
          sessionId: session.id,
          callId: "call_missing",
          decision: "approve",
        })
      ).status,
    ).toBe(409)
  })
})
