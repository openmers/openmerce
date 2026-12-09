/** Constant-time check of a GitHub `X-Hub-Signature-256` header (`sha256=<hex>`) over the raw body. */
export async function verifyGithubSignature(
  secret: string,
  body: string,
  header: string | null,
): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)))
  const given = header.slice(7)
  if (!/^[0-9a-f]{64}$/i.test(given)) return false
  let diff = 0
  expected.forEach((byte, i) => {
    diff |= byte ^ Number.parseInt(given.slice(i * 2, i * 2 + 2), 16)
  })
  return diff === 0
}
