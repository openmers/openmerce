// Personal-data masking for free text (roadmap 57.1): an e-mail address keeps its first letter and
// domain, a phone-number-like digit run and a bearer/sk_/long token become `[redacted]`. Unlike the
// audit mask, this is pattern based because log messages have no key names. Pure and side-effect free.

/** Email keeps the local part's first character and the domain: `ali@example.com` -> `a***@example.com`. */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const SK = /\bsk_[A-Za-z0-9_]+/g
// A long base64/hex run; the boundary keeps it from slicing a longer identifier in two.
const TOKEN = /(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/=_-]{24,}(?![A-Za-z0-9+/=_-])/g
// 7+ digits with the separators a phone number may use; boundaries keep ids and words intact.
const PHONE = /(?<![A-Za-z0-9])\+?\d[\d\s().-]{4,}\d(?![A-Za-z0-9])/g
// ISO-like dates are digit runs too, but they are not phone numbers.
const DATE = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/

function maskEmail(match: string): string {
  const at = match.lastIndexOf("@")
  if (at <= 0) return "[email]"
  return `${match[0]}***${match.slice(at)}`
}

function maskPhone(match: string): string {
  if (DATE.test(match)) return match
  return match.replace(/\D/g, "").length >= 7 ? "[redacted]" : match
}

/** A token-looking run must mix letters and digits; a long ordinary word stays readable. */
function maskToken(match: string): string {
  return /[A-Za-z]/.test(match) && /\d/.test(match) ? "[redacted]" : match
}

/** Mask e-mail addresses, phone-like digit runs and bearer/sk_/long tokens inside a free-text string. */
export function redactPersonal(text: string): string {
  return text
    .replace(EMAIL, maskEmail)
    .replace(BEARER, "[redacted]")
    .replace(SK, "[redacted]")
    .replace(TOKEN, maskToken)
    .replace(PHONE, maskPhone)
}
