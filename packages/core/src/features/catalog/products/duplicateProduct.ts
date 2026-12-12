import { products, productTranslations, productVariants } from "@openmers/db"
import { and, asc, eq, isNull } from "drizzle-orm"
import type { AtomicStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, newPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { enqueueStatement } from "../../outbox"
import { copySku, copySlug } from "./duplicateNames"
import {
  copyOptionStatements,
  copyProductLinkStatements,
  copyVariantLinkStatements,
} from "./duplicateStatements"
import {
  mapWriteError,
  productChannelStatements,
  productIdByPublicId,
  reindexJob,
  variantChannelStatements,
  variantIdByPublicId,
} from "./statements"
import { auditActorOf, type CatalogCtx, CatalogError } from "./types"

/**
 * Draft copy of a product in one `atomic()`: names get " (copy)", slugs and SKUs a free `-copy` suffix,
 * barcodes are cleared, stock is not copied. Prices, images (same media), collections, facet values and
 * personalization are copied; channels follow create (request channel + default), audit and reindex too.
 */
export async function duplicateProduct(
  ctx: CatalogCtx,
  input: { publicId: string },
): Promise<{ publicId: string; version: number }> {
  const db = ctx.platform.db
  const source = (
    await db
      .select()
      .from(products)
      .where(and(eq(products.publicId, input.publicId), isNull(products.deletedAt)))
      .limit(1)
  )[0]
  if (!source) throw new CatalogError("NOT_FOUND", "product not found")
  const sourceTranslations = await db
    .select()
    .from(productTranslations)
    .where(eq(productTranslations.productId, source.id))
    .orderBy(asc(productTranslations.id))
  // A base variant must exist before the variant pointing at it.
  const sourceVariants = (
    await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, source.id), isNull(productVariants.deletedAt)))
      .orderBy(asc(productVariants.id))
  ).sort((a, b) => Number(a.baseVariantId !== null) - Number(b.baseVariantId !== null))

  const slugs = new Set<string>()
  const translations: (typeof sourceTranslations)[number][] = []
  for (const row of sourceTranslations) {
    translations.push({
      ...row,
      name: `${row.name} (copy)`,
      slug: await copySlug(db, row.lang, row.slug, slugs),
    })
  }
  const skus = new Set<string>()
  const variants: { row: (typeof sourceVariants)[number]; sku: string }[] = []
  for (const row of sourceVariants) {
    variants.push({ row, sku: await copySku(db, row.sku, skus) })
  }

  const build = (publicId: string): AtomicStatement[] => {
    const productId = productIdByPublicId(publicId)
    const variantIds = new Map(
      variants.map(({ row }) => [row.id, newPublicId(PUBLIC_ID_PREFIXES.product_variants)]),
    )
    const stmts: AtomicStatement[] = [
      db
        .insert(products)
        .values({
          publicId,
          status: "draft",
          robots: source.robots,
          personalization: source.personalization,
          withdrawalExemptKind: source.withdrawalExemptKind,
          customFields: source.customFields,
          metadata: source.metadata,
          privateMetadata: source.privateMetadata,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
    ]
    for (const { id: _id, productId: _productId, ...row } of translations) {
      stmts.push(
        db
          .insert(productTranslations)
          .values({ ...row, productId, createdAt: ctx.now, updatedAt: ctx.now })
          .toSQL(),
      )
    }
    stmts.push(...copyOptionStatements(source.id, productId, ctx.now))
    for (const { row, sku } of variants) {
      const variantPublicId = variantIds.get(row.id) as string
      const basePublicId =
        row.baseVariantId === null ? undefined : variantIds.get(row.baseVariantId)
      const { id: _id, publicId: _publicId, productId: _productId, ...fields } = row
      stmts.push(
        db
          .insert(productVariants)
          .values({
            ...fields,
            publicId: variantPublicId,
            productId,
            sku,
            barcode: null,
            baseVariantId: basePublicId ? variantIdByPublicId(basePublicId) : null,
            version: 0,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          })
          .toSQL(),
      )
      const variantId = variantIdByPublicId(variantPublicId)
      stmts.push(...copyVariantLinkStatements(row.id, variantId, productId, ctx.now))
      stmts.push(...variantChannelStatements(variantPublicId, ctx.channel.id, ctx.now))
    }
    stmts.push(...copyProductLinkStatements(source.id, productId, ctx.now))
    stmts.push(...productChannelStatements(publicId, ctx.channel.id, ctx.now))
    stmts.push(
      auditStatement(
        db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "product",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: {
            publicId,
            duplicatedFrom: source.publicId,
            variants: [...variantIds.values()],
            langs: [...new Set(translations.map((t) => t.lang))],
          },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    )
    stmts.push(enqueueStatement(db, reindexJob(publicId, ctx.requestId), ctx.now))
    return stmts
  }

  try {
    const publicId = await insertWithPublicId(ctx.platform, build, {
      prefix: PUBLIC_ID_PREFIXES.products,
    })
    return { publicId, version: 0 }
  } catch (error) {
    mapWriteError(error)
  }
}
