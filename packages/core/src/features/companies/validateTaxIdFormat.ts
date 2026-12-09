/** Turkish VKN (10 digits) checksum. */
function validVkn(id: string): boolean {
  const digits = [...id].map(Number)
  let sum = 0
  for (let i = 0; i < 9; i++) {
    const t = ((digits[i] ?? 0) + 9 - i) % 10
    const p = (t * 2 ** (9 - i)) % 9
    sum += t !== 0 && p === 0 ? 9 : p
  }
  return (10 - (sum % 10)) % 10 === digits[9]
}

/** Turkish TCKN (11 digits) checksum. */
function validTckn(id: string): boolean {
  const d = [...id].map(Number)
  if (d[0] === 0) return false
  const odd = (d[0] ?? 0) + (d[2] ?? 0) + (d[4] ?? 0) + (d[6] ?? 0) + (d[8] ?? 0)
  const even = (d[1] ?? 0) + (d[3] ?? 0) + (d[5] ?? 0) + (d[7] ?? 0)
  const tenth = (((odd * 7 - even) % 10) + 10) % 10
  const eleventh = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10
  return tenth === d[9] && eleventh === d[10]
}

/**
 * Format check only, never a registry lookup. shortcut: Turkey only (VKN and TCKN); other
 * countries return true until a rule is added to the table.
 */
export function validateTaxIdFormat(country: string, taxId: string): boolean {
  const id = taxId.replace(/\s/g, "")
  if (country.toUpperCase() !== "TR") return id.length > 0 && id.length <= 32
  if (!/^\d+$/.test(id)) return false
  if (id.length === 10) return validVkn(id)
  if (id.length === 11) return validTckn(id)
  return false
}
