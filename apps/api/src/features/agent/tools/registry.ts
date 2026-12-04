import { type AgentToolMeta, getAgentTool } from "@openmers/contract"
import { ORPCError } from "@orpc/server"
import type { ToolDef } from "../providers/types"
import { toolParameters, truncate } from "./schema"

type Proc = { "~orpc": { meta: Record<PropertyKey, unknown>; inputSchema?: unknown } }

export type AgentTool = { name: string; path: string[]; risk: AgentToolMeta["risk"]; def: ToolDef }

/** Calls the real procedure at `path` with the user's own context (permissions apply). */
export type Invoke = (path: readonly string[], input: unknown) => Promise<unknown>

export type ToolResult = { ok: boolean; content: string; summary: string }

/**
 * Agent tools generated from the Admin contract: only procedures with `agentTool` meta (allow list).
 * Sorted by name so the list is identical on every request (prompt cache prefix, §8.2).
 */
export function agentTools(admin: object): AgentTool[] {
  const out: AgentTool[] = []
  const walk = (node: object, path: string[]) => {
    if ("~orpc" in node) {
      const meta = getAgentTool(node as Proc)
      if (!meta) return
      const name = path.join("_")
      const parameters = toolParameters((node as Proc)["~orpc"].inputSchema)
      const def: ToolDef = {
        type: "function",
        function: { name, description: meta.summary, parameters },
      }
      out.push({ name, path: ["admin", ...path], risk: meta.risk, def })
      return
    }
    for (const [key, child] of Object.entries(node)) {
      if (child && typeof child === "object") walk(child, [...path, key])
    }
  }
  walk(admin, [])
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

function summarize(data: unknown): string {
  if (Array.isArray(data)) return `${data.length} rows`
  const items = (data as { items?: unknown } | null)?.items
  return Array.isArray(items) ? `${items.length} rows` : "ok"
}

const fail = (code: string, message: string): ToolResult => ({
  ok: false,
  content: JSON.stringify({ error: { code, message } }),
  summary: `error: ${code}`,
})

/**
 * Runs one tool call. Errors (403, 404, invalid input) become a tool result the model can read, never a
 * crash of the loop. Output is wrapped as `data` so the prompt can tell it apart from instructions (§9).
 */
export async function runTool(
  tools: readonly AgentTool[],
  invoke: Invoke,
  name: string,
  args: string,
): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return fail("UNKNOWN_TOOL", `no tool named ${name}`)
  // shortcut: step 1 exposes read tools only; write/approval handling arrives with the write tools.
  if (tool.risk !== "read") return fail("NOT_ALLOWED", "only read tools run in this version")
  let input: unknown
  try {
    input = args.trim() ? JSON.parse(args) : {}
  } catch {
    return fail("INVALID_INPUT", "arguments are not valid JSON")
  }
  try {
    const data = await invoke(tool.path, input)
    return { ok: true, content: JSON.stringify({ data: truncate(data) }), summary: summarize(data) }
  } catch (error) {
    if (error instanceof ORPCError) return fail(error.code, error.message)
    return fail("INTERNAL", "the tool failed")
  }
}
