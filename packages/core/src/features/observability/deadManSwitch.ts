import { z } from "zod"
import type { Platform } from "../../platform"
import { withTimeout } from "../extend"
import {
  getSettings,
  registerSetting,
  resolveSetting,
  type ScopeRef,
  type SettingRow,
} from "../settings"
import { logError } from "./log"

/** Maintenance task key used by `jobs/runMaintenanceOnce`. */
export const DEAD_MAN_SWITCH_TASK = "observability.dead_man_switch"

/** Setting that holds the external ping URL; an empty value keeps the switch silent. */
export const DEAD_MAN_PING_URL_KEY = "observability.deadManPingUrl"

/** Default request timeout for a single ping. */
export const DEAD_MAN_PING_TIMEOUT_MS = 5_000

/** Cache key prefix for the last-heartbeat value. */
export const DEAD_MAN_HEARTBEAT_KEY = "observability:dead_man_switch:heartbeat"

const pingUrlSchema = z.union([z.literal(""), z.string().trim().url().max(2048)])

registerSetting(DEAD_MAN_PING_URL_KEY, {
  schema: pingUrlSchema,
  default: "",
  scopes: ["global", "channel"],
})

export type DeadManSwitchInput = {
  now: number
  /** Channel whose settings override the global ones; global only when omitted. */
  channelId?: number | null
  /** Ping request timeout in milliseconds. */
  timeoutMs?: number
  /** Injected timer so tests can drive the timeout without waiting for the real clock. */
  setTimer?: (fn: () => void, ms: number) => () => void
}

export type DeadManSwitchResult = {
  /** Epoch millis written as the last heartbeat. */
  heartbeatAt: number
  /** `true` when a ping URL was configured and the request succeeded. */
  pinged: boolean
  /** Present when a configured ping failed; the failure is logged and swallowed. */
  error?: string
}

/** Cache key of the last heartbeat for one channel (`null` = global). */
export function deadManHeartbeatKey(channelId: number | null = null): string {
  return channelId === null ? DEAD_MAN_HEARTBEAT_KEY : `${DEAD_MAN_HEARTBEAT_KEY}:${channelId}`
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Channel → global chain, validated so a stale row is treated as "not configured". */
function readPingUrl(rows: readonly SettingRow[], channelId: number | null): string | undefined {
  const parsed = pingUrlSchema.safeParse(resolveSetting(DEAD_MAN_PING_URL_KEY, rows, channelId))
  const url = parsed.success ? parsed.data : ""
  return url === "" ? undefined : url
}

async function ping(url: string, input: DeadManSwitchInput): Promise<void> {
  await withTimeout(
    async () => {
      const response = await fetch(url, { method: "GET" })
      if (!response.ok) throw new Error(`dead-man ping responded ${response.status}`)
    },
    { ms: input.timeoutMs ?? DEAD_MAN_PING_TIMEOUT_MS, setTimer: input.setTimer },
  )
}

/**
 * Timer job: record a heartbeat in the cache and, when a ping URL is configured, call it once.
 * A missing URL is a no-op beyond the heartbeat; a failed or timed-out ping is logged and
 * swallowed so a broken monitor never breaks the maintenance sweep.
 */
export async function runDeadManSwitch(
  platform: Pick<Platform, "cache" | "db">,
  input: DeadManSwitchInput,
): Promise<DeadManSwitchResult> {
  const channelId = input.channelId ?? null
  await platform.cache.set(deadManHeartbeatKey(channelId), input.now)

  const refs: ScopeRef[] = [{ scope: "global", scopeId: 0 }]
  if (channelId !== null) refs.push({ scope: "channel", scopeId: channelId })
  const url = readPingUrl(await getSettings(platform.db, refs), channelId)
  if (url === undefined) return { heartbeatAt: input.now, pinged: false }

  try {
    await ping(url, input)
    return { heartbeatAt: input.now, pinged: true }
  } catch (error) {
    logError("dead-man switch ping failed", error, {
      task: DEAD_MAN_SWITCH_TASK,
      channelId,
    })
    return { heartbeatAt: input.now, pinged: false, error: describeError(error) }
  }
}
