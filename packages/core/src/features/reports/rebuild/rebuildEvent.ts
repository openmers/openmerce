import { channels, orders } from "@openmers/db"
import { asc, eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import { enqueueStatement } from "../../outbox"
import { channelDay } from "../time/channelDay"
import { addDays } from "../time/dayBounds"
import { rebuildDay } from "./rebuildDay"

/** Outbox event that rebuilds a channel's summary in `REBUILD_CHUNK_DAYS`-day slices. */
export const REPORT_REBUILD_EVENT = "report.rebuild"
/** Upper bound of days one handler invocation rebuilds before chaining the next event. */
export const REBUILD_CHUNK_DAYS = 14

type RebuildPayload = { channelId: number; day: string; until: string }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function parsePayload(payload: Record<string, unknown>): RebuildPayload {
  const channelId = Number(payload.channelId)
  const day = payload.day
  const until = payload.until
  if (!Number.isSafeInteger(channelId) || channelId <= 0)
    throw new Error("INVALID_PAYLOAD: channelId")
  if (typeof day !== "string" || !DAY_RE.test(day)) throw new Error("INVALID_PAYLOAD: day")
  if (typeof until !== "string" || !DAY_RE.test(until)) throw new Error("INVALID_PAYLOAD: until")
  return { channelId, day, until }
}

async function timezoneOf(platform: Platform, channelId: number): Promise<string | null> {
  const [row] = await platform.db
    .select({ timezone: channels.timezone })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row?.timezone ?? null
}

/**
 * Rebuilds up to `REBUILD_CHUNK_DAYS` days, then enqueues the next slice as another outbox event.
 * Rebuilding a slice twice is safe (the day rebuild is deterministic and writes no derived rows
 * twice), and the dedupe key keeps a repeated enqueue from piling up.
 */
export const rebuildReportDays: JobHandler = async (job, { platform, now }) => {
  const { channelId, day, until } = parsePayload(job.payload)
  if (day > until) return
  const timezone = await timezoneOf(platform, channelId)
  if (!timezone) return

  const last = addDays(day, REBUILD_CHUNK_DAYS - 1)
  let end = last
  if (until < end) end = until
  for (let cursor = day; cursor <= end; cursor = addDays(cursor, 1)) {
    await rebuildDay(platform, { channelId, day: cursor, timezone, now })
  }

  const next = addDays(end, 1)
  if (next <= until) {
    await platform.atomic([
      enqueueStatement(
        platform.db,
        {
          kind: "event",
          event: REPORT_REBUILD_EVENT,
          payload: { channelId, day: next, until },
          dedupeKey: `report:rebuild:${channelId}:${next}`,
        },
        now,
      ),
    ])
  }
}

/**
 * Admin rebuild entry point: starts at the channel's first order day and rebuilds up to today.
 * The admin HTTP route lands in a later slice; this is the core function it will call.
 */
export async function startReportRebuild(
  platform: Platform,
  input: { channelId: number; now: number },
): Promise<void> {
  const timezone = await timezoneOf(platform, input.channelId)
  if (!timezone) return
  const [first] = await platform.db
    .select({ placedAt: orders.placedAt })
    .from(orders)
    .where(eq(orders.channelId, input.channelId))
    .orderBy(asc(orders.placedAt))
    .limit(1)
  if (!first) return

  const day = channelDay(Number(first.placedAt), timezone)
  const until = channelDay(input.now, timezone)
  await platform.atomic([
    enqueueStatement(
      platform.db,
      {
        kind: "event",
        event: REPORT_REBUILD_EVENT,
        payload: { channelId: input.channelId, day, until },
        dedupeKey: `report:rebuild:${input.channelId}:${day}`,
      },
      input.now,
    ),
  ])
}
