import {
  type ChatMessage,
  LlmError,
  type LlmEvent,
  type LlmProvider,
  type LlmRequest,
  type ToolCall,
} from "./types"

export type OpenAiCompatibleOptions = {
  /** e.g. `http://localhost:20128/v1` (local router) or the provider's own API origin. */
  baseUrl: string
  apiKey?: string
  model: string
  fetch?: typeof fetch
}

type Delta = {
  content?: string | null
  reasoning_content?: string | null
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[]
}
type Chunk = { choices?: { delta?: Delta }[]; usage?: unknown }

/** Server-sent events → parsed `data:` payloads, ending at `[DONE]` or end of stream. */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const decoder = new TextDecoder()
  let buffer = ""
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true })
    let newline = buffer.indexOf("\n")
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf("\n")
      if (!line.startsWith("data:")) continue
      const data = line.slice(5).trim()
      if (data === "[DONE]") return
      yield JSON.parse(data) as Chunk
    }
  }
}

/**
 * Streaming Chat Completions with tools over plain `fetch`. Sends no temperature/penalties (ignored by the
 * target models) and returns the assistant message with its `reasoning_content`, which must be sent back
 * verbatim on later turns or tool requests fail.
 */
export function openAiCompatibleProvider(opts: OpenAiCompatibleOptions): LlmProvider {
  const doFetch = opts.fetch ?? globalThis.fetch
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`
  return {
    id: "openai-compatible",
    model: opts.model,
    async *stream(req: LlmRequest): AsyncGenerator<LlmEvent> {
      const messages: ({ role: "system"; content: string } | ChatMessage)[] = [
        { role: "system", content: req.system },
        ...req.messages,
      ]
      const res = await doFetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: opts.model,
          messages,
          ...(req.tools.length ? { tools: req.tools } : {}),
          reasoning_effort: req.effort,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: req.signal,
      })
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "")
        throw new LlmError(res.status, `LLM request failed (${res.status}): ${text.slice(0, 300)}`)
      }
      let content = ""
      let reasoning = ""
      let usage: unknown
      const calls: ToolCall[] = []
      for await (const chunk of sseData(res.body)) {
        if (chunk.usage) usage = chunk.usage
        const delta = chunk.choices?.[0]?.delta
        if (!delta) continue
        if (delta.reasoning_content) {
          reasoning += delta.reasoning_content
          yield { type: "reasoning", delta: delta.reasoning_content }
        }
        if (delta.content) {
          content += delta.content
          yield { type: "text", delta: delta.content }
        }
        for (const part of delta.tool_calls ?? []) {
          const call = calls[part.index] ?? {
            id: "",
            type: "function",
            function: { name: "", arguments: "" },
          }
          calls[part.index] = call
          if (part.id) call.id = part.id
          if (part.function?.name) call.function.name += part.function.name
          if (part.function?.arguments) call.function.arguments += part.function.arguments
        }
      }
      const toolCalls = calls.filter(Boolean)
      yield {
        type: "done",
        message: {
          role: "assistant",
          content: content || null,
          ...(reasoning ? { reasoning_content: reasoning } : {}),
          ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
        },
        usage,
      }
    },
  }
}
