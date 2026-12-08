import { listRedirects } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.redirects.list`: the request channel's redirects, cursor paginated. */
export const listRedirectsRoute = base.admin.redirects.list.handler(({ input, context }) =>
  listRedirects(context.ctx, input),
)
