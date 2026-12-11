import { Button, toast } from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Downloads the customer's personal data as JSON; the API enforces `customers:read_pii` and audits it. */
export function CustomerExportAction({ id }: { id: string }) {
  const { can } = usePermissions()
  const mutation = useMutation({
    mutationFn: () => rpc.admin.customers.exportData({ id }),
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = `customer-${id}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      if (data.truncated.length > 0) {
        toast.warning(`Export truncated: ${data.truncated.join(", ")}`)
      }
    },
    onError: (failure) => toast.error(toApiError(failure).message),
  })

  if (!can("customers:read_pii")) return null
  return (
    <Button
      type="button"
      size="small"
      variant="secondary"
      isLoading={mutation.isPending}
      onClick={() => mutation.mutate()}
    >
      Export data
    </Button>
  )
}
