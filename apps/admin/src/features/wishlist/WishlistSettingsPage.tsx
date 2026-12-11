import { Alert, Button, Container, Heading, Skeleton, Switch, Text, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Settings → Favourites: the store-wide on/off flag of the favourites built-in app. */
export function WishlistSettingsPage() {
  const query = useQuery(rpc.admin.wishlist.settings.get.queryOptions())

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-32 w-full" />

  return (
    <Container className="flex flex-col gap-4">
      <Heading level="h2">Favourites</Heading>
      {/* Keyed by the saved value so a reload restarts the switch from the server copy. */}
      <WishlistSettingsForm key={String(query.data.enabled)} enabled={query.data.enabled} />
    </Container>
  )
}

function WishlistSettingsForm({ enabled: saved }: { enabled: boolean }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [enabled, setEnabled] = useState(saved)

  const save = useMutation({
    mutationFn: () => rpc.admin.wishlist.settings.update({ enabled }),
    onSuccess: () => {
      toast.success("Favourites setting saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.wishlist.settings.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <div className="flex max-w-lg flex-col gap-3">
      <div className="flex items-center gap-2">
        <Switch
          aria-label="Enable favourites"
          checked={enabled}
          disabled={!canWrite || save.isPending}
          onCheckedChange={setEnabled}
        />
        <Text size="small">Enable favourites</Text>
      </div>
      <Text size="small" className="text-muted-foreground">
        Lets signed-in customers save products from the product page and manage them in their
        account. Turning it off hides both everywhere and answers the API with 404.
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
