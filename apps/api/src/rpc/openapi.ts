import { z } from "zod"
import { shopGetDocs } from "./shopRoute"

type JsonSchema = { properties?: Record<string, unknown>; required?: string[] }

const errorSchema = {
  type: "object",
  required: ["code", "message"],
  properties: { code: { type: "string" }, message: { type: "string" }, data: {} },
}

/** `/catalog/resolve-slug` → `catalogResolveSlug`. */
function operationId(path: string): string {
  return path
    .split(/[/-]/)
    .filter(Boolean)
    .map((part, i) => (i === 0 ? part : part[0]?.toUpperCase() + part.slice(1)))
    .join("")
}

/**
 * OpenAPI 3.1 document of the public GET routes of `app` (served under `/api`): only routes tagged by
 * `shopQuery` are listed, so no Admin route can appear. Outputs go to `components.schemas`, which also
 * holds the shared and recursive parts (`$ref` to `#/components/schemas/...`).
 */
export function openApiDocument(app: Parameters<typeof shopGetDocs>[0]) {
  const docs = shopGetDocs(app)
  const registry = z.registry<{ id: string }>()
  const outputIds = new Map<z.ZodType, string>()
  for (const [path, doc] of docs) {
    if (outputIds.has(doc.output)) continue
    const id = `${operationId(path)}Output`
    outputIds.set(doc.output, id)
    registry.add(doc.output, { id })
  }
  const generated = z.toJSONSchema(registry, {
    io: "output",
    uri: (id) => `#/components/schemas/${id}`,
    unrepresentable: "any",
  }).schemas as Record<string, { $defs?: Record<string, unknown> }>
  // Recursive/shared parts land in `__shared.$defs`; hoist them so every `$ref` is a plain component.
  const { __shared, ...named } = generated
  const hoisted = JSON.stringify({ ...named, ...__shared?.$defs }).replaceAll(
    "#/components/schemas/__shared#/$defs/",
    "#/components/schemas/",
  )
  const schemas = Object.fromEntries(
    Object.entries(JSON.parse(hoisted) as Record<string, Record<string, unknown>>).map(
      ([id, { $schema: _schema, $id: _id, ...schema }]) => [id, schema],
    ),
  )
  const paths: Record<string, unknown> = {}
  for (const [path, doc] of docs) {
    const input = (doc.input ? z.toJSONSchema(doc.input, { io: "input" }) : {}) as JsonSchema
    const required = new Set(input.required ?? [])
    paths[path] = {
      get: {
        operationId: operationId(path),
        parameters: Object.entries(input.properties ?? {}).map(([name, schema]) => ({
          name,
          in: "query",
          required: required.has(name),
          schema,
        })),
        responses: {
          200: {
            description: "OK",
            content: {
              "application/json": {
                schema: { $ref: `#/components/schemas/${outputIds.get(doc.output)}` },
              },
            },
          },
          default: {
            description: "Error",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    }
  }
  return {
    openapi: "3.1.0",
    info: { title: "OpenMers API", version: "0.0.0" },
    servers: [{ url: "/api" }],
    paths,
    components: { schemas: { ...schemas, Error: errorSchema } },
  }
}
