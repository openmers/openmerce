// LLM port (07-istemciler/05-agentic-builder §8.2). Messages use the OpenAI Chat Completions shape because
// that is what gets stored and sent back verbatim (`reasoning_content` included).

export type Effort = "low" | "high" | "max"

export type ToolCall = {
  id: string
  type: "function"
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant"
      content: string | null
      reasoning_content?: string
      tool_calls?: ToolCall[]
    }
  | { role: "tool"; tool_call_id: string; content: string }

export type ToolDef = {
  type: "function"
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export type LlmEvent =
  | { type: "reasoning"; delta: string }
  | { type: "text"; delta: string }
  /** The assembled assistant message, ready to store as is. */
  | { type: "done"; message: Extract<ChatMessage, { role: "assistant" }>; usage?: unknown }

export type LlmRequest = {
  system: string
  messages: readonly ChatMessage[]
  tools: readonly ToolDef[]
  effort: Effort
  signal?: AbortSignal
}

export interface LlmProvider {
  id: string
  model: string
  stream(req: LlmRequest): AsyncIterable<LlmEvent>
}

export class LlmError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = "LlmError"
  }
}
