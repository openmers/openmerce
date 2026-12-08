import { authorizationHeaders } from "./signature"

/** Minimal fetch contract so tests can inject a fake (the global `fetch` matches it). */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type IyzicoConfig = {
  baseUrl: string
  apiKey: string
  secretKey: string
  timeoutMs: number
  fetch: FetchLike
}

export type IyzicoResponse = {
  status?: string
  errorCode?: string
  errorMessage?: string
  [key: string]: unknown
}

/** Network or transport failures throw; iyzico's `status: "failure"` is left to the caller. */
export async function postJson<T extends IyzicoResponse>(
  config: IyzicoConfig,
  uriPath: string,
  body: unknown,
): Promise<T> {
  const bodyText = JSON.stringify(body)
  const { authorization, randomKey } = await authorizationHeaders(
    config.apiKey,
    config.secretKey,
    uriPath,
    bodyText,
  )
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const response = await config.fetch(`${config.baseUrl}${uriPath}`, {
      method: "POST",
      headers: {
        authorization,
        "content-type": "application/json",
        "x-iyzi-rnd": randomKey,
      },
      body: bodyText,
      signal: controller.signal,
    })
    const text = await response.text()
    try {
      return JSON.parse(text) as T
    } catch {
      throw new Error(`iyzico: invalid JSON response (http ${response.status})`)
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Trims a trailing slash so `${baseUrl}${path}` never doubles it. */
export function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "")
}
