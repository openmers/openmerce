import { contract } from "@openmers/contract"
import { findAgentSession } from "@openmers/core"
import { createRouterClient, ORPCError } from "@orpc/server"
import { type Held, runLoop } from "../../features/agent/loop"
import type { AgentRuntime } from "../../features/agent/runtime"
import { agentTools, type Invoke } from "../../features/agent/tools/registry"
import type { ApiContext } from "../../orpc/base"
import { router } from "../../router"
import { rpcAdminRoutes, rpcInvoker, servedByRpcApp } from "../../rpc"

export const agentToolList = agentTools(contract.admin, rpcAdminRoutes)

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
 * Tool calls go through the real router (or the Hono RPC app for migrated routes) with the sender's own request context, so the root middleware
 * re-checks the session and the procedure's permission on every call (§1). Response headers of these
 * background calls are dropped.
 */
export function invokerFor(context: ApiContext): Invoke {
  const client = createRouterClient(router, { context: { ...context, resHeaders: new Headers() } })
  const rpc = rpcInvoker(context)
  return (path, input) => {
    if (servedByRpcApp(path)) return rpc(path, input)
    const fn = path.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], client)
    return (fn as (input: unknown) => Promise<unknown>)(input)
  }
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
      tools: agentToolList,
      invoke: invokerFor(context),
      effort: agent.effort,
      now: Date.now,
      log: agent.log,
    },
    held,
  )
}
