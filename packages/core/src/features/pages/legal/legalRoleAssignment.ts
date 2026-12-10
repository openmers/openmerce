import { pageChannels, pages } from "@openmers/db"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { setSetting } from "../../settings"
import { auditActorOf, type PageAdminCtx, PageError } from "../types"
import {
  LEGAL_PAGE_ROLES,
  LEGAL_PAGES_KEY,
  type LegalPagesSetting,
  resolveLegalPages,
} from "./legalRoles"

/** Every role present; an unassigned role is `null` so admin clients can render a stable form. */
export type LegalRoleAssignment = Required<Record<(typeof LEGAL_PAGE_ROLES)[number], string | null>>

function normalize(mapping: LegalPagesSetting): LegalRoleAssignment {
  const out = {} as LegalRoleAssignment
  for (const role of LEGAL_PAGE_ROLES) out[role] = mapping[role] ?? null
  return out
}

/** The current channel's role → page assignment, with unassigned roles filled in as `null`. */
export async function getLegalRoleAssignment(
  ctx: Pick<PageAdminCtx, "platform" | "channel">,
): Promise<LegalRoleAssignment> {
  return normalize(await resolveLegalPages(ctx.platform.db, ctx.channel.id))
}

/**
 * Validates and stores the channel's role → page assignment. A referenced page must be published and
 * linked to the current channel; an unknown, deleted, draft or other-channel page is rejected.
 */
export async function setLegalRoleAssignment(
  ctx: PageAdminCtx,
  input: LegalPagesSetting,
): Promise<LegalRoleAssignment> {
  const ids = [
    ...new Set(
      LEGAL_PAGE_ROLES.map((role) => input[role]).filter(
        (value): value is string => typeof value === "string",
      ),
    ),
  ]

  if (ids.length > 0) {
    const rows = await ctx.platform.db
      .select({ publicId: pages.publicId, status: pages.status })
      .from(pages)
      .innerJoin(pageChannels, eq(pageChannels.pageId, pages.id))
      .where(
        and(
          inArray(pages.publicId, ids),
          eq(pageChannels.channelId, ctx.channel.id),
          isNull(pages.deletedAt),
        ),
      )
    const available = new Map(rows.map((row) => [row.publicId, row.status]))
    for (const [role, pageId] of Object.entries(input)) {
      if (typeof pageId !== "string") continue
      const status = available.get(pageId)
      if (status === undefined) {
        throw new PageError("INVALID_INPUT", `${role}: page is not linked to this channel`)
      }
      if (status !== "published") {
        throw new PageError("INVALID_INPUT", `${role}: page is not published`)
      }
    }
  }

  await setSetting(
    ctx.platform,
    { scope: "channel", scopeId: ctx.channel.id, key: LEGAL_PAGES_KEY, value: input },
    ctx.now,
    auditActorOf(ctx),
  )
  return normalize(input)
}
