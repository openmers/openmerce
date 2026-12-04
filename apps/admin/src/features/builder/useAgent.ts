import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { api, orpc } from "../../lib/api"
import { noteAgentChange } from "./agentChanges"

/** Text and reasoning streamed by the running loop, not yet persisted. */
export type LiveTurn = { text: string; reasoning: string }

const EMPTY: LiveTurn = { text: "", reasoning: "" }

/**
 * Agent state of the chat: configuration, the admin's sessions, the open session's persisted transcript and
 * the live stream of a running loop. On reconnect the persisted transcript is loaded first, then the stream
 * resumes from the server's current state.
 */
export function useAgent(sessionId?: string) {
  const queryClient = useQueryClient()
  const status = useQuery(orpc.admin.agent.status.queryOptions())
  const configured = status.data?.configured === true
  const sessions = useQuery({
    ...orpc.admin.agent.sessions.list.queryOptions(),
    enabled: configured,
  })
  const transcript = useQuery({
    ...orpc.admin.agent.sessions.get.queryOptions({ input: { id: sessionId ?? "" } }),
    enabled: configured && Boolean(sessionId),
  })
  const [live, setLive] = useState<LiveTurn>(EMPTY)
  const running = transcript.data?.session.status === "running"

  useEffect(() => {
    if (!sessionId || !running) return
    const controller = new AbortController()
    const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.admin.agent.key() })
    void (async () => {
      try {
        const events = await api.admin.agent.events({ sessionId }, { signal: controller.signal })
        for await (const event of events) {
          if (event.type === "text") setLive((l) => ({ ...l, text: l.text + event.delta }))
          else if (event.type === "reasoning") {
            setLive((l) => ({ ...l, reasoning: l.reasoning + event.delta }))
          } else {
            // A persisted step replaces the streamed preview.
            setLive(EMPTY)
            noteAgentChange()
            await refresh()
          }
        }
      } catch {
        // Aborted or dropped: the persisted transcript stays; the next load resumes.
      }
    })()
    return () => controller.abort()
  }, [sessionId, running, queryClient])

  const send = useMutation({
    mutationFn: (text: string) => api.admin.agent.send({ sessionId: sessionId ?? "", text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.admin.agent.key() }),
  })
  const undo = useMutation({
    mutationFn: (messageSeq: number) =>
      api.admin.agent.undo({ sessionId: sessionId ?? "", messageSeq }),
    onSuccess: () => {
      noteAgentChange()
      return queryClient.invalidateQueries({ queryKey: orpc.admin.agent.key() })
    },
  })
  const approve = useMutation({
    mutationFn: (input: { callId: string; decision: "approve" | "reject" }) =>
      api.admin.agent.approve({ sessionId: sessionId ?? "", ...input }),
    onSuccess: () => {
      noteAgentChange()
      return queryClient.invalidateQueries({ queryKey: orpc.admin.agent.key() })
    },
  })
  const create = useMutation({ mutationFn: () => api.admin.agent.sessions.create({}) })

  return { status, configured, sessions, transcript, live, running, send, create, undo, approve }
}
