import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Skeleton,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { ChannelDomains } from "./ChannelDomains"
import {
  type ChannelDetail,
  type ChannelField,
  type FieldErrors,
  toUpdateInput,
  toValues,
  type UpdateInput,
  validate,
} from "./channelForm"

const fields: { name: ChannelField; label: string; hint?: string }[] = [
  { name: "defaultCurrency", label: "Default currency" },
  { name: "currencies", label: "Currencies", hint: "Comma separated, e.g. USD, EUR" },
  { name: "defaultLang", label: "Default language" },
  { name: "langs", label: "Languages", hint: "Comma separated, e.g. en, de" },
  { name: "timezone", label: "Timezone" },
]

export function ChannelEdit({ id }: { id: string }) {
  const query = useQuery(orpc.admin.channels.get.queryOptions({ input: { id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return (
    <div className="flex flex-col gap-4">
      {/* Keyed by version: a save or a conflict reload starts the form from the server copy. */}
      <SettingsForm key={query.data.version} channel={query.data} />
      <ChannelDomains channel={query.data} />
    </div>
  )
}

function SettingsForm({ channel }: { channel: ChannelDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("channels:write")
  const [values, setValues] = useState(() => toValues(channel))
  const [errors, setErrors] = useState<FieldErrors>({})
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.admin.channels.key() })

  const save = useMutation({
    mutationFn: (input: UpdateInput) => api.admin.channels.update(input),
    onSuccess: () => {
      toast.success("Channel saved")
      void refresh()
    },
    onError: (error) => {
      setErrors({ form: toApiError(error).message })
      // A newer copy exists: reload it so the next save carries the current version.
      if (apiErrorCode(error) === "CONFLICT") void refresh()
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = toUpdateInput(channel, values)
    const found = validate(input)
    setErrors(found)
    if (Object.keys(found).length === 0) save.mutate(input)
  }

  return (
    <Container>
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <div className="flex items-center gap-2">
          <Heading level="h1">{channel.code}</Heading>
          {channel.isDefault ? <Badge size="2xsmall">Default</Badge> : null}
        </div>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          {fields.map((field) => {
            const error = errors[field.name]
            const described = error ? `${field.name}-error` : undefined
            return (
              <div key={field.name} className="flex flex-col gap-1">
                <Label htmlFor={field.name}>{field.label}</Label>
                <Input
                  id={field.name}
                  value={values[field.name]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={described}
                  onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
                />
                {error ? (
                  <Hint id={described} variant="error">
                    {error}
                  </Hint>
                ) : field.hint ? (
                  <Hint>{field.hint}</Hint>
                ) : null}
              </div>
            )
          })}
        </fieldset>
        {canSave ? (
          <div className="flex justify-end">
            <Button type="submit" isLoading={save.isPending}>
              Save
            </Button>
          </div>
        ) : null}
      </form>
    </Container>
  )
}
