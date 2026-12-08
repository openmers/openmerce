import { importRedirects } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.redirects.import`: up to 1000 rows, one created/skipped result per row. */
export const importRedirectsRoute = base.admin.redirects.import.handler(
  async ({ input, context }) => importRedirects(context.ctx, input.items),
)
