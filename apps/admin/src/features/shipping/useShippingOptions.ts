import { useQuery } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { usePermissions } from "../../lib/permissions"

/**
 * Reference lists for the form, permission-gated: zones and tax categories come from the tax
 * categories endpoint, pickup locations from the stock locations endpoint. Each is `undefined` when
 * the admin cannot read it, so the form falls back to a text input. `loadFailed` is true when either
 * list request failed.
 */
export function useShippingOptions() {
  const { can } = usePermissions()
  const canTax = can("products:read")
  const canStock = can("stock:read")
  const tax = useQuery({
    ...rpc.admin.tax.categories.list.queryOptions({ input: {} }),
    enabled: canTax,
  })
  const stock = useQuery({
    ...rpc.admin.stock.locations.list.queryOptions({ input: {} }),
    enabled: canStock,
  })

  return {
    zones: canTax ? tax.data?.zones : undefined,
    taxCategories: canTax ? tax.data?.items : undefined,
    pickupLocations: canStock
      ? stock.data?.filter((location) => location.pickupEnabled)
      : undefined,
    loadFailed: Boolean(tax.error || stock.error),
  }
}
