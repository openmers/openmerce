// SMTP connection options derived from `smtp://` or `smtps://` only. The builder is separate from
// the provider so the URL rules live in one small place and never echo credentials in errors.

export type SmtpAuth = { user: string; pass: string }

export type SmtpUrlOptions = {
  host: string
  port: number
  secure: boolean
  requireTLS: boolean
  auth?: SmtpAuth
  secrets: string[]
}

const DEFAULT_PORTS = { smtp: 587, smtps: 465 } as const
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function isLoopback(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase()
  return LOOPBACK_HOSTS.has(host)
}

/** Parses only `smtp://` and `smtps://`; every failure is a generic error without the input. */
export function readSmtpUrl(value: string): SmtpUrlOptions {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error("smtp url is invalid")
  }
  const scheme = url.protocol === "smtp:" ? "smtp" : url.protocol === "smtps:" ? "smtps" : undefined
  if (!scheme) throw new Error("smtp url must use smtp:// or smtps://")
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase()
  if (!host) throw new Error("smtp url is missing a host")

  const user = decodePart(url.username)
  const pass = decodePart(url.password)
  const auth = user || pass ? { user, pass } : undefined
  return {
    host,
    port: url.port ? Number(url.port) : DEFAULT_PORTS[scheme],
    secure: scheme === "smtps",
    // Plain SMTP may only stay cleartext for a loopback relay; everything else must STARTTLS.
    requireTLS: scheme === "smtp" && !isLoopback(host),
    auth,
    secrets: [value, url.username, url.password, user, pass].filter((item) => item.length > 0),
  }
}
