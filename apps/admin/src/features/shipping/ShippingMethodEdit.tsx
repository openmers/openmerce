import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { DuplicateShippingMethodButton } from "./DuplicateShippingMethodButton"
import { ShippingMethodDelete } from "./ShippingMethodDelete"
import { ShippingMethodForm } from "./ShippingMethodForm"
import {
  buildUpdate,
  type FieldErrors,
  type ShippingFormValues,
  type ShippingMethodDetail,
  toValues,
  type UpdateInput,
} from "./shippingForm"
import { useShippingOptions } from "./useShippingOptions"

type Submit = { input: UpdateInput; channelIds?: string[] }

export function ShippingMethodEdit({ id }: { id: string }) {
  const query = useQuery(rpc.admin.shippingMethods.get.queryOptions({ input: { publicId: id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} method={query.data} />
}

/** Edits against `base`; `setChannels` runs only when the channel set changed. */
function EditForm({ method }: { method: ShippingMethodDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("settings:write")
  const [base, setBase] = useState(method)
  const [values, setValues] = useState<ShippingFormValues>(() => toValues(method))
  const [errors, setErrors] = useState<FieldErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined
  const { loadFailed, ...options } = useShippingOptions()

  const save = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await rpc.admin.shippingMethods.update(input)
      if (channelIds) {
        await rpc.admin.shippingMethods.setChannels({
          publicId: input.publicId,
          channelIds,
        })
      }
      return result
    },
    onSuccess: () => {
      setBase((current) => ({ ...current, channelIds: values.channelIds }))
      toast.success("Shipping method saved")
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.shippingMethods.get.key({ input: { publicId: method.publicId } }),
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const { input, errors: found } = buildUpdate(base, values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    const changed = channelOptions ? !sameChannels(values.channelIds, base.channelIds) : false
    save.mutate({ input, channelIds: changed ? values.channelIds : undefined })
  }

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{method.name}</Heading>
        {canSave ? (
          <div className="flex items-center gap-2">
            <DuplicateShippingMethodButton publicId={method.publicId} />
            <ShippingMethodDelete publicId={method.publicId} />
          </div>
        ) : null}
      </Container>
      {loadFailed ? (
        <Alert variant="warning">
          Could not load zones, tax categories or pickup locations; enter the values by hand.
        </Alert>
      ) : null}
      <ShippingMethodForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        onChange={setValues}
        onSubmit={submit}
        channels={channelOptions}
        {...options}
      />
    </div>
  )
}
