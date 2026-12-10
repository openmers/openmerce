import { Alert, Button, Heading, Hint, Skeleton, Switch, Text, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

type ExternalTaxState = { enabled: boolean; configured: boolean }

/** Settings → Tax → External tax: the channel opt-in, with the server provider state. */
export function ExternalTaxSection() {
  const query = useQuery(rpc.admin.tax.external.get.queryOptions())

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="mx-6 h-16" />

  return (
    <div className="flex flex-col gap-2 px-6">
      <Heading level="h3">External tax</Heading>
      {/* Keyed by the server copy so a reload restarts the switch from the saved value. */}
      <ExternalTaxForm key={String(query.data.enabled)} state={query.data} />
    </div>
  )
}

function ExternalTaxForm({ state }: { state: ExternalTaxState }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [enabled, setEnabled] = useState(state.enabled)

  const save = useMutation({
    mutationFn: () => rpc.admin.tax.external.update({ enabled }),
    onSuccess: () => {
      toast.success("External tax setting saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.tax.external.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <div className="flex max-w-lg flex-col gap-3">
      <div className="flex items-center gap-2">
        <Switch
          aria-label="Use external tax service"
          checked={enabled}
          disabled={!canWrite || !state.configured}
          onCheckedChange={setEnabled}
        />
        <Text size="small">Use external tax service</Text>
      </div>
      <Text size="small" className="text-muted-foreground">
        {state.configured
          ? "This server has an external tax provider configured. Cart tax falls back to the internal rates on any failure."
          : "No external tax provider is configured on this server. Set the provider URL to enable this option."}
      </Text>
      {!state.configured ? (
        <Hint variant="error">Turning this on has no effect until a provider is configured.</Hint>
      ) : null}
      {canWrite ? (
        <div className="flex justify-end">
          <Button
            type="button"
            isLoading={save.isPending}
            disabled={!state.configured || enabled === state.enabled}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </div>
  )
}
