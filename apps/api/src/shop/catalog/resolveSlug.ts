import {
  resolveCollectionSlug,
  resolvePageSlug,
  resolvePostSlug,
  resolvePostTagSlug,
  resolveSlug,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.resolveSlug`: an old product/collection slug's current slug for a 301; unknown 404. */
export const resolveCatalogSlug = base.shop.catalog.resolveSlug.handler(
  async ({ input, context }) => {
    const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
    if (input.kind === "post") {
      const resolved = await resolvePostSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "post not found" })
      return { slug: resolved.slug }
    }
    if (input.kind === "postTag") {
      const resolved = await resolvePostTagSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
      return { slug: resolved.slug }
    }
    if (input.kind === "page") {
      const resolved = await resolvePageSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "page not found" })
      return { slug: resolved.slug }
    }
    if ((input.kind ?? "product") === "collection") {
      const resolved = await resolveCollectionSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "koleksiyon bulunamadı" })
      return { slug: resolved.slug }
    }
    const resolved = await resolveSlug(ctx, input.slug)
    if (!resolved) throw new ORPCError("NOT_FOUND", { message: "ürün bulunamadı" })
    if (resolved.product) context.cacheParams.products.push(resolved.product)
    return { slug: resolved.slug }
  },
)
