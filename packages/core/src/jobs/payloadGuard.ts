const SECRET_KEY = /pass(?:word)?|token|secret|api[_-]?key|authorization|kek/i

/** Throws if a job or event payload carries a secret-named field or a request context object. */
export function assertSafePayload(payload: unknown, path = "payload", depth = 0): void {
  if (depth > 10 || typeof payload !== "object" || payload === null) return
  if (Array.isArray(payload)) {
    for (const [i, item] of payload.entries()) assertSafePayload(item, `${path}[${i}]`, depth + 1)
    return
  }
  for (const [key, value] of Object.entries(payload)) {
    if (SECRET_KEY.test(key)) throw new Error(`Unsafe payload field "${path}.${key}".`)
    if (key === "ctx" || key === "request" || key === "req") {
      throw new Error(`Raw request context "${path}.${key}" must not be queued.`)
    }
    assertSafePayload(value, `${path}.${key}`, depth + 1)
  }
}
