import {
  Alert,
  Button,
  Checkbox,
  Copy,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  Text,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { PermissionsField } from "../roles/PermissionsField"
import {
  type ApiKeyCreateInput,
  type ApiKeyCreateResult,
  buildCreate,
  type ChannelOption,
  type CreateErrors,
  type CreateValues,
  emptyCreate,
} from "./apiKeysForm"

/** Opens the create dialog and shows the secret once, then forgets it on close. */
export function CreateApiKey() {
  const queryClient = useQueryClient()
  const { can, permissions } = usePermissions()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<CreateValues>(emptyCreate)
  const [errors, setErrors] = useState<CreateErrors>({})
  const [result, setResult] = useState<ApiKeyCreateResult | null>(null)
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: open && can("channels:read"),
  })

  const create = useMutation({
    mutationFn: (input: ApiKeyCreateInput) => rpc.admin.apiKeys.create(input),
    onSuccess: (data) => {
      setResult(data)
      void queryClient.invalidateQueries({ queryKey: rpc.admin.apiKeys.key() })
    },
    onError: (failure) => setErrors({ form: toApiError(failure).message }),
  })

  function close() {
    setOpen(false)
    setValues(emptyCreate)
    setErrors({})
    setResult(null)
  }

  function openDialog() {
    setValues(emptyCreate)
    setErrors({})
    setResult(null)
    setOpen(true)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const built = buildCreate(values)
    setErrors(built.errors)
    if (built.input) create.mutate(built.input)
  }

  function toggleChannel(id: string, checked: boolean) {
    setValues((current) => ({
      ...current,
      channelIds: checked
        ? [...current.channelIds, id]
        : current.channelIds.filter((item) => item !== id),
    }))
  }

  return (
    <>
      <Button size="small" variant="secondary" className="ml-auto" onClick={openDialog}>
        Create API key
      </Button>
      <FocusModal open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <FocusModalContent>
          {result ? (
            <>
              <FocusModalHeader>
                <FocusModalTitle>API key created</FocusModalTitle>
              </FocusModalHeader>
              <FocusModalBody className="flex flex-col gap-3">
                <Alert variant="warning">This key is shown only once. Copy it now.</Alert>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="api-key-secret">API key</Label>
                  <div className="flex items-center gap-2">
                    <Input id="api-key-secret" readOnly value={result.key} />
                    <Copy content={result.key} />
                  </div>
                  <Hint>Prefix {result.keyPrefix} identifies this key in the list.</Hint>
                </div>
              </FocusModalBody>
              <FocusModalFooter>
                <Button type="button" onClick={close}>
                  Done
                </Button>
              </FocusModalFooter>
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              <FocusModalHeader>
                <FocusModalTitle>Create API key</FocusModalTitle>
              </FocusModalHeader>
              <FocusModalBody className="flex flex-col gap-3">
                <FocusModalDescription>
                  The key acts as this admin, limited to the selected permissions and channels.
                </FocusModalDescription>
                {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}

                <div className="flex flex-col gap-1">
                  <Label htmlFor="api-key-name">Name</Label>
                  <Input
                    id="api-key-name"
                    value={values.name}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={errors.name ? "api-key-name-error" : undefined}
                    onChange={(event) => setValues({ ...values, name: event.target.value })}
                  />
                  {errors.name ? (
                    <Hint id="api-key-name-error" variant="error">
                      {errors.name}
                    </Hint>
                  ) : (
                    <Hint>Use a name that says where the key is used.</Hint>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label>Permissions</Label>
                  <PermissionsField
                    permissions={permissions}
                    value={values.permissions}
                    disabled={create.isPending}
                    onChange={(next) => setValues({ ...values, permissions: next })}
                  />
                  {errors.permissions ? <Hint variant="error">{errors.permissions}</Hint> : null}
                </div>

                <div className="flex flex-col gap-2">
                  <Label>Channels</Label>
                  {(channels.data ?? []).length === 0 ? (
                    <Text size="small" className="text-muted-foreground">
                      All channels; channel scoping needs channel access.
                    </Text>
                  ) : (
                    (channels.data ?? []).map((channel: ChannelOption) => (
                      <div key={channel.id} className="flex items-center gap-2">
                        <Checkbox
                          aria-label={channel.code}
                          checked={values.channelIds.includes(channel.id)}
                          disabled={create.isPending}
                          onCheckedChange={(checked) => toggleChannel(channel.id, checked === true)}
                        />
                        <Text size="small">{channel.code}</Text>
                      </div>
                    ))
                  )}
                  <Hint>Leave every channel unchecked to allow all channels.</Hint>
                </div>

                <div className="flex flex-col gap-1">
                  <Label htmlFor="api-key-expires">Expires</Label>
                  <Input
                    id="api-key-expires"
                    type="date"
                    value={values.expiresOn}
                    disabled={create.isPending}
                    aria-invalid={errors.expiresOn ? true : undefined}
                    aria-describedby={errors.expiresOn ? "api-key-expires-error" : undefined}
                    onChange={(event) => setValues({ ...values, expiresOn: event.target.value })}
                  />
                  {errors.expiresOn ? (
                    <Hint id="api-key-expires-error" variant="error">
                      {errors.expiresOn}
                    </Hint>
                  ) : (
                    <Hint>Optional. The key stops working after this day.</Hint>
                  )}
                </div>
              </FocusModalBody>
              <FocusModalFooter>
                <FocusModalClose asChild>
                  <Button type="button" variant="secondary" disabled={create.isPending}>
                    Cancel
                  </Button>
                </FocusModalClose>
                <Button type="submit" isLoading={create.isPending}>
                  Create key
                </Button>
              </FocusModalFooter>
            </form>
          )}
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
