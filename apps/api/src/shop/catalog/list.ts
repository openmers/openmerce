import { listFiltered } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.list`: collection page and filtered list from the read model (read session). */
export const listCatalog = base.shop.catalog.list.handler(({ input, context }) =>
  listFiltered({ ...context.ctx, platform: readOnlyPlatform(context.platform) }, input),
)
