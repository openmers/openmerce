import { products, productTranslations, slugHistory } from "@openmers/db"
import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  productAttachedFacetValueIds,
  replaceProductFacetValues,
  resolveFacetValueIds,
} from "./facetValues"
import { resolveUpdateSlug } from "./resolveSlug"
import {
  assertUniqueLangs,
  classifyProductMiss,
  mapWriteError,
  productIdByPublicId,
  productVersionGuard,
  reindexJob,
} from "./statements"
import {
  auditActorOf,
  type CatalogCtx,
  type ProductTranslationInput,
  type UpdateProductInput,
} from "./types"

/** Patch fields of a product write; the import path reuses the list to hash the same content. */
export const PRODUCT_PATCH_FIELDS = [
  "status",
  "robots",
  "personalization",
  "withdrawalExemptKind",
  "customFields",
  "metadata",
  "privateMetadata",
] as const

/** Old slug superseded by a new one; re-recording refreshes its timestamp. */
function historyUpsert(
  publicId: string,
  lang: string,
  slug: string,
  now: number,
  guard: SQL,
): AtomicStatement {
  return sqlStatement(sql`INSERT INTO ${slugHistory} (entity_type, entity_id, lang, slug, created_at)
    SELECT 'product', (SELECT ${products.id} FROM ${products} WHERE ${products.publicId} = ${publicId}),
      ${lang}, ${slug}, ${now}
    WHERE ${guard}
    ON CONFLICT (entity_type, lang, slug) DO UPDATE SET created_at = excluded.created_at`)
}

/** A slug that is current again is not a redirect source: drop this product's row for it. */
function historyDelete(publicId: string, lang: string, slug: string, guard: SQL): AtomicStatement {
  return sqlStatement(sql`DELETE FROM ${slugHistory}
    WHERE entity_type = 'product'
      AND entity_id = (SELECT ${products.id} FROM ${products} WHERE ${products.publicId} = ${publicId})
      AND lang = ${lang} AND slug = ${slug}
      AND ${guard}`)
}

/** Defined fields; a field not given does not enter the `UPDATE` (patch semantics). */
function productPatch(input: UpdateProductInput["patch"]): Partial<typeof products.$inferInsert> {
  const patch: Partial<typeof products.$inferInsert> = {}
  const target = patch as Record<string, unknown>
  for (const field of PRODUCT_PATCH_FIELDS) {
    const value = input[field]
    if (value !== undefined) target[field] = value
  }
  return patch
}

/**
 * Product update: a single `version`-conditional `atomic()` (02-veritabani, shared rule 7).
 *
 * Order matters: translation/audit/outbox writes are conditional on the **old version**, while the version-bumping
 * `UPDATE` is the **last** statement. Since the old version does not change within the same transaction, the conditions
 * either all hold or none do; the race-losing call writes no rows and gets `CONFLICT`. (Bumping the version
 * first would make the loser's `version + 1` condition match the winner's new version.)
 */
export async function updateProduct(
  ctx: CatalogCtx,
  input: UpdateProductInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  if (input.translations) assertUniqueLangs(input.translations)
  const next = input.version + 1
  const guard = productVersionGuard(input.publicId, input.version)
  const patch = productPatch(input.patch)
  // Validate before the batch so an unknown/other-channel value writes nothing.
  const facetValueIds =
    input.facetValues === undefined
      ? null
      : await resolveFacetValueIds(
          p.db,
          input.facetValues,
          ctx.channel.id,
          await productAttachedFacetValueIds(p.db, input.publicId),
        )

  const stmts: AtomicStatement[] = []
  let resolvedTranslations: ProductTranslationInput[] | undefined
  let storedSlugs: Map<string, string> | undefined
  // the input has no `social`; a rewritten general row keeps the stored value
  let storedSocial: Map<string, (typeof productTranslations.$inferSelect)["social"]> | undefined
  let productId: number | undefined
  if (input.translations) {
    // The stored rows (and their order) decide "keep the URL" vs. normalize/generate; the batch below
    // deletes the product's general translations (channel overrides stay) before reinserting them.
    const found = (
      await p.db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.publicId, input.publicId))
        .limit(1)
    )[0]
    productId = found?.id
    const stored =
      productId === undefined
        ? []
        : await p.db
            .select({
              lang: productTranslations.lang,
              slug: productTranslations.slug,
              social: productTranslations.social,
            })
            .from(productTranslations)
            .where(
              and(
                eq(productTranslations.productId, productId),
                isNull(productTranslations.channelId),
              ),
            )
    storedSlugs = new Map(stored.map((row) => [row.lang, row.slug]))
    storedSocial = new Map(stored.map((row) => [row.lang, row.social]))
    resolvedTranslations = await Promise.all(
      input.translations.map(async (translation) => ({
        ...translation,
        slug: await resolveUpdateSlug(
          p.db,
          translation.lang,
          translation.name,
          translation.slug,
          storedSlugs?.get(translation.lang),
          productId,
        ),
      })),
    )
  }

  if (resolvedTranslations) {
    const productIds = p.db
      .select({ id: products.id })
      .from(products)
      // the guard is an EXISTS over the whole table; the public id keeps the subquery to this product
      .where(and(eq(products.publicId, input.publicId), guard))
    stmts.push(
      p.db
        .delete(productTranslations)
        .where(
          and(
            inArray(productTranslations.productId, productIds),
            isNull(productTranslations.channelId),
          ),
        )
        .toSQL(),
    )
    for (const translation of resolvedTranslations) {
      stmts.push(
        guardedInsertStatement(
          productTranslations,
          {
            productId: productIdByPublicId(input.publicId),
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug as string,
            description: translation.description ?? null,
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            social: storedSocial?.get(translation.lang) ?? null,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          guard,
        ),
      )
    }
    // A changed slug is remembered for a 301, under the same old-version guard as the writes above.
    for (const translation of resolvedTranslations) {
      const oldSlug = storedSlugs?.get(translation.lang)
      const newSlug = translation.slug as string
      if (oldSlug === undefined || oldSlug === newSlug) continue
      stmts.push(historyUpsert(input.publicId, translation.lang, oldSlug, ctx.now, guard))
      stmts.push(historyDelete(input.publicId, translation.lang, newSlug, guard))
    }
  }

  if (facetValueIds !== null) {
    stmts.push(...replaceProductFacetValues(p.db, input.publicId, facetValueIds, ctx.now, guard))
  }

  stmts.push(
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "product",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, version: next, fields: Object.keys(patch) },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, reindexJob(input.publicId, ctx.requestId), ctx.now, guard),
    p.db
      .update(products)
      .set({ ...patch, version: sql`${products.version} + 1`, updatedAt: ctx.now })
      .where(
        and(
          eq(products.publicId, input.publicId),
          eq(products.version, input.version),
          isNull(products.deletedAt),
        ),
      )
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyProductMiss(p.db, input.publicId)
  } catch (error) {
    mapWriteError(error)
  }
  return { publicId: input.publicId, version: next }
}
