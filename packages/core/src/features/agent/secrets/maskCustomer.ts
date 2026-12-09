export type CustomerPii = { email?: string | null; phone?: string | null; address?: string | null }

export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@")
  return `${local.slice(0, 1)}***@${domain}`
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  return digits.length <= 4 ? "***" : `***${digits.slice(-4)}`
}

/** Masked copy of the personal fields; the address is dropped to a placeholder. */
export function maskCustomer(customer: CustomerPii): CustomerPii {
  return {
    email: customer.email ? maskEmail(customer.email) : (customer.email ?? null),
    phone: customer.phone ? maskPhone(customer.phone) : (customer.phone ?? null),
    address: customer.address ? "[address hidden]" : (customer.address ?? null),
  }
}
