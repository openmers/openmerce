import {
  Alert,
  Button,
  Container,
  Heading,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Settings → Back in stock: the store-wide on/off flag and how many shoppers wait per variant. */
export function BackInStockSettingsPage() {
  const query = useQuery(rpc.admin.backInStock.settings.get.queryOptions())
  const { can } = usePermissions()

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-32 w-full" />

  return (
    <Container className="flex flex-col gap-4">
      <Heading level="h2">Back in stock</Heading>
      {/* Keyed by the saved value so a reload restarts the switch from the server copy. */}
      <BackInStockSettingsForm key={String(query.data.enabled)} enabled={query.data.enabled} />
      {can("stock:read") ? <BackInStockDemand /> : null}
    </Container>
  )
}

function BackInStockSettingsForm({ enabled: saved }: { enabled: boolean }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [enabled, setEnabled] = useState(saved)

  const save = useMutation({
    mutationFn: () => rpc.admin.backInStock.settings.update({ enabled }),
    onSuccess: () => {
      toast.success("Back-in-stock setting saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.backInStock.settings.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <div className="flex max-w-lg flex-col gap-3">
      <div className="flex items-center gap-2">
        <Switch
          aria-label="Enable back-in-stock alerts"
          checked={enabled}
          disabled={!canWrite || save.isPending}
          onCheckedChange={setEnabled}
        />
        <Text size="small">Enable back-in-stock alerts</Text>
      </div>
      <Text size="small" className="text-muted-foreground">
        Lets shoppers leave their e-mail on an out-of-stock variant to hear when it returns. Turning
        it off hides the sign-up form; existing sign-ups are kept.
      </Text>
      {canWrite ? (
        <div className="flex justify-end">
          <Button
            type="button"
            isLoading={save.isPending}
            disabled={enabled === saved}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** Variants with the most pending sign-ups in the current channel; addresses never reach the admin. */
function BackInStockDemand() {
  const query = useQuery(rpc.admin.backInStock.subscriptions.demand.queryOptions({ input: {} }))

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  return (
    <div className="flex flex-col gap-2">
      <Heading level="h3">Waiting shoppers</Heading>
      {query.data.items.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No one is waiting for a restock.
        </Text>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Product</TableHeaderCell>
                <TableHeaderCell>SKU</TableHeaderCell>
                <TableHeaderCell className="text-right">Waiting</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map((item) => (
                <TableRow key={item.variantId}>
                  <TableCell>{item.name}</TableCell>
                  <TableCell>{item.sku}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.waiting}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
