import { Alert, Button, Container, Heading, Skeleton, Switch, Text, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { ReviewQueue } from "./ReviewQueue"

function ReviewsSettings() {
  const { can } = usePermissions()
  const canRead = can("settings:read")
  const query = useQuery({
    ...rpc.admin.reviews.settings.get.queryOptions(),
    enabled: canRead,
  })

  if (!canRead) return null
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  return (
    <Container className="flex flex-col gap-3">
      {/* Keyed by the saved value so a reload restarts the switch from the server copy. */}
      <ReviewsSettingsForm key={String(query.data.enabled)} enabled={query.data.enabled} />
    </Container>
  )
}

function ReviewsSettingsForm({ enabled: saved }: { enabled: boolean }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [enabled, setEnabled] = useState(saved)

  const save = useMutation({
    mutationFn: () => rpc.admin.reviews.settings.update({ enabled }),
    onSuccess: () => {
      toast.success("Reviews setting saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reviews.settings.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Switch
          aria-label="Enable reviews"
          checked={enabled}
          disabled={!canWrite || save.isPending}
          onCheckedChange={setEnabled}
        />
        <Text size="small">Enable reviews</Text>
      </div>
      <Text size="small" className="text-muted-foreground">
        Lets signed-in customers rate and review products. Turning it off hides reviews everywhere
        and answers the API with 404.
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

/** Reviews built-in app: the store-wide on/off flag and the product review moderation queue. */
export function ReviewsPage() {
  return (
    <div className="flex flex-col gap-4">
      <Heading level="h2">Reviews</Heading>
      <ReviewsSettings />
      <ReviewQueue />
    </div>
  )
}
