import { Button } from "@openmers/ui"
import { Undo2 } from "@openmers/ui/icons"
import type { ApiClient } from "../../lib/api"
import { ApprovalCard } from "./ApprovalCard"
import { ChatMessage, ReasoningCard, ToolCallCard } from "./ChatParts"
import type { LiveTurn } from "./useAgent"

type View = Awaited<ReturnType<ApiClient["admin"]["agent"]["sessions"]["get"]>>

// `role` here is the chat side, not an ARIA role.
const AGENT = "agent" as const

// A rejected call never ran; show it as failed rather than still running.
const toolStatus = (status: string) =>
  status === "done" ? "done" : status === "failed" || status === "rejected" ? "failed" : "running"

/** Persisted turns with their tool calls, then the text the running loop is still streaming. */
export function Transcript({
  view,
  live,
  onUndo,
  undoPending,
  onApprove,
  onReject,
  approvalPending,
}: {
  view: View
  live: LiveTurn
  onUndo?: (messageSeq: number) => void
  undoPending?: boolean
  onApprove?: (callId: string) => void
  onReject?: (callId: string) => void
  approvalPending?: boolean
}) {
  return (
    <>
      {view.messages.map((m) => (
        <div key={m.seq} className="flex flex-col gap-2">
          {m.reasoning && <ReasoningCard>{m.reasoning}</ReasoningCard>}
          {view.toolCalls
            .filter((call) => call.messageSeq === m.seq)
            .map((call) =>
              call.status === "pending_approval" ? (
                <ApprovalCard
                  key={call.callId}
                  call={call}
                  busy={approvalPending}
                  onApprove={(callId) => onApprove?.(callId)}
                  onReject={(callId) => onReject?.(callId)}
                />
              ) : (
                <ToolCallCard
                  key={call.callId}
                  name={call.name}
                  status={toolStatus(call.status)}
                  input={call.input.length > 120 ? `${call.input.slice(0, 120)}…` : call.input}
                >
                  {call.resultSummary}
                </ToolCallCard>
              ),
            )}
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
