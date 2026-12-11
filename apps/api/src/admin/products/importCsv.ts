import { contract, productCreateInputSchema, RpcError } from "@openmers/contract"
import {
  type CreateProductInput,
  PRODUCT_IMPORT_MAX_ROWS,
  parseProductCsv,
  previewUpsertMany,
  upsertMany,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { recordDenial } from "../accessScope"

const importCsv = fromContract(contract.admin.products.importCsv)

type RowResult = {
  line: number
  ok: boolean
  status?: "created" | "updated" | "unchanged"
  publicId?: string | null
  version?: number | null
  code?: string
  message?: string
}

/** Boundary answer for a CSV that would exceed the batch limit before any work runs. */
function assertRowCount(total: number): void {
  if (total > PRODUCT_IMPORT_MAX_ROWS) {
    throw new RpcError("BAD_REQUEST", {
      message: `CSV has ${total} data rows; the limit is ${PRODUCT_IMPORT_MAX_ROWS}`,
    })
  }
}

/** Field-level message for one row; the contract schema remains the single validation source. */
function validationMessage(issues: readonly { path: PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("; ")
    .slice(0, 500)
}

/**
 * Product CSV import (`/rpc/admin/products/importCsv`): parse at the boundary, validate each row with
 * the same schema as `products.create`, and run the rows through `upsertMany` (preview with
 * `dryRun`). Writes never take a second path; a bad row keeps its line and the rest still commit.
 */
export const importRoutes = new Hono<RpcEnv>().post(
  "/importCsv",
  importCsv.guard,
  importCsv.input,
  async (c) => {
    const { csv, dryRun = false } = c.req.valid("json")
    const parsed = parseProductCsv(csv, c.var.rpc.ctx.lang)
    assertRowCount(parsed.dataRows)

    const rows: RowResult[] = parsed.errors.map((error) => ({
      line: error.line,
      ok: false,
      code: "INVALID_INPUT",
      message: error.message,
    }))
    const inputs: CreateProductInput[] = []
    const lines: number[] = []
    for (const entry of parsed.entries) {
      const check = productCreateInputSchema.safeParse(entry.input)
      if (check.success) {
        inputs.push(check.data)
        lines.push(entry.line)
      } else {
        rows.push({
          line: entry.line,
          ok: false,
          code: "INVALID_INPUT",
          message: validationMessage(check.error.issues),
        })
      }
    }

    if (inputs.length > 0) {
      const mayUpdate = async (publicId: string) =>
        !(await recordDenial(c.var.rpc, contract.admin.products.importCsv, "products", publicId))
      const results = dryRun
        ? await previewUpsertMany(c.var.rpc.ctx, inputs, mayUpdate)
        : await upsertMany(c.var.rpc.ctx, inputs, mayUpdate)
      for (const result of results) {
        const line = lines[result.index] ?? 1
        rows.push(
          result.ok
            ? {
                line,
                ok: true,
                status: result.status,
                publicId: result.publicId,
                version: result.version,
              }
            : { line, ok: false, code: result.code, message: result.message },
        )
      }
    }

    rows.sort((a, b) => a.line - b.line)
    const counts = { created: 0, updated: 0, unchanged: 0, failed: 0 }
    for (const row of rows) {
      if (!row.ok) counts.failed++
      else if (row.status) counts[row.status]++
    }
    return c.json({ dryRun, total: parsed.dataRows, counts, rows }, 200)
  },
)
