import {
  Alert,
  Button,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Skeleton,
  Switch,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

type ReturnSettings = {
  maxDays: number
  description: string
  customerCanRequest: boolean
  autoApprove: boolean
}

/** Settings → Returns: the channel's return window, policy text and request behaviour. */
export function ReturnSettingsPage() {
  const query = useQuery(orpc.admin.returns.settings.get.queryOptions())

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />

  return (
    <Container className="flex flex-col gap-4">
      <Heading level="h2">Return settings</Heading>
      {/* Keyed by the server copy: an update reload restarts the form from saved values. */}
      <ReturnSettingsForm key={JSON.stringify(query.data)} settings={query.data} />
    </Container>
  )
}

function ReturnSettingsForm({ settings }: { settings: ReturnSettings }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("settings:write")
  const [days, setDays] = useState(String(settings.maxDays))
  const [description, setDescription] = useState(settings.description)
  const [customerCanRequest, setCustomerCanRequest] = useState(settings.customerCanRequest)
  const [autoApprove, setAutoApprove] = useState(settings.autoApprove)

  const maxDays = Number(days)
  const invalid = !Number.isInteger(maxDays) || maxDays < 1 || maxDays > 365

  const save = useMutation({
    mutationFn: () =>
      api.admin.returns.settings.update({
        maxDays,
        description: description.trim(),
        customerCanRequest,
        autoApprove,
      }),
    onSuccess: () => {
      toast.success("Return settings saved")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.returns.settings.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!invalid) save.mutate()
  }

  return (
    <form className="flex max-w-lg flex-col gap-3" onSubmit={submit} noValidate>
      <fieldset className="flex flex-col gap-3" disabled={!canSave}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="return-window">Return window (days)</Label>
          <Input
            id="return-window"
            inputMode="numeric"
            value={days}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? "return-window-error" : undefined}
            onChange={(event) => setDays(event.target.value)}
          />
          {invalid ? (
            <Hint id="return-window-error" variant="error">
              Enter a whole number from 1 to 365.
            </Hint>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="return-description">Description</Label>
          <Textarea
            id="return-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <Text size="small" className="text-muted-foreground">
            Shown to customers on the return form.
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            aria-label="Allow customer requests"
            checked={customerCanRequest}
            onCheckedChange={setCustomerCanRequest}
          />
          <Text size="small">Allow customer requests</Text>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            aria-label="Auto-approve returns"
            checked={autoApprove}
            onCheckedChange={setAutoApprove}
          />
          <Text size="small">Auto-approve returns</Text>
        </div>
      </fieldset>
      {canSave ? (
        <div className="flex justify-end">
          <Button type="submit" isLoading={save.isPending} disabled={invalid}>
            Save
          </Button>
        </div>
      ) : null}
    </form>
  )
}
