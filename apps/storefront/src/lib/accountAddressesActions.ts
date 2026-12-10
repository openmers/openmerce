import { RpcError } from "@openmers/contract/client"
import { isChecked, parseAddressForm, parseVersion } from "./accountAddresses"
import type { ShopClient } from "./api"

// JS-free address mutations. Each function is pure orchestration over FormData and the shop client,
// so every action is unit-tested without Astro. Redirects carry known `?status=`/`?error=` codes only.

export type AddressActionResult =
  | { kind: "redirect"; location: string; status: 302 | 303 }
  | { kind: "missing" }

export type AddressActionContext = {
  listPath: string
  editPath: string
  signInPath: string
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

function redirect(location: string, status: 302 | 303 = 303): AddressActionResult {
  return { kind: "redirect", location, status }
}

function withStatus(path: string, code: string): AddressActionResult {
  return redirect(`${path}?status=${code}`)
}

function withError(path: string, code: string): AddressActionResult {
  return redirect(`${path}?error=${code}`)
}

/** Maps a domain error to a known code; unknown or foreign ids answer 404 instead of a redirect. */
function mapError(
  error: unknown,
  context: AddressActionContext,
  errorPath: string,
): AddressActionResult {
  if (error instanceof RpcError) {
    if (error.code === "UNAUTHENTICATED") return redirect(context.signInPath, 302)
    if (error.code === "NOT_FOUND") return { kind: "missing" }
    if (error.code === "CONFLICT") return withError(errorPath, "stale")
    if (error.code === "INVALID_INPUT") return withError(errorPath, "invalid")
  }
  return withError(errorPath, "request_failed")
}

async function create(
  formData: FormData,
  api: ShopClient,
  context: AddressActionContext,
): Promise<AddressActionResult> {
  const version = parseVersion(formData)
  const parsed = parseAddressForm(formData)
  if (version === undefined || !parsed.ok) return withError(context.listPath, "invalid")
  try {
    await api.account.addresses.create({
      version,
      address: parsed.address,
      defaultShipping: isChecked(formData, "defaultShipping"),
      defaultBilling: isChecked(formData, "defaultBilling"),
    })
    return withStatus(context.listPath, "created")
  } catch (error) {
    return mapError(error, context, context.listPath)
  }
}

async function remove(
  formData: FormData,
  api: ShopClient,
  context: AddressActionContext,
): Promise<AddressActionResult> {
  const id = field(formData, "id")
  const version = parseVersion(formData)
  if (!id || version === undefined) return withError(context.listPath, "invalid")
  try {
    await api.account.addresses.delete({ id, version })
    return withStatus(context.listPath, "deleted")
  } catch (error) {
    return mapError(error, context, context.listPath)
  }
}

async function setDefault(
  formData: FormData,
  api: ShopClient,
  context: AddressActionContext,
): Promise<AddressActionResult> {
  const id = field(formData, "id")
  const kind = field(formData, "kind")
  const version = parseVersion(formData)
  if (!id || version === undefined) return withError(context.listPath, "invalid")
  if (kind !== "shipping" && kind !== "billing") return withError(context.listPath, "invalid")
  try {
    await api.account.addresses.setDefault({ id, version, kind })
    return withStatus(context.listPath, "default_set")
  } catch (error) {
    return mapError(error, context, context.listPath)
  }
}

/** Dispatches one POST from the list page (`action` = create | delete | setDefault). */
export async function runListAction(
  formData: FormData,
  api: ShopClient,
  context: AddressActionContext,
): Promise<AddressActionResult> {
  const action = field(formData, "action")
  if (action === "create") return create(formData, api, context)
  if (action === "delete") return remove(formData, api, context)
  if (action === "setDefault") return setDefault(formData, api, context)
  return withError(context.listPath, "invalid")
}

/** One POST from the edit page; success returns to the list so the fresh version is reloaded. */
export async function runUpdateAddress(
  formData: FormData,
  api: ShopClient,
  context: AddressActionContext,
  id: string,
): Promise<AddressActionResult> {
  const version = parseVersion(formData)
  const parsed = parseAddressForm(formData)
  if (!id || version === undefined || !parsed.ok) return withError(context.editPath, "invalid")
  try {
    await api.account.addresses.update({ id, version, address: parsed.address })
    return withStatus(context.listPath, "updated")
  } catch (error) {
    return mapError(error, context, context.editPath)
  }
}
