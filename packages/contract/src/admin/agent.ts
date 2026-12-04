import { eventIterator } from "@orpc/contract"
import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"

// Agent chat (07-istemciler/05-agentic-builder §8, §10): the loop runs on the server; the browser starts it
// with `send`, follows it through `events` and reloads persisted state with `sessions.get` on reconnect.

const id = z.string().min(1).max(64)

const sessionSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["idle", "running", "awaiting_approval", "error"]),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

/** User and assistant turns; tool results are shown through `toolCalls`. */
const messageSchema = z.object({
  seq: z.number().int(),
  role: z.enum(["user", "assistant"]),
  text: z.string().nullable(),
  reasoning: z.string().nullable(),
  /** At least one undoable write call was made at or after this turn (checkpoint). */
  undoable: z.boolean(),
})

const toolRiskSchema = z.enum(["read", "write", "destructive", "money", "external"])

const toolCallSchema = z.object({
  messageSeq: z.number().int(),
  callId: z.string(),
  name: z.string(),
  input: z.string(),
  status: z.string(),
  resultSummary: z.string().nullable(),
  /** Set only while the call waits for an approval card; never a secret, just the tool input. */
  risk: toolRiskSchema.optional(),
  /** Parsed form of `input`, set only for pending calls so the card can render the fields. */
  parsedInput: z.record(z.string(), z.unknown()).nullable().optional(),
})

export const agentEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), delta: z.string() }),
  z.object({ type: z.literal("reasoning"), delta: z.string() }),
  // Something was persisted (message or tool call): reload `sessions.get`.
  z.object({ type: z.literal("step") }),
  z.object({
    type: z.literal("done"),
    status: z.enum(["idle", "error", "awaiting_approval"]),
  }),
])

/** Whether an LLM endpoint is configured; any admin session may ask (the chat shows a notice). */
export const adminAgentStatus = adminProcedure("session").output(
  z.object({ configured: z.boolean(), model: z.string().optional() }),
)

export const adminAgentSessionsList = adminProcedure("agent:use").output(
  z.object({ items: z.array(sessionSchema) }),
)

export const adminAgentSessionsCreate = adminProcedure("agent:use")
  .input(z.object({ title: z.string().trim().min(1).max(200).optional() }))
  .output(z.object({ id: z.string() }))

export const adminAgentSessionsGet = adminProcedure("agent:use")
  .input(z.object({ id }))
  .output(
    z.object({
      session: sessionSchema,
      messages: z.array(messageSchema),
      toolCalls: z.array(toolCallSchema),
    }),
  )

/** Appends the user message and starts the loop; 409 `CONFLICT` while a loop already runs. */
export const adminAgentSend = adminProcedure("agent:use")
  .input(z.object({ sessionId: id, text: z.string().trim().min(1).max(8000) }))
  .output(z.object({ ok: z.literal(true) }))

/**
 * Reverts every not-yet-undone write of the checkpoint started by `messageSeq`, newest first, through the
 * normal procedures with `version` checks (§5). Refuses while the loop runs.
 */
export const adminAgentUndo = adminProcedure("agent:use")
  .input(z.object({ sessionId: id, messageSeq: z.number().int().min(1) }))
  .output(
    z.object({
      undone: z.number().int(),
      skipped: z.array(z.object({ publicId: z.string(), reason: z.string() })),
    }),
  )

/** Live loop events of a session; ends with `done` (immediately if no loop is running). */
export const adminAgentEvents = adminProcedure("agent:use")
  .input(z.object({ sessionId: id }))
  .output(eventIterator(agentEventSchema))

/**
 * Approves or rejects one parked risky call. The server runs an approved call with the approver's own
 * context; a double click cannot run it twice (the status flips conditionally).
 */
export const adminAgentApprove = adminProcedure("agent:use")
  .input(
    z.object({
      sessionId: id,
      callId: z.string().min(1).max(200),
      decision: z.enum(["approve", "reject"]),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))

export const adminAgent = {
  status: adminAgentStatus,
  sessions: {
    list: adminAgentSessionsList,
    create: adminAgentSessionsCreate,
    get: adminAgentSessionsGet,
  },
  send: adminAgentSend,
  events: adminAgentEvents,
  undo: adminAgentUndo,
  approve: adminAgentApprove,
}
