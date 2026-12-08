import { REDIRECTS } from "../cache"
import { createRedirect } from "./createRedirect"
import {
  type ImportRedirectInput,
  type ImportRedirectResult,
  type ImportRedirectsResult,
  REDIRECT_IMPORT_MAX,
  type SeoAdminCtx,
  SeoAdminError,
} from "./types"

/**
 * Up to 1000 manual import rows, one result per row: an existing source, an invalid path or a
 * self-reference is skipped instead of failing the whole import. Rows are stored with `source: "import"`.
 */
export async function importRedirects(
  ctx: SeoAdminCtx,
  rows: readonly ImportRedirectInput[],
): Promise<ImportRedirectsResult> {
  if (rows.length > REDIRECT_IMPORT_MAX) {
    throw new SeoAdminError("INVALID_INPUT", `at most ${REDIRECT_IMPORT_MAX} rows per import`)
  }
  const items: ImportRedirectResult[] = []
  let created = 0
  let skipped = 0
  for (const [index, row] of rows.entries()) {
    try {
      await createRedirect(
        ctx,
        {
          fromPath: row.fromPath,
          toPath: row.toPath,
          status: row.status,
          source: "import",
        },
        { purge: false },
      )
      created += 1
      items.push({ index, fromPath: row.fromPath, status: "created" })
    } catch (error) {
      if (!(error instanceof SeoAdminError)) throw error
      skipped += 1
      items.push({
        index,
        fromPath: row.fromPath,
        status: "skipped",
        reason: error.code === "CONFLICT" ? "already exists" : error.message,
      })
    }
  }
  await ctx.platform.purge([REDIRECTS])
  return { items, created, skipped }
}
