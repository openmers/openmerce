import { pageChannels, pages } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { auditStatement } from "../audit"
import {
  mapPageWriteError,
  pageChannelStatements,
  purgePages,
  resolveChannelIds,
} from "./statements"
import { auditActorOf, type PageAdminCtx, PageError, type SetPageChannelsInput } from "./types"

/**
 * Replaces the page's channel set in one `atomic()`. An empty list means the page is visible nowhere.
 */
export async function setPageChannels(
  ctx: PageAdminCtx,
  input: SetPageChannelsInput,
): Promise<{ publicId: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.publicId, input.publicId), isNull(pages.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PageError("NOT_FOUND", "page not found")

  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(pageChannels).where(eq(pageChannels.pageId, row.id)).toSQL(),
      ...pageChannelStatements(input.publicId, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "page",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ])
  } catch (error) {
    mapPageWriteError(error)
  }
  await purgePages(p)
  return { publicId: input.publicId, channelIds: channelPublicIds }
}
