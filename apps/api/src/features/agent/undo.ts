import { RpcError } from "@openmers/contract"
import { listAgentToolCalls, type Platform, setAgentToolUndone } from "@openmers/core"
import type { Invoke } from "./tools/registry"
import type { UndoRecord } from "./tools/undo"

export type UndoResult = { undone: number; skipped: { publicId: string; reason: string }[] }

const CHANGED = "changed by someone else"

const path = {
  get: ["admin", "products", "get"],
  update: ["admin", "products", "update"],
  remove: ["admin", "products", "delete"],
  variantUpdate: ["admin", "products", "variants", "update"],
  variantRemove: ["admin", "products", "variants", "remove"],
} as const

type Detail = { version?: number; variants?: { publicId?: string; version?: number }[] }

function skipReason(error: unknown): string {
  if (error instanceof RpcError) {
    if (error.code === "CONFLICT") return CHANGED
    if (error.code === "NOT_FOUND") return "not found"
    return error.message || error.code
  }
  return "the change could not be reversed"
}

async function variantVersion(
  invoke: Invoke,
  productPublicId: string,
  publicId: string,
): Promise<number | null> {
  const product = (await invoke(path.get, { publicId: productPublicId })) as Detail
  const variant = product.variants?.find((v) => v.publicId === publicId)
  return typeof variant?.version === "number" ? variant.version : null
}

/** One reverse operation through the normal procedures; `null` = reversed, a string = skip reason. */
async function revert(invoke: Invoke, undo: UndoRecord): Promise<string | null> {
  try {
    if (undo.kind === "product.create") {
      // Delete only the version the agent created; a later human edit makes it a CONFLICT skip.
      await invoke(path.remove, { publicId: undo.publicId, version: undo.versionAfter })
      return null
    }
    if (undo.kind === "product.update") {
      await invoke(path.update, {
        publicId: undo.publicId,
        version: undo.versionAfter,
        patch: undo.before.patch,
        ...(undo.before.translations ? { translations: undo.before.translations } : {}),
      })
      return null
    }
    if (undo.kind === "variant.create") {
      const version = await variantVersion(invoke, undo.productPublicId, undo.publicId)
      if (version === null) return "not found"
      await invoke(path.variantRemove, {
        publicId: undo.publicId,
        productPublicId: undo.productPublicId,
        version,
      })
      return null
    }
    await invoke(path.variantUpdate, {
      publicId: undo.publicId,
      productPublicId: undo.productPublicId,
      version: undo.versionAfter,
      patch: undo.before,
    })
    return null
  } catch (error) {
    return skipReason(error)
  }
}

/**
 * Reverts one checkpoint (§5): every not-yet-undone write call at or after `messageSeq`, newest first.
 * A record that changed in between is skipped and reported; it is never overwritten silently.
 */
export async function undoCheckpoint(
  p: Pick<Platform, "atomic" | "batch">,
  invoke: Invoke,
  input: { sessionId: number; messageSeq: number },
  now: number,
): Promise<UndoResult> {
  const calls = (await listAgentToolCalls(p, input.sessionId))
    .filter(
      (c) =>
        c.risk === "write" &&
        c.status === "done" &&
        c.undo !== null &&
        c.undoneAt === null &&
        c.messageSeq >= input.messageSeq,
    )
    .reverse()
  const undone: string[] = []
  const skipped: UndoResult["skipped"] = []
  for (const call of calls) {
    const undo = call.undo as UndoRecord
    const reason = await revert(invoke, undo)
    if (reason === null) undone.push(call.callId)
    else skipped.push({ publicId: undo.publicId, reason })
  }
  if (undone.length > 0) {
    await setAgentToolUndone(p, { sessionId: input.sessionId, callIds: undone }, now)
  }
  return { undone: undone.length, skipped }
}

/** Chat line appended after an undo so the history stays append-only (§5). */
export function undoLine(result: UndoResult): string {
  const reasons = [...new Set(result.skipped.map((s) => s.reason))].join("; ")
  const tail = result.skipped.length > 0 ? ` (${reasons})` : ""
  return `Checkpoint reverted: ${result.undone} undone, ${result.skipped.length} skipped${tail}.`
}
