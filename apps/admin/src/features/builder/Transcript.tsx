import type { ApiClient } from "../../lib/api"
import { ChatMessage, ReasoningCard, ToolCallCard } from "./ChatParts"
import type { LiveTurn } from "./useAgent"

type View = Awaited<ReturnType<ApiClient["admin"]["agent"]["sessions"]["get"]>>

// `role` here is the chat side, not an ARIA role.
const AGENT = "agent" as const

const toolStatus = (status: string) =>
  status === "done" ? "done" : status === "failed" ? "failed" : "running"

/** Persisted turns with their tool calls, then the text the running loop is still streaming. */
export function Transcript({ view, live }: { view: View; live: LiveTurn }) {
  return (
    <>
      {view.messages.map((m) => (
        <div key={m.seq} className="flex flex-col gap-2">
          {m.reasoning && <ReasoningCard>{m.reasoning}</ReasoningCard>}
          {view.toolCalls
            .filter((call) => call.messageSeq === m.seq)
            .map((call) => (
              <ToolCallCard
                key={call.callId}
                name={call.name}
                status={toolStatus(call.status)}
                input={call.input.length > 120 ? `${call.input.slice(0, 120)}…` : call.input}
              >
                {call.resultSummary}
              </ToolCallCard>
            ))}
          {m.text && (
            <ChatMessage role={m.role === "user" ? "user" : "agent"}>{m.text}</ChatMessage>
          )}
        </div>
      ))}
      {live.reasoning && <ReasoningCard>{live.reasoning}</ReasoningCard>}
      {live.text && <ChatMessage role={AGENT}>{live.text}</ChatMessage>}
    </>
  )
}
