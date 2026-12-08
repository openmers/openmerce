// `order.placed` admin fan-out (15-bildirimler §2): every active super admin gets one row. It runs
// next to `orderPlacedHandler`, so a retried event reuses the deterministic ids and sends nothing
// twice. No admin or no order means nothing is written and the job still succeeds.
import { adminRoleAssignments, adminUsers, customers, orders, roles } from "@openmers/db"
import { and, eq, isNull, or } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import { SUPER_ADMIN_ROLE } from "../../auth"
import { buildNewOrderAdminData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName } from "./shared"

/** Active super-admins of this channel: an unscoped assignment, or one for the order's channel. */
async function superAdminEmails(p: Pick<Platform, "db">, channelId: number): Promise<string[]> {
  const rows = await p.db
    .selectDistinct({ email: adminUsers.email })
    .from(adminUsers)
    .innerJoin(adminRoleAssignments, eq(adminRoleAssignments.adminUserId, adminUsers.id))
    .innerJoin(roles, eq(roles.id, adminRoleAssignments.roleId))
    .where(
      and(
        eq(roles.code, SUPER_ADMIN_ROLE),
        eq(adminUsers.status, "active"),
        or(isNull(adminRoleAssignments.channelId), eq(adminRoleAssignments.channelId, channelId)),
      ),
    )
  return rows.map((row) => row.email.trim()).filter((email) => email.length > 0)
}

export const newOrderAdminHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const p = ctx.platform

  const [order] = await p.db
    .select({
      id: orders.id,
      number: orders.number,
      channelId: orders.channelId,
      customerId: orders.customerId,
      currency: orders.currency,
      totalGross: orders.totalGross,
      lang: orders.lang,
    })
    .from(orders)
    .where(eq(orders.publicId, orderPublicId))
    .limit(1)
  if (!order) return

  const [customer] = await p.db
    .select({
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
    })
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1)
  if (!customer) return

  const emails = await superAdminEmails(p, order.channelId)
  if (emails.length === 0) return

  const lang = toNotificationLang(order.lang)
  const data = buildNewOrderAdminData(
    {
      number: order.number,
      customerName: customerName(customer),
      currency: order.currency,
      totalGross: order.totalGross,
    },
    lang,
  )

  const statements = (
    await Promise.all(
      emails.map((recipient) =>
        buildNotifyStatements(p, {
          now: ctx.now,
          sourcePublicId: job.publicId,
          type: "new_order_admin",
          salesChannelId: order.channelId,
          lang,
          recipient,
          data,
        }),
      ),
    )
  ).flat()
  if (statements.length > 0) await p.atomic(statements)
}
