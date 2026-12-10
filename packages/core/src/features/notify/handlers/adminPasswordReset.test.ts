import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { ADMIN_PASSWORD_RESET_EMAIL_EVENT, requestAdminPasswordReset } from "../../auth"
import { base, eventJob, handlerFor, NOW } from "../__testing__/notifyHarness"
import type { EmailMessage } from "../ports/email"
import { createNotifyHandlers } from "./index"

describeOnTargets("admin.password_reset notification", (getDb) => {
  it("sends the reset link and keeps the token out of the log", async () => {
    const { db, platform } = base(getDb)
    db.prepare(
      "INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at) VALUES ('adm_reset000001', 'Ada', 'ada@example.com', 'active', ?, ?)",
    ).run(NOW, NOW)
    await requestAdminPasswordReset(
      platform,
      { email: "ada@example.com", resetUrl: "https://shop.test/admin/reset-password" },
      NOW,
    )
    const job = eventJob(db, ADMIN_PASSWORD_RESET_EMAIL_EVENT)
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

    await handlerFor(handlers, ADMIN_PASSWORD_RESET_EMAIL_EVENT)(job, { platform, now: NOW })

    expect(sent).toHaveLength(1)
    expect(sent[0]?.text).toContain(`https://shop.test/admin/reset-password#token=${token}`)
    const log = db.prepare("SELECT type, status, recipient, error FROM notification_log").all()
    expect(log).toMatchObject([{ type: "admin_password_reset", status: "sent" }])
    expect(JSON.stringify(log)).not.toContain(token)
  })
})
