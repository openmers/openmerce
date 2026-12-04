import { Alert, Button, Text, Textarea } from "@openmers/ui"
import { useState } from "react"

// shortcut: no agent backend exists yet, so the chat is always in its "no LLM key" state; read this from
// the agent settings endpoint once the provider port lands.
const AGENT_CONFIGURED = false

/** Left column: sessions, transcript, composer. Store and Admin tabs keep working without an agent. */
export function ChatPanel({ sessionId }: { sessionId?: string }) {
  const [draft, setDraft] = useState("")
  const canSend = AGENT_CONFIGURED && draft.trim().length > 0

  return (
    <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <Text size="small" weight="plus">
          {sessionId ? `Session ${sessionId}` : "New session"}
        </Text>
        <Button type="button" size="small" variant="transparent" disabled={!AGENT_CONFIGURED}>
          New
        </Button>
      </div>
      <Text size="small" className="border-b px-3 py-2 text-muted-foreground">
        No sessions yet.
      </Text>
      <div
        role="log"
        aria-label="Messages"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
      >
        {!AGENT_CONFIGURED && (
          <Alert variant="warning">
            <Text size="small" weight="plus">
              No LLM key configured
            </Text>
            <Text size="small" className="text-muted-foreground">
              The agent needs an OpenAI-compatible endpoint and its API key (bring your own key),
              stored in the server's secrets. Sending is off until then; the Store and Admin tabs
              work without it.
            </Text>
          </Alert>
        )}
      </div>
      <form
        className="flex flex-col gap-2 border-t p-3"
        onSubmit={(event) => event.preventDefault()}
      >
        <Textarea
          aria-label="Message"
          placeholder="Ask the agent…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={!AGENT_CONFIGURED}
        />
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="small" variant="transparent" disabled={!AGENT_CONFIGURED}>
            Attach
          </Button>
          <div className="flex gap-2">
            <Button type="button" size="small" variant="secondary" disabled>
              Build
            </Button>
            <Button type="submit" size="small" disabled={!canSend}>
              Send
            </Button>
          </div>
        </div>
      </form>
    </section>
  )
}
