import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type RedirectListItem = Awaited<
  ReturnType<Client["admin"]["redirects"]["list"]>
>["items"][number]
export type RedirectCreateInput = Parameters<Client["admin"]["redirects"]["create"]>[0]
export type RedirectImportInput = Parameters<Client["admin"]["redirects"]["import"]>[0]

export type RedirectStatus = 301 | 302
export type RedirectFormValues = { fromPath: string; toPath: string; status: RedirectStatus }

export function emptyRedirect(): RedirectFormValues {
  return { fromPath: "", toPath: "", status: 301 }
}

/** Mirrors the contract's basic path shape; the API still normalizes and validates. */
export function validateRedirect(values: RedirectFormValues): string | null {
  const from = values.fromPath.trim()
  const to = values.toPath.trim()
  if (from === "" || to === "") return "Both paths are required."
  if (!from.startsWith("/") || !to.startsWith("/")) return "Paths must start with /."
  if (from === to) return "Source and target cannot be the same path."
  if (from.length > 500 || to.length > 500) return "Paths must be at most 500 characters."
  return null
}

export function toCreateInput(values: RedirectFormValues): RedirectCreateInput {
  return {
    fromPath: values.fromPath.trim(),
    toPath: values.toPath.trim(),
    status: values.status,
  }
}

/** One `from to` pair per line; blank lines and `#` comments are ignored. */
export function parseImport(text: string): RedirectImportInput {
  const items = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const [fromPath = "", toPath = ""] = line.split(/\s+/)
      return { fromPath, toPath }
    })
  return { items }
}
