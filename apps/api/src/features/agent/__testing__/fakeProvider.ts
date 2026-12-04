import type { ChatMessage, LlmProvider, LlmRequest, ToolCall } from "../providers/types"

type Reply = { text?: string; reasoning?: string; calls?: [name: string, args: string][] }

/** Scripted provider: one reply per model call; records every request. `gate` delays the first reply. */
export function fakeProvider(replies: Reply[], gate?: Promise<void>) {
  const requests: LlmRequest[] = []
  const provider: LlmProvider = {
    id: "fake",
    model: "fake-model",
    async *stream(req) {
      requests.push({ ...req, messages: [...req.messages] })
      if (gate) await gate
      const reply = replies[requests.length - 1] ?? { text: "done" }
      if (reply.reasoning) yield { type: "reasoning", delta: reply.reasoning }
      if (reply.text) yield { type: "text", delta: reply.text }
      const calls: ToolCall[] = (reply.calls ?? []).map(([name, args], i) => ({
        id: `call_${requests.length}_${i}`,
        type: "function",
        function: { name, arguments: args },
      }))
      const message: Extract<ChatMessage, { role: "assistant" }> = {
        role: "assistant",
        content: reply.text ?? null,
        ...(reply.reasoning ? { reasoning_content: reply.reasoning } : {}),
        ...(calls.length ? { tool_calls: calls } : {}),
      }
      yield { type: "done", message }
    },
  }
  return { provider, requests }
}
