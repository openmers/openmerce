import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../channels"
import {
  AGENT_LOCK_STALE_MS,
  createAgentSession,
  findAgentSession,
  lockAgentSession,
} from "./sessions"
import {
  AgentLockLost,
  appendAgentMessage,
  listAgentMessages,
  recordAgentToolCall,
} from "./transcript"

const NOW = 1_700_000_000_000

describeOnTargets("agent sessions", (getDb) => {
  async function seed() {
    const p = sqlitePlatform(getDb())
    await createDefaultChannel(p, { publicId: "chn_main", code: "main" }, NOW)
    const { id: channelId } = getDb().prepare("SELECT id FROM channels").get() as { id: number }
    getDb()
      .prepare(
        `INSERT INTO admin_users (id, public_id, name, email, status, created_at, updated_at)
         VALUES (1, 'adm_a', 'A', 'a@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW)
    const publicId = await createAgentSession(
      p,
      { adminUserId: 1, channelId, title: "t", model: null },
      NOW,
    )
    const session = await findAgentSession(p, { publicId, adminUserId: 1 })
    if (!session) throw new Error("session missing")
    return { p, session }
  }

  it("one loop per session: the second lock loses until released or stale", async () => {
    const { p, session } = await seed()
    expect(await lockAgentSession(p, { id: session.id, token: "a" }, NOW)).toBe(true)
    expect(await lockAgentSession(p, { id: session.id, token: "b" }, NOW + 1)).toBe(false)
    expect(
      await lockAgentSession(p, { id: session.id, token: "c" }, NOW + AGENT_LOCK_STALE_MS + 1),
    ).toBe(true)
    // The stale holder can no longer write.
    await expect(
      appendAgentMessage(
        p,
        { sessionId: session.id, token: "a" },
        { role: "user", content: {} },
        NOW,
      ),
    ).rejects.toBeInstanceOf(AgentLockLost)
  })

  it("messages are stored verbatim with consecutive seq; another admin cannot see the session", async () => {
    const { p, session } = await seed()
    await lockAgentSession(p, { id: session.id, token: "a" }, NOW)
    const held = { sessionId: session.id, token: "a" }
    const reply = { role: "assistant", content: "hi", reasoning_content: "think" }
    expect(await appendAgentMessage(p, held, { role: "user", content: { x: 1 } }, NOW)).toBe(1)
    expect(await appendAgentMessage(p, held, { role: "assistant", content: reply }, NOW)).toBe(2)
    expect((await listAgentMessages(p, session.id)).map((m) => m.content)).toEqual([
      { x: 1 },
      reply,
    ])

    const call = { messageSeq: 2, callId: "c1", name: "t", input: "{}", risk: "read" as const }
    expect(await recordAgentToolCall(p, held, call, NOW)).toBe(true)
    expect(await recordAgentToolCall(p, held, call, NOW)).toBe(false)
    expect(await findAgentSession(p, { publicId: session.publicId, adminUserId: 2 })).toBeNull()
  })
})
