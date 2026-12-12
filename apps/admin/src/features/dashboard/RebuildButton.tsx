import { Alert, Button, prompt, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/** Confirmed, audited full summary rebuild; it runs in the background. */
export function RebuildButton() {
  const queryClient = useQueryClient()
  const [message, setMessage] = useState<string | null>(null)
  const rebuild = useMutation({
    mutationFn: () => rpc.admin.reports.rebuild({}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.overview.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.topProducts.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.taxSummary.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.lowStock.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.topCustomers.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.paymentMethods.key() })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reports.newReturning.key() })
      setMessage("Rebuild started. Numbers update in the background.")
      toast.success("Report rebuild started")
    },
    onError: (error) => {
      const text = toApiError(error).message
      setMessage(text)
      toast.error(text)
    },
  })

  async function confirm() {
    const ok = await prompt({
      title: "Rebuild report summaries",
      description:
        "Rebuild every report summary row for this channel from order and refund history. This can take a while.",
      confirmText: "Rebuild",
    })
    if (ok) rebuild.mutate()
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        size="small"
        type="button"
        isLoading={rebuild.isPending}
        onClick={() => void confirm()}
      >
        Rebuild summaries
      </Button>
      {message ? (
        <Alert variant={rebuild.isError ? "error" : "success"} className="w-full">
          {message}
        </Alert>
      ) : null}
    </div>
  )
}
