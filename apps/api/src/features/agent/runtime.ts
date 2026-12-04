import type { AgentMessage, AgentSession, AgentToolCall } from "@openmers/core"
import { openAiCompatibleProvider } from "./providers/openai-compatible"
import type { ChatMessage, Effort, LlmProvider } from "./providers/types"

/** What the API needs to run the agent; absent = agent not configured. */
export type AgentRuntime = {
  provider: LlmProvider
  effort: Effort
  log?: (message: string, error: unknown) => void
}

/** Built from env at startup; `undefined` unless both base URL and model are set. */
export function agentRuntimeFromEnv(env: {
  OPENMERS_LLM_BASE_URL?: string
  OPENMERS_LLM_API_KEY?: string
  OPENMERS_LLM_MODEL?: string
  OPENMERS_LLM_REASONING_EFFORT: Effort
}): AgentRuntime | undefined {
  if (!env.OPENMERS_LLM_BASE_URL || !env.OPENMERS_LLM_MODEL) return undefined
  return {
    provider: openAiCompatibleProvider({
      baseUrl: env.OPENMERS_LLM_BASE_URL,
      apiKey: env.OPENMERS_LLM_API_KEY,
      model: env.OPENMERS_LLM_MODEL,
    }),
    effort: env.OPENMERS_LLM_REASONING_EFFORT,
    log: (message, error) => console.error(message, error),
  }
}

export function sessionView(s: AgentSession) {
  return {
    id: s.publicId,
    title: s.title,
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }
}

/** Parsed tool input for the approval card; only what the call already stored. */
function pendingInput(input: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(input) as unknown
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** User and assistant turns for the chat; tool messages are shown through the tool call rows. */
export function transcriptView(messages: AgentMessage[], toolCalls: AgentToolCall[]) {
  // A checkpoint is undoable while at least one write of that turn (or a later one) is reversable.
  const undoableFrom = (seq: number) =>
    toolCalls.some(
      (c) =>
        c.risk === "write" &&
        c.status === "done" &&
        c.undo !== null &&
        c.undoneAt === null &&
        c.messageSeq >= seq,
    )
  type Turn = {
    seq: number
    role: "user" | "assistant"
    text: string | null
    reasoning: string | null
    undoable: boolean
  }
  const turns = messages.flatMap((m): Turn[] => {
    const c = m.content as ChatMessage
    if (c.role === "user") {
      return [
        {
          seq: m.seq,
          role: "user",
          text: c.content,
          reasoning: null,
          undoable: undoableFrom(m.seq),
        },
      ]
    }
    if (c.role !== "assistant") return []
    return [
      {
        seq: m.seq,
        role: "assistant",
        text: c.content,
        reasoning: c.reasoning_content ?? null,
        undoable: false,
      },
    ]
  })
  const calls = toolCalls.map(({ risk, undo: _undo, undoneAt: _undoneAt, ...rest }) => {
    if (rest.status !== "pending_approval") return rest
    return { ...rest, risk, parsedInput: pendingInput(rest.input) }
  })
  return { messages: turns, toolCalls: calls }
}
