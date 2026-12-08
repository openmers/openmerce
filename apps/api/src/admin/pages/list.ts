import { listPages } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.pages.list`: keyset page of the current channel's pages. */
export const listPagesRoute = base.admin.pages.list.handler(async ({ input, context }) =>
  listPages(context.ctx, input),
)
