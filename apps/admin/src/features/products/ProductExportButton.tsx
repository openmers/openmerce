import { Button, toast } from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Queues a products CSV export in the product CSV import format; the link arrives by e-mail. */
export function ProductExportButton() {
  const { can } = usePermissions()
  const start = useMutation({
    mutationFn: () => rpc.admin.reports.export({ kind: "products" }),
    onSuccess: () => toast.success("Export queued"),
    onError: (error) => toast.error(toApiError(error).message),
  })

  if (!can("reports:read") || !can("products:read")) return null

  return (
    <Button
      size="small"
      variant="secondary"
      isLoading={start.isPending}
      onClick={() => start.mutate()}
    >
      Export CSV
    </Button>
  )
}
