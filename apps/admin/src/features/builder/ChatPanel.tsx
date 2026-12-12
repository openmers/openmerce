import { Alert, Button, Text, Textarea } from "@openmers/ui"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { Transcript } from "./Transcript"
import { useAgent } from "./useAgent"

/** Left column: sessions, transcript, composer. Store and Admin tabs keep working without an agent. */
export function ChatPanel({ sessionId }: { sessionId?: string }) {
  const [draft, setDraft] = useState("")
  const navigate = useNavigate()
  const agent = useAgent(sessionId)
  const { configured, running } = agent
  const awaiting = agent.transcript.data?.session.status === "awaiting_approval"
  const canSend =
    configured &&
    Boolean(sessionId) &&
    !running &&
    !awaiting &&
    !agent.send.isPending &&
    draft.trim().length > 0
  const sessions = agent.sessions.data?.items ?? []
  const current = sessions.find((s) => s.id === sessionId)

  async function newSession() {
    // A failed create is shown through `agent.create.isError`.
    const created = await agent.create.mutateAsync().catch(() => null)
    if (!created) return
    const { id } = created
    await agent.sessions.refetch()
    await navigate({ to: "/s/$sessionId", params: { sessionId: id }, search: (prev) => prev })
  }

  function submit() {
    if (!canSend) return
    agent.send.mutate(draft.trim(), { onSuccess: () => setDraft("") })
  }

  return (
    <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <Text size="small" weight="plus">
          {current?.title ?? (sessionId ? `Session ${sessionId}` : "New session")}
        </Text>
        <Button
          type="button"
          size="small"
          variant="transparent"
          disabled={!configured || agent.create.isPending}
          onClick={() => void newSession()}
        >
          New
        </Button>
      </div>
      {sessions.length === 0 ? (
        <Text size="small" className="border-b px-3 py-2 text-muted-foreground">
          No sessions yet.
        </Text>
      ) : (
        <nav aria-label="Sessions" className="flex max-h-32 flex-col overflow-y-auto border-b p-1">
          {sessions.map((s) => (
            <Button
              key={s.id}
              type="button"
              size="small"
              variant={s.id === sessionId ? "secondary" : "transparent"}
              className="justify-start"
              onClick={() =>
                void navigate({
                  to: "/s/$sessionId",
                  params: { sessionId: s.id },
                  search: (p) => p,
                })
              }
            >
              {s.title}
            </Button>
          ))}
        </nav>
      )}
      <div
        role="log"
        aria-label="Messages"
        aria-busy={running}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
      >
        {!agent.status.isPending && !configured && (
          <Alert variant="warning">
            <Text size="small" weight="plus">
              No LLM key configured
            </Text>
            <Text size="small" className="text-muted-foreground">
              The agent needs an OpenAI-compatible endpoint and its API key (bring your own key),
              set in the server's environment. Sending is off until then; the Store and Admin tabs
              work without it.
            </Text>
          </Alert>
        )}
        {configured && !sessionId && (
          <Text size="small" className="text-muted-foreground">
            Start a new session to ask about your store.
          </Text>
        )}
        {agent.transcript.data && (
          <Transcript
            view={agent.transcript.data}
            live={agent.live}
            onUndo={(messageSeq) => agent.undo.mutate(messageSeq)}
            undoPending={agent.undo.isPending}
            onApprove={(callId) => agent.approve.mutate({ callId, decision: "approve" })}
            onReject={(callId) => agent.approve.mutate({ callId, decision: "reject" })}
            approvalPending={agent.approve.isPending}
          />
        )}
        {awaiting && (
          <Text size="small" className="text-muted-foreground">
            Review the pending action below to continue.
          </Text>
        )}
        {agent.transcript.data?.session.status === "error" && (
          <Alert variant="error">
            <Text size="small">The agent stopped with an error. Send a message to try again.</Text>
          </Alert>
        )}
        {agent.create.isError && (
          <Alert variant="error">
            <Text size="small">A new session could not be started.</Text>
          </Alert>
        )}
        {agent.send.isError && (
          <Alert variant="error">
            <Text size="small">The message could not be sent.</Text>
          </Alert>
        )}
      </div>
      <form
        className="flex flex-col gap-2 border-t p-3"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Textarea
          aria-label="Message"
          placeholder="Ask the agent…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={!configured || !sessionId || awaiting}
        />
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="small" variant="transparent" disabled>
            Attach
          </Button>
          <div className="flex gap-2">
            <Button type="button" size="small" variant="secondary" disabled>
              Build
            </Button>
            <Button type="submit" size="small" disabled={!canSend}>
              {running ? "Working…" : "Send"}
            </Button>
          </div>
        </div>
      </form>
    </section>
  )
}
