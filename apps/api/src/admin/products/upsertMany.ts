import { upsertMany } from "@openmers/core"
import { base } from "../../orpc/base"
import { recordDenial } from "../accessScope"

/**
 * `admin.products.upsertMany`: the core function already runs one entry at a time and returns a typed
 * result per entry, so this handler only maps those results onto the bulk response shape.
 */
export const upsertProductsRoute = base.admin.products.upsertMany.handler(
  async ({ input, context, procedure }) => {
    const results = await upsertMany(
      context.ctx,
      input.items,
      async (publicId) => !(await recordDenial(context, procedure, "products", publicId)),
    )
    return results.map((result) =>
      result.ok
        ? {
            ok: true as const,
            index: result.index,
            value: {
              status: result.status,
              publicId: result.publicId,
              version: result.version,
            },
          }
        : {
            ok: false as const,
            index: result.index,
            code: result.code,
            message: result.message,
          },
    )
  },
)
