import type { ExternalTaxAmount, ExternalTaxPort, ExternalTaxQuote } from "@openmers/core"

/** Only the two variables the adapter needs; a partial env keeps construction explicit. */
export type ExternalTaxEnv = {
  OPENMERS_EXTERNAL_TAX_URL?: string
  OPENMERS_EXTERNAL_TAX_TOKEN?: string
}

export type HttpExternalTaxOptions = {
  /** Milliseconds before the request is abandoned; defaults to 2000. */
  timeoutMs?: number
  /** Response body byte ceiling; defaults to 64 KiB. */
  maxResponseBytes?: number
}

const DEFAULT_TIMEOUT_MS = 2000
const DEFAULT_MAX_RESPONSE_BYTES = 64 * 1024

function localHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
}

/** HTTPS everywhere except local development; an unusable URL means the adapter stays off. */
export function externalTaxEndpoint(raw: string): URL | undefined {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  if (url.protocol === "https:") return url
  if (url.protocol === "http:" && localHost(url.hostname)) return url
  return undefined
}

function amountOf(value: unknown): ExternalTaxAmount | undefined {
  if (!value || typeof value !== "object") return undefined
  const item = value as Record<string, unknown>
  if (typeof item.id !== "string") return undefined
  if (typeof item.tax !== "number" || !Number.isSafeInteger(item.tax) || item.tax < 0) {
    return undefined
  }
  if (item.rateBp === undefined) return { id: item.id, tax: item.tax }
  if (typeof item.rateBp !== "number" || !Number.isSafeInteger(item.rateBp)) return undefined
  return { id: item.id, tax: item.tax, rateBp: item.rateBp }
}

/** Parses a service payload into the port's quote type; malformed input reads as a refusal. */
export function parseExternalTaxQuote(payload: unknown): ExternalTaxQuote {
  if (!payload || typeof payload !== "object") {
    return { ok: false, reason: "invalid external tax response" }
  }
  const record = payload as Record<string, unknown>
  if (record.ok === false) {
    return {
      ok: false,
      reason: typeof record.reason === "string" ? record.reason : undefined,
    }
  }
  if (!Array.isArray(record.taxes)) {
    return { ok: false, reason: "invalid external tax response" }
  }
  const taxes: ExternalTaxAmount[] = []
  for (const value of record.taxes) {
    const amount = amountOf(value)
    if (!amount) return { ok: false, reason: "invalid external tax response" }
    taxes.push(amount)
  }
  return { ok: true, taxes }
}

async function readBody(response: Response, limit: number): Promise<string | undefined> {
  const declared = Number(response.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > limit) return undefined
  if (!response.body) return ""
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let received = 0
  let text = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > limit) {
      await reader.cancel()
      return undefined
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

/**
 * External tax over HTTP at `OPENMERS_EXTERNAL_TAX_URL`. The token travels as a Bearer header and is
 * never logged; transport errors reject (the fallback wrapper catches them) and non-2xx or malformed
 * responses read as a refusal.
 */
export function httpExternalTaxPort(
  env: ExternalTaxEnv = process.env,
  options: HttpExternalTaxOptions = {},
): ExternalTaxPort | undefined {
  const raw = env.OPENMERS_EXTERNAL_TAX_URL?.trim()
  if (!raw) return undefined
  const url = externalTaxEndpoint(raw)
  if (!url) return undefined
  const token = env.OPENMERS_EXTERNAL_TAX_TOKEN?.trim()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES

  return {
    async quote(input) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(input),
          redirect: "manual",
          signal: controller.signal,
        })
        if (!response.ok) {
          return { ok: false, reason: `external tax returned ${response.status}` }
        }
        const text = await readBody(response, maxResponseBytes)
        if (text === undefined) {
          return { ok: false, reason: "external tax response too large" }
        }
        let payload: unknown
        try {
          payload = JSON.parse(text)
        } catch {
          return { ok: false, reason: "invalid external tax response" }
        }
        return parseExternalTaxQuote(payload)
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
