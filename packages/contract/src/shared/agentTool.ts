import { defineMeta } from "@orpc/contract"

/**
 * Agent exposure of an Admin procedure (07-istemciler/05-agentic-builder §4). Only procedures carrying this
 * meta become agent tools (allow list); `risk` decides whether a call runs directly or needs approval.
 */
export type AgentToolMeta = {
  risk: "read" | "write" | "destructive" | "money" | "external"
  /** One line for the model: what the tool does. */
  summary: string
  /** Tool name override; by default it is the procedure path joined with `_`. */
  name?: string
}

const [agentToolMeta, readAgentToolMeta] = defineMeta(
  "agentTool",
  (incoming: AgentToolMeta) => incoming,
)

export const agentTool = agentToolMeta

/** The procedure's agent meta; `undefined` = not available to the agent. */
export const getAgentTool = readAgentToolMeta
