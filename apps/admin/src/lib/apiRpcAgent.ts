import { client, procedure, unwrap } from "./apiRpcShared"

const auth = client.admin.auth
const setup = client.admin.setup
const agent = client.admin.agent

/** One live loop event (`agentEventSchema` in the contract); the stream ends with `done`. */
export type AgentEvent =
  | { type: "text" | "reasoning"; delta: string }
  | { type: "step" }
  | { type: "done"; status: "idle" | "error" | "awaiting_approval" }

/**
 * Live events of a running session over SSE (`POST /rpc/admin/agent/events`, one JSON event per
 * `data:` line). Errors before the stream starts throw `RpcError` like any other route.
 */
async function* events(sessionId: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
  const res = (await agent.events.$post({ json: { sessionId } }, { init: { signal } })) as Response
  if (!res.ok || !res.body) {
    await unwrap(res)
    return
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    buffer += value
    const frames = buffer.split("\n\n")
    buffer = frames.pop() ?? ""
    for (const frame of frames) {
      for (const line of frame.split("\n")) {
        if (line.startsWith("data:")) yield JSON.parse(line.slice(5).trim()) as AgentEvent
      }
    }
  }
}

export const agentRpc = {
  auth: {
    login: procedure(["admin", "auth", "login"], auth.login),
    logout: procedure(["admin", "auth", "logout"], auth.logout),
    acceptInvite: procedure(["admin", "auth", "acceptInvite"], auth.acceptInvite),
    changePassword: procedure(["admin", "auth", "changePassword"], auth.changePassword),
    requestPasswordReset: procedure(
      ["admin", "auth", "requestPasswordReset"],
      auth.requestPasswordReset,
    ),
    resetPassword: procedure(["admin", "auth", "resetPassword"], auth.resetPassword),
  },
  setup: {
    create: procedure(["admin", "setup", "create"], setup.create),
    taxCountries: procedure(["admin", "setup", "taxCountries"], setup.taxCountries),
  },
  agent: {
    key: () => [["admin", "agent"]],
    status: procedure(["admin", "agent", "status"], agent.status),
    sessions: {
      list: procedure(["admin", "agent", "sessions", "list"], agent.sessions.list),
      create: procedure(["admin", "agent", "sessions", "create"], agent.sessions.create),
      get: procedure(["admin", "agent", "sessions", "get"], agent.sessions.get),
    },
    send: procedure(["admin", "agent", "send"], agent.send),
    events,
    undo: procedure(["admin", "agent", "undo"], agent.undo),
    approve: procedure(["admin", "agent", "approve"], agent.approve),
  },
}
