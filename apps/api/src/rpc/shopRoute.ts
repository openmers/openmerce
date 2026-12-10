import type { AnySchema, ErrorMap, ProcedureContract } from "@orpc/server"
import type { ZodType } from "zod"
import { jsonInput } from "./adminRoute"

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
