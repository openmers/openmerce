import { type AgentToolMeta, getAgentTool } from "@openmers/contract"
import { redactSecrets } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import type { ToolDef } from "../providers/types"
import { enforceDraft } from "./draft"
import type { Invoke } from "./invoke"
import { toolParameters, truncate } from "./schema"
import { captureUndo, readBefore, type UndoRecord } from "./undo"

export type { Invoke } from "./invoke"

// Each `.input()` call adds one entry; the contract uses a single input per procedure.
type Proc = { "~orpc": { meta: Record<PropertyKey, unknown>; inputSchemas?: unknown[] } }

export type AgentTool = { name: string; path: string[]; risk: AgentToolMeta["risk"]; def: ToolDef }

export type ToolResult = {
  ok: boolean
  content: string
  summary: string
  /** Set for write calls: the reversal payload, or `null` when the call cannot be undone. */
  undo?: UndoRecord | null
}

/** Agent meta of a Hono RPC route, keyed by `POST /admin/...` (see `rpc/adminRoute.ts`). */
export type RouteToolMeta = { agentTool?: AgentToolMeta; input?: unknown }

/** Kebab route segments (`post-tags`) map back to the contract's camelCase (`postTags`) tool names. */
const camel = (segment: string) =>
  segment.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())

function toolOf(meta: AgentToolMeta, path: string[], input: unknown): AgentTool {
  const name = meta.name ?? path.join("_")
  const def: ToolDef = {
    type: "function",
    function: { name, description: meta.summary, parameters: toolParameters(input) },
  }
  return { name, path: ["admin", ...path], risk: meta.risk, def }
}

/**
 * Agent tools generated from the Admin contract (only procedures with `agentTool` meta, allow list)
 * and from the Hono RPC routes; a route replaces the contract tool of the same name.
 * Sorted by name so the list is identical on every request (prompt cache prefix, §8.2).
 */
export function agentTools(
  admin: object,
  routes: ReadonlyMap<string, RouteToolMeta> = new Map(),
): AgentTool[] {
  const out = new Map<string, AgentTool>()
  const walk = (node: object, path: string[]) => {
    if ("~orpc" in node) {
      const meta = getAgentTool(node as Proc)
      if (!meta) return
      const tool = toolOf(meta, path, (node as Proc)["~orpc"].inputSchemas?.at(-1))
      out.set(tool.name, tool)
      return
    }
    for (const [key, child] of Object.entries(node)) {
      if (child && typeof child === "object") walk(child, [...path, key])
    }
  }
  walk(admin, [])
  for (const [key, meta] of routes) {
    if (!meta.agentTool) continue
    const tool = toolOf(meta.agentTool, key.split("/").slice(2).map(camel), meta.input)
    out.set(tool.name, tool)
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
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

/** Validation errors name the failing fields so the model can correct its next call. */
function withIssues(error: ORPCError<string, unknown>): string {
  type Issues = { issues?: { path?: unknown[]; message?: string }[] } | undefined
  const issues = (error.data as Issues)?.issues ?? (error.cause as Issues)?.issues
  if (!Array.isArray(issues) || issues.length === 0) return error.message
  const lines = issues
    .slice(0, 10)
    .map((i) => `${(i.path ?? []).join(".") || "(root)"}: ${i.message}`)
  return `${error.message}: ${lines.join("; ")}`
}

const isRisky = (risk: AgentTool["risk"]) => risk !== "read" && risk !== "write"

/** Parses and executes one tool call; the caller has already decided whether the risk allows it. */
async function executeTool(tool: AgentTool, invoke: Invoke, args: string): Promise<ToolResult> {
  let input: unknown
  try {
    input = args.trim() ? JSON.parse(args) : {}
  } catch {
    return fail("INVALID_INPUT", "arguments are not valid JSON")
  }
  if (tool.risk === "write") {
    const guarded = enforceDraft(tool.name, input)
    if ("error" in guarded)
      return fail(guarded.error, "the agent cannot publish; save a draft instead")
    input = guarded.input
  }
  try {
    const before = tool.risk === "write" ? await readBefore(tool.name, invoke, input) : null
    const data = await invoke(tool.path, input)
    if (tool.risk !== "write") {
      return {
        ok: true,
        content: redactSecrets(JSON.stringify({ data: truncate(data) })),
        summary: summarize(data),
      }
    }
    const undo = captureUndo(tool.name, input, before, data)
    const summary = undo ? summarize(data) : `${summarize(data)} (not undoable)`
    return {
      ok: true,
      content: redactSecrets(JSON.stringify({ data: truncate(data) })),
      summary,
      undo,
    }
  } catch (error) {
    if (error instanceof ORPCError) return fail(error.code, withIssues(error))
    return fail("INTERNAL", "the tool failed")
  }
}

/**
 * Runs one tool call from the loop. Errors (403, 404, invalid input) become a tool result the model can
 * read, never a crash of the loop. Risky tools are parked before reaching this function; the guard here
 * keeps the model path unable to run them even if that check regresses.
 */
export async function runTool(
  tools: readonly AgentTool[],
  invoke: Invoke,
  name: string,
  args: string,
): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return fail("UNKNOWN_TOOL", `no tool named ${name}`)
  if (isRisky(tool.risk)) throw new Error(`${name} needs user approval and cannot run in the loop`)
  return executeTool(tool, invoke, args)
}

/** Runs an approved call; only the approve route uses this, with the approver's own context. */
export async function runApprovedTool(
  tools: readonly AgentTool[],
  invoke: Invoke,
  name: string,
  args: string,
): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return fail("UNKNOWN_TOOL", `no tool named ${name}`)
  return executeTool(tool, invoke, args)
}
