import { zValidator } from "@hono/zod-validator"
import type { AnySchema, ErrorMap, ProcedureContract } from "@orpc/server"
import { type ZodObject, type ZodType, z } from "zod"
import { invalidInput, jsonInput } from "./adminRoute"

type Procedure = ProcedureContract<AnySchema, AnySchema, ErrorMap>

type InputOf<P> =
  P extends ProcedureContract<infer I extends ZodType, AnySchema, ErrorMap> ? I : never

/** JSON body validator of a Shop route, from its contract procedure's input schema. */
export function shopInput<P extends Procedure>(procedure: P) {
  return jsonInput(procedure["~orpc"].inputSchemas?.at(-1) as InputOf<P>)
}

/**
 * Output filter of a Shop route: parses the value through the contract output schema, so a field
 * the schema does not list (an internal id) never reaches the public response.
 */
export function shopOutput(procedure: Procedure) {
  const schema = procedure["~orpc"].outputSchemas?.at(-1) as ZodType | undefined
  if (!schema) throw new Error("shop contract procedure without output schema")
  return <T>(value: T): T => schema.parse(value) as T
}

/** What a public GET route declares for `/api/openapi.json`. */
export type ShopGetDoc = { input?: ZodObject; output: ZodType }

const DOC = Symbol("shopGet")

type Tagged = { [DOC]?: ShopGetDoc }

type QueryOf<P> =
  P extends ProcedureContract<infer I extends ZodType, AnySchema, ErrorMap> ? I : ZodObject<{}>

/** Wrapper-free zod kind of a field (`optional`/`default`/`nullable` unwrapped). */
function kindOf(schema: ZodType): string {
  let def = schema._zod.def as { type: string; innerType?: ZodType }
  while (def.innerType) def = def.innerType._zod.def as { type: string; innerType?: ZodType }
  return def.type
}

/**
 * Query string → input object, typed by the schema's fields: `name[]` / `name[0]` / repeated `name`
 * collect into an array field, numeric strings become numbers and `true`/`false` booleans.
 */
export function fromQuery(raw: Record<string, string | string[]>, shape: Record<string, ZodType>) {
  const lists = new Map<string, string[]>()
  for (const [key, value] of Object.entries(raw)) {
    const name = key.replace(/\[[^\]]*\]$/, "")
    lists.set(name, [...(lists.get(name) ?? []), ...[value].flat()])
  }
  const out: Record<string, unknown> = {}
  for (const [name, values] of lists) {
    const field = shape[name]
    const kind = field ? kindOf(field) : "unknown"
    if (kind === "array") {
      out[name] = values
      continue
    }
    const value = values.length === 1 ? values[0] : values
    if (kind === "number" && typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) {
      out[name] = Number(value)
    } else if (kind === "boolean" && (value === "true" || value === "false")) {
      out[name] = value === "true"
    } else {
      out[name] = value
    }
  }
  return out
}

/**
 * Query validator of a public Shop GET route, from its contract procedure's input schema (an empty
 * object when it has none). Tagged with the input and output schemas so `openApiDocument` lists it.
 */
export function shopQuery<P extends Procedure>(procedure: P) {
  const input = (procedure["~orpc"].inputSchemas?.at(-1) ?? z.object({})) as ZodObject
  const output = procedure["~orpc"].outputSchemas?.at(-1) as ZodType | undefined
  if (!output) throw new Error("shop contract procedure without output schema")
  const schema = z.preprocess(
    (raw) => fromQuery(raw as Record<string, string | string[]>, input.shape),
    input as unknown as QueryOf<P>,
  )
  return Object.assign(zValidator("query", schema, invalidInput), {
    [DOC]: { input, output } satisfies ShopGetDoc,
  })
}

/** Declared doc of every tagged GET route of `app`, keyed by its path. */
export function shopGetDocs(app: { routes: { method: string; path: string; handler: unknown }[] }) {
  const out = new Map<string, ShopGetDoc>()
  for (const route of app.routes) {
    const doc = (route.handler as Tagged)[DOC]
    if (doc && route.method === "GET") out.set(route.path, doc)
  }
  return out
}
