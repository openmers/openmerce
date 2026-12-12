import { RpcError } from "@openmers/contract/client"
import type { ShopClient, ShopVisitor } from "./api"
import { parseReturnForm, returnErrorCode } from "./returnForm"
import { copyResponseCookies } from "./visitor"

// JS-free POST actions of the signed-in order page (return request, "Buy again", cancel). Kept apart so the
// request handler stays small; both return the redirect response with the API's cookies copied.

function redirect(visitor: ShopVisitor, location: string, status: number): Response {
  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status, headers })
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

export async function submitReturn(
  api: ShopClient,
  extraHeaders: Record<string, string>,
  visitor: ShopVisitor,
  orderId: string,
  actionPath: string,
  signInPath: string,
  lines: { id: string; quantity: number }[],
  formData: FormData,
): Promise<Response> {
  const parsed = parseReturnForm(formData, lines)
  if (!parsed.ok) return redirect(visitor, `${actionPath}?error=${parsed.error}`, 303)
  extraHeaders["Idempotency-Key"] =
    (formData.get("idempotencyKey") as string | null)?.trim() || crypto.randomUUID()
  try {
    await api.returns.request({
      orderId,
      lines: parsed.lines,
      kind: parsed.kind,
      ...(parsed.reason ? { reason: parsed.reason } : {}),
    })
    return redirect(visitor, `${actionPath}?status=return_requested`, 303)
  } catch (error) {
    if (isCode(error, "UNAUTHENTICATED")) return redirect(visitor, signInPath, 302)
    const code = error instanceof RpcError ? returnErrorCode(error.code) : "request_failed"
    return redirect(visitor, `${actionPath}?error=${code}`, 303)
  }
}

/** Re-adds the order's lines from the cart rules and redirects to the cart with the skipped count. */
export async function submitReorder(
  api: ShopClient,
  visitor: ShopVisitor,
  orderId: string,
  cartPath: string,
  actionPath: string,
  signInPath: string,
): Promise<Response> {
  try {
    const result = await api.reorder.apply({ orderId })
    const query = new URLSearchParams({ reordered: "1" })
    if (result.skipped.length > 0) query.set("skipped", String(result.skipped.length))
    return redirect(visitor, `${cartPath}?${query}`, 303)
  } catch (error) {
    if (isCode(error, "UNAUTHENTICATED")) return redirect(visitor, signInPath, 302)
    return redirect(visitor, `${actionPath}?error=reorder_failed`, 303)
  }
}

/** Cancels the customer's own unpaid order; the API re-checks payment and shipping at write time. */
export async function submitCancel(
  api: ShopClient,
  visitor: ShopVisitor,
  orderId: string,
  actionPath: string,
  signInPath: string,
): Promise<Response> {
  try {
    await api.orders.cancel({ id: orderId })
    return redirect(visitor, `${actionPath}?status=order_cancelled`, 303)
  } catch (error) {
    if (isCode(error, "UNAUTHENTICATED")) return redirect(visitor, signInPath, 302)
    return redirect(visitor, `${actionPath}?error=cancel_failed`, 303)
  }
}
