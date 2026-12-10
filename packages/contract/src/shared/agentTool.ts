import type { AgentToolMeta } from "./procedure"

export type { AgentToolMeta } from "./procedure"

/** Agent exposure for `.meta(...)`: only procedures carrying it become agent tools (allow list). */
export function agentTool(meta: AgentToolMeta): { agentTool: AgentToolMeta } {
  return { agentTool: meta }
}

/** The procedure's agent meta; `undefined` = not available to the agent. */
export function getAgentTool(procedure: { agentTool?: AgentToolMeta }): AgentToolMeta | undefined {
  return procedure.agentTool
}
