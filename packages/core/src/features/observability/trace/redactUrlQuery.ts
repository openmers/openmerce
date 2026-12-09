/** Masks the values of the listed query parameters (case-insensitive) in a URL string. */
export function redactUrlQuery(url: string, keys: readonly string[]): string {
  const hidden = new Set(keys.map((key) => key.toLowerCase()))
  const at = url.indexOf("?")
  if (at === -1) return url
  const hash = url.indexOf("#", at)
  const query = url.slice(at + 1, hash === -1 ? undefined : hash)
  const masked = query
    .split("&")
    .map((pair) => {
      const [key = ""] = pair.split("=")
      return hidden.has(decodeURIComponent(key).toLowerCase()) ? `${key}=[redacted]` : pair
    })
    .join("&")
  return `${url.slice(0, at + 1)}${masked}${hash === -1 ? "" : url.slice(hash)}`
}
