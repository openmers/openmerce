import { Button } from "@openmers/ui"
import { Undo2 } from "lucide-react"
import type { ApiClient } from "../../lib/api"
import { ChatMessage, ReasoningCard, ToolCallCard } from "./ChatParts"
import type { LiveTurn } from "./useAgent"

type View = Awaited<ReturnType<ApiClient["admin"]["agent"]["sessions"]["get"]>>

// `role` here is the chat side, not an ARIA role.
const AGENT = "agent" as const

const toolStatus = (status: string) =>
  status === "done" ? "done" : status === "failed" ? "failed" : "running"

/** Persisted turns with their tool calls, then the text the running loop is still streaming. */
export function Transcript({
  view,
  live,
  onUndo,
  undoPending,
}: {
  view: View
  live: LiveTurn
  onUndo?: (messageSeq: number) => void
  undoPending?: boolean
}) {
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
          {m.role === "user" && m.undoable && onUndo && (
            <Button
              type="button"
              size="small"
              variant="transparent"
              className="self-end"
              disabled={undoPending}
              onClick={() => onUndo(m.seq)}
            >
              <Undo2 aria-hidden size={14} />
              Undo
            </Button>
          )}
        </div>
      ))}
      {live.reasoning && <ReasoningCard>{live.reasoning}</ReasoningCard>}
      {live.text && <ChatMessage role={AGENT}>{live.text}</ChatMessage>}
    </>
  )
}
