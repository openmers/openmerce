import { contract } from "@openmers/contract"
import { findAgentSession } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { type Held, runLoop } from "../../features/agent/loop"
import type { AgentRuntime } from "../../features/agent/runtime"
import { type AgentTool, agentTools, type Invoke } from "../../features/agent/tools/registry"
import type { ApiContext } from "../../orpc/base"
import { rpcAdminRoutes, rpcInvoker } from "../../rpc"

let tools: AgentTool[] | undefined

/** Built on first use: the RPC app registers these agent routes, so its route list is not ready at import. */
export function agentToolList(): AgentTool[] {
  tools ??= agentTools(contract.admin, rpcAdminRoutes)
  return tools
}

export function adminId(context: ApiContext): number {
  if (!context.admin) throw new ORPCError("UNAUTHENTICATED")
  return context.admin.id
}

export async function ownSession(context: ApiContext, publicId: string) {
  const session = await findAgentSession(context.platform, {
    publicId,
    adminUserId: adminId(context),
  })
  if (!session) throw new ORPCError("NOT_FOUND")
  return session
}

/**
 * Tool calls go through the Hono RPC app with the sender's own request context, so the route guard
 * re-checks the session and the route's permission on every call (§1). Response headers of these
 * background calls are dropped.
 */
export function invokerFor(context: ApiContext): Invoke {
  return rpcInvoker(context)
}

/** Starts one turn in the background; the caller has already won the session lock. */
export function startLoop(context: ApiContext, held: Held, agent: AgentRuntime): void {
  // The loop outlives this request: the browser follows it via `events` and reloads with `sessions.get`.
  // shortcut: runs in this process; a crash leaves the session locked until the stale timeout, resume from
  // the job queue comes with write tools.
  void runLoop(
    {
      platform: context.platform,
      provider: agent.provider,
      tools: agentToolList(),
      invoke: invokerFor(context),
      effort: agent.effort,
      now: Date.now,
      log: agent.log,
    },
    held,
  )
}
