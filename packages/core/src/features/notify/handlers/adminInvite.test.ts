import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { ADMIN_INVITE_EMAIL_EVENT, createAdminInvite } from "../../auth"
import { base, eventJob, handlerFor, NOW, one } from "../__testing__/notifyHarness"
import type { EmailMessage } from "../ports/email"
import { createNotifyHandlers } from "./index"

describeOnTargets("admin.invite notification", (getDb) => {
  it("sends the invite link once and keeps the token out of the log", async () => {
    const { db, platform } = base(getDb)
    await createAdminInvite(
      platform,
      { email: "new@example.com", name: "New", inviteUrl: "https://shop.test/admin/invite" },
      NOW,
    )
    const job = eventJob(db, ADMIN_INVITE_EMAIL_EVENT)
    const token = String(job.payload.token)
    const sent: EmailMessage[] = []
    const handlers = createNotifyHandlers({
      email: {
        send: async (message) => {
          sent.push(message)
          return { providerId: "p-1" }
        },
      },
    })

    await handlerFor(handlers, ADMIN_INVITE_EMAIL_EVENT)(job, { platform, now: NOW })
    await handlerFor(handlers, ADMIN_INVITE_EMAIL_EVENT)(job, { platform, now: NOW })

    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe("new@example.com")
    expect(sent[0]?.text).toContain(`https://shop.test/admin/invite#token=${token}`)
    expect(sent[0]?.html).toContain("Hello New")
    const log = db
      .prepare("SELECT type, status, recipient, error FROM notification_log")
      .all() as Record<string, unknown>[]
    expect(log).toMatchObject([{ type: "admin_invite", status: "sent" }])
    expect(JSON.stringify(log)).not.toContain(token)
  })

  it("logs skipped_no_provider without a mail provider", async () => {
    const { db, platform } = base(getDb)
    await createAdminInvite(platform, { email: "new@example.com" }, NOW)
    const job = eventJob(db, ADMIN_INVITE_EMAIL_EVENT)

    await handlerFor(createNotifyHandlers(), ADMIN_INVITE_EMAIL_EVENT)(job, { platform, now: NOW })

    expect(one(db, "SELECT status FROM notification_log")).toBe("skipped_no_provider")
  })
})
