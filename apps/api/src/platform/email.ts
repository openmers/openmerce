// Notification e-mail configuration: the Node server builds the SMTP provider from env, while the
// Worker keeps the no-provider skip path (SMTP is Node-only for now).
import { createSmtpEmailProvider } from "@openmers/builtin-email-smtp"
import type { EmailProvider } from "@openmers/core"
import { type Env, EnvError } from "./env"

export type EmailConfig = { email: EmailProvider; from: string }

// shortcut: one sender for all sales channels, per-channel sender with the admin settings screen.
export function emailConfigFromEnv(
  env: Pick<Env, "OPENMERS_SMTP_URL" | "OPENMERS_EMAIL_FROM">,
): EmailConfig | undefined {
  const url = env.OPENMERS_SMTP_URL
  const from = env.OPENMERS_EMAIL_FROM
  if (!url && !from) return undefined
  if (!url) throw new EnvError("OPENMERS_SMTP_URL must be set when OPENMERS_EMAIL_FROM is set")
  if (!from) throw new EnvError("OPENMERS_EMAIL_FROM must be set when OPENMERS_SMTP_URL is set")
  try {
    return { email: createSmtpEmailProvider({ url }), from }
  } catch {
    // The parse error may mention the value; startup names the variable only.
    throw new EnvError("OPENMERS_SMTP_URL is invalid; use smtp:// or smtps:// with a host")
  }
}
