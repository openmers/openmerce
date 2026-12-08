import { createResendEmailProvider } from "@openmers/builtin-email-resend"
import type { DeliveryOptions } from "@openmers/core"

/** The e-mail variables both entry points read; values are never echoed in errors. */
export type EmailEnv = {
  OPENMERS_EMAIL_API_KEY?: string
  OPENMERS_EMAIL_API_URL?: string
  OPENMERS_EMAIL_FROM?: string
}

export class NotifyConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "NotifyConfigError"
  }
}

/**
 * Builds the `createNotifyHandlers` options from env. Neither key nor from means no provider
 * (notifications are logged as `skipped_no_provider`). Setting only one of the two, or an API URL
 * that is not http(s), fails at startup naming the variable and never its value.
 *
 * shortcut: one sender for all sales channels, per-channel sender when the admin settings screen exists
 */
export function notifyDeliveryOptionsFromEnv(env: EmailEnv): DeliveryOptions {
  const apiKey = trimmed(env.OPENMERS_EMAIL_API_KEY)
  const from = trimmed(env.OPENMERS_EMAIL_FROM)
  if (!apiKey && !from) return {}
  if (!apiKey)
    throw new NotifyConfigError("OPENMERS_EMAIL_API_KEY must be set with OPENMERS_EMAIL_FROM")
  if (!from)
    throw new NotifyConfigError("OPENMERS_EMAIL_FROM must be set with OPENMERS_EMAIL_API_KEY")
  return {
    email: createResendEmailProvider({ apiKey, baseUrl: emailApiUrl(env.OPENMERS_EMAIL_API_URL) }),
    from,
  }
}

/** Empty means "not set", as in an env file line left blank. */
function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim()
  return text ? text : undefined
}

function emailApiUrl(value: string | undefined): string | undefined {
  const raw = trimmed(value)
  if (!raw) return undefined
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new NotifyConfigError("OPENMERS_EMAIL_API_URL must be an http(s) URL")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new NotifyConfigError("OPENMERS_EMAIL_API_URL must be an http(s) URL")
  }
  return raw
}
