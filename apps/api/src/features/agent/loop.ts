import {
  appendAgentMessage,
  finishAgentToolCall,
  listAgentMessages,
  type Platform,
  recordAgentToolCall,
  releaseAgentSession,
  setAgentToolUndo,
} from "@openmers/core"
import { type AgentEvent, publish as busPublish } from "./bus"
import { SYSTEM_PROMPT } from "./prompt"
import type { ChatMessage, Effort, LlmEvent, LlmProvider } from "./providers/types"
import { type AgentTool, type Invoke, runTool, type ToolResult } from "./tools/registry"

export const MAX_STEPS = 8
export const MAX_TOOL_CALLS = 12

export type LoopDeps = {
  platform: Pick<Platform, "atomic" | "batch">
  provider: LlmProvider
  tools: readonly AgentTool[]
  invoke: Invoke
  effort: Effort
  now: () => number
  maxSteps?: number
  maxToolCalls?: number
  publish?: (sessionId: number, event: AgentEvent) => void
  log?: (message: string, error: unknown) => void
}

export type Held = { sessionId: number; token: string }

export type LoopEnd = "idle" | "error" | "awaiting_approval"

const limitReached: ToolResult = {
  ok: false,
  content: JSON.stringify({
    error: { code: "LIMIT_EXCEEDED", message: "tool call limit for this turn" },
  }),
  summary: "error: LIMIT_EXCEEDED",
}

/**
 * One turn of the agent (§8.1), run after the caller won the session lock and stored the user message.
 * Every model reply and tool result is persisted before the next step; the LLM call is never inside
 * `atomic()`. Destructive, money and external calls are parked for an approval card and are not run.
 * Always releases the lock and ends with a `done` event.
 */
export async function runLoop(deps: LoopDeps, held: Held): Promise<LoopEnd> {
  const p = deps.platform
  const emit = (event: AgentEvent) => (deps.publish ?? busPublish)(held.sessionId, event)
  const maxToolCalls = deps.maxToolCalls ?? MAX_TOOL_CALLS
  let status: LoopEnd = "idle"
  let calls = 0
  try {
    for (let step = 0; step < (deps.maxSteps ?? MAX_STEPS) && calls <= maxToolCalls; step += 1) {
      const history = (await listAgentMessages(p, held.sessionId)).map(
        (m) => m.content as ChatMessage,
      )
      let done: Extract<LlmEvent, { type: "done" }> | undefined
      for await (const event of deps.provider.stream({
        system: SYSTEM_PROMPT,
        messages: history,
        tools: deps.tools.map((t) => t.def),
        effort: deps.effort,
      })) {
        if (event.type === "done") done = event
        else emit(event)
      }
      if (!done) throw new Error("the model stream ended without a message")
      const message = done.message
      const seq = await appendAgentMessage(
        p,
        held,
        { role: "assistant", content: message, usage: done.usage },
        deps.now(),
      )
      emit({ type: "step" })
      if (!message.tool_calls?.length) break

      let pending = false
      for (const call of message.tool_calls) {
        calls += 1
        const { name, arguments: args } = call.function
        const risk = deps.tools.find((t) => t.name === name)?.risk ?? "read"
        const needsApproval = risk === "destructive" || risk === "money" || risk === "external"
        await recordAgentToolCall(
          p,
          held,
          {
            messageSeq: seq,
            callId: call.id,
            name,
            input: args,
            risk,
            status: needsApproval ? "pending_approval" : "running",
          },
          deps.now(),
        )
        emit({ type: "step" })
        // No invoke and no tool message yet: the approve route finishes this call with the card's user.
        if (needsApproval) {
          pending = true
          continue
        }
        // Every call gets a result, even over the cap: the next request needs one per tool call id.
        const result =
          calls > maxToolCalls ? limitReached : await runTool(deps.tools, deps.invoke, name, args)
        await finishAgentToolCall(
          p,
          held,
          { callId: call.id, status: result.ok ? "done" : "failed", resultSummary: result.summary },
          deps.now(),
        )
        if (result.ok && result.undo !== undefined) {
          await setAgentToolUndo(p, held, { callId: call.id, undo: result.undo }, deps.now())
        }
        const content = { role: "tool", tool_call_id: call.id, content: result.content }
        await appendAgentMessage(p, held, { role: "tool", content }, deps.now())
        emit({ type: "step" })
      }
      if (pending) {
        status = "awaiting_approval"
        break
      }
    }
  } catch (error) {
    status = "error"
    deps.log?.("agent loop failed", error)
  } finally {
    await releaseAgentSession(p, { id: held.sessionId, token: held.token, status }, deps.now())
    emit({ type: "done", status })
  }
  return status
}
