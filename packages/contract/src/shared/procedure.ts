import type { z } from "zod"

/**
 * Access declaration of an Admin procedure (`06-guvenlik-ve-yetki`: every handler declares the permission it needs).
 * - `<entity>:<action>`: session + this permission.
 * - `"session"`: only a valid admin session (e.g. `admin.me`).
 * - `"public"`: no session (setup, login, logout); the setup gate still applies.
 */
export type AdminAccess = `${string}:${string}` | "session" | "public"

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

/** Declaration-only meta a procedure can carry besides its schemas. */
export type ProcedureMeta = { access?: AdminAccess; agentTool?: AgentToolMeta }

type Schema = z.ZodType | undefined

/**
 * One contract procedure as plain data: input/output Zod schemas plus access and agent meta. The chain
 * (`.meta().input().output()`) only builds the declaration; the Hono routes and the agent read it.
 */
export class Procedure<I extends Schema = undefined, O extends Schema = undefined> {
  constructor(
    readonly access: AdminAccess | undefined,
    readonly agentTool: AgentToolMeta | undefined,
    readonly inputSchema: I,
    readonly outputSchema: O,
  ) {}

  meta(meta: ProcedureMeta): Procedure<I, O> {
    const { access = this.access, agentTool = this.agentTool } = meta
    return new Procedure(access, agentTool, this.inputSchema, this.outputSchema)
  }

  input<T extends z.ZodType>(schema: T): Procedure<T, O> {
    return new Procedure(this.access, this.agentTool, schema, this.outputSchema)
  }

  output<T extends z.ZodType>(schema: T): Procedure<I, T> {
    return new Procedure(this.access, this.agentTool, this.inputSchema, schema)
  }
}

/** Any procedure, whatever its schemas. */
export type AnyProcedure = Procedure<Schema, Schema>

/** Starting point of a Shop procedure (no access meta: the Shop surface is public or customer-session). */
export const procedure = new Procedure(undefined, undefined, undefined, undefined)

export function isProcedure(value: unknown): value is AnyProcedure {
  return value instanceof Procedure
}

/** Callable shape of one procedure: input as the schema accepts it, output as it parses. */
export type ProcedureCall<P> =
  P extends Procedure<infer I, infer O>
    ? (
        ...input: I extends z.ZodType ? [input: z.input<I>] : [input?: undefined]
      ) => Promise<O extends z.ZodType ? z.output<O> : unknown>
    : never

/** Callable shape of a contract tree (`ShopClient`, form input/output types). */
export type ContractClient<T> = {
  [K in keyof T]: T[K] extends AnyProcedure ? ProcedureCall<T[K]> : ContractClient<T[K]>
}
