import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
import { enqueueStatement } from "../../outbox"
import { applyReturnState } from "./applyState"
import { loadReturn, parseStoredLines, type ReturnRow } from "./loadReturn"
import { type ReturnCtx, ReturnError } from "./types"

export type RestockDecision = { orderLinePublicId: string; restockable: boolean }

export type ReceiveReturnInput = {
  returnPublicId: string
  /** Per-line override of the stored `restockable` flag. */
  restock?: readonly RestockDecision[]
}

type LineStock = {
  id: number
  public_id: string
  variant_id: number
  location_id: number | null
  quantity: number
  stock_units: number
}

/**
 * approved → received, one `atomic()`: restockable lines go back to `on_hand` with a `return`
 * movement (`ref_type = 'return'`), then the refund is queued as a separate outbox step.
 * `completesOrder`: with this one, the received returns cover every order line in full.
 */
export async function receiveReturn(ctx: ReturnCtx, input: ReceiveReturnInput): Promise<void> {
  const ret = await loadReturn(ctx, input.returnPublicId)
  const [rows = [], received = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT "id", "public_id", "variant_id", "location_id", "quantity",
        "stock_units" FROM "order_lines" WHERE "order_id" = ${ret.orderId}`),
    sqlStatement(sql`SELECT "lines" FROM "returns" WHERE "order_id" = ${ret.orderId}
        AND "state" = 'received' AND "id" <> ${ret.id}`),
  ])
  const returned = new Map<number, number>()
  for (const line of [...received.flatMap((r) => parseStoredLines(r.lines)), ...ret.lines]) {
    returned.set(line.orderLineId, (returned.get(line.orderLineId) ?? 0) + line.quantity)
  }
  // shortcut: concurrent receives of the last two returns can both miss this (shipping under-refunded, never doubled)
  const completesOrder = (rows as LineStock[]).every(
    (row) => (returned.get(Number(row.id)) ?? 0) >= Number(row.quantity),
  )
  const byId = new Map<number, LineStock>()
  const byPublic = new Map<string, number>()
  for (const row of rows as LineStock[]) {
    byId.set(Number(row.id), row)
    byPublic.set(String(row.public_id), Number(row.id))
  }
  const overrides = new Map<number, boolean>()
  for (const decision of input.restock ?? []) {
    const id = byPublic.get(decision.orderLinePublicId)
    if (id === undefined) {
      throw new ReturnError("INVALID_INPUT", "line does not belong to the order")
    }
    overrides.set(id, decision.restockable)
  }
  await applyReturnState(ctx, {
    ret,
    to: "received",
    extra: (won) => [
      ...restockStatements(ret, byId, overrides, ctx.now, won),
      enqueueStatement(
        ctx.platform.db,
        {
          kind: "event",
          event: "return.refund_requested",
          payload: {
            return: ret.publicId,
            order: ret.orderPublicId,
            kind: ret.kind,
            completesOrder,
            lines: ret.lines.map((line) => ({
              orderLineId: line.orderLineId,
              quantity: line.quantity,
            })),
          },
        },
        ctx.now,
        won,
      ),
    ],
  })
}

/** `on_hand + units` and one `return` movement per restocked line; `units` mirrors the order line ratio. */
function restockStatements(
  ret: ReturnRow,
  byId: Map<number, LineStock>,
  overrides: Map<number, boolean>,
  now: number,
  when: SQL,
): AtomicStatement[] {
  const out: AtomicStatement[] = []
  for (const line of ret.lines) {
    if (!(overrides.get(line.orderLineId) ?? line.restockable)) continue
    const row = byId.get(line.orderLineId)
    if (!row || row.location_id == null) continue
    const ordered = Number(row.quantity)
    const units = Math.round((line.quantity * Number(row.stock_units)) / ordered)
    if (units <= 0) continue
    out.push(
      sqlStatement(sql`INSERT INTO "stock_movements"
        ("variant_id", "location_id", "kind", "quantity", "units", "ref_type", "ref_id", "created_at")
        SELECT ${row.variant_id}, ${row.location_id}, 'return', ${units}, ${units},
          'return', ${ret.id}, ${now} WHERE ${when}`),
      sqlStatement(sql`UPDATE "stock_levels" SET "on_hand" = "on_hand" + ${units},
          "version" = "version" + 1, "updated_at" = ${now}
        WHERE "variant_id" = ${row.variant_id} AND "location_id" = ${row.location_id}
          AND ${when}`),
    )
  }
  return out
}
