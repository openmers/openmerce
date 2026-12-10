import { contract } from "@openmers/contract"
import {
  resolveCollectionSlug,
  resolvePageSlug,
  resolvePostSlug,
  resolvePostTagSlug,
  resolveSlug,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.resolveSlug

/** `GET /api/catalog/resolve-slug`: an old product/collection slug's current slug for a 301; unknown 404. */
export const resolveSlugRoute = new Hono<RpcEnv>().get(
  "/resolve-slug",
  shopQuery(shape),
  async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("query")
    const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
    if (input.kind === "post") {
      const resolved = await resolvePostSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "post not found" })
      return c.json({ slug: resolved.slug }, 200)
    }
    if (input.kind === "postTag") {
      const resolved = await resolvePostTagSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
      return c.json({ slug: resolved.slug }, 200)
    }
    if (input.kind === "page") {
      const resolved = await resolvePageSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "page not found" })
      return c.json({ slug: resolved.slug }, 200)
    }
    if (input.kind === "collection") {
      const resolved = await resolveCollectionSlug(ctx, input.slug)
      if (!resolved) throw new ORPCError("NOT_FOUND", { message: "koleksiyon bulunamadı" })
      return c.json({ slug: resolved.slug }, 200)
    }
    const resolved = await resolveSlug(ctx, input.slug)
    if (!resolved) throw new ORPCError("NOT_FOUND", { message: "ürün bulunamadı" })
    if (resolved.product) context.cacheParams.products.push(resolved.product)
    return c.json({ slug: resolved.slug }, 200)
  },
)
