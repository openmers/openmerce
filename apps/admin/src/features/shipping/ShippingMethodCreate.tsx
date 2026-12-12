import { Alert, Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useDefaultChannel } from "../channels/useDefaultChannel"
import { ShippingMethodForm } from "./ShippingMethodForm"
import {
  buildCreate,
  type CreateInput,
  emptyShipping,
  type FieldErrors,
  type ShippingFormValues,
} from "./shippingForm"
import { useShippingOptions } from "./useShippingOptions"

type Submit = { input: CreateInput; channelIds?: string[] }

/** New shipping method; the API links the caller's channel, then `setChannels` applies the selection. */
export function ShippingMethodCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<ShippingFormValues>(emptyShipping)
  const [errors, setErrors] = useState<FieldErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined
  const { loadFailed, ...options } = useShippingOptions()
  const selection = useDefaultChannel({
    channels: channelOptions,
    value: values.channelIds,
    onChange: (channelIds) => setValues((current) => ({ ...current, channelIds })),
  })

  const create = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await rpc.admin.shippingMethods.create(input)
      if (channelIds) {
        await rpc.admin.shippingMethods.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Shipping method created")
      void navigate({
        to: "/settings/shipping/$shippingMethodId",
        params: { shippingMethodId: result.publicId },
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function changeValues(next: ShippingFormValues) {
    if (next.channelIds !== values.channelIds) selection.markTouched()
    setValues(next)
  }

  function submit() {
    const { input, errors: found } = buildCreate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // Untouched: the API already linked the request channel, so do not replace that link.
    const channelIds = channelOptions && selection.isTouched() ? values.channelIds : undefined
    create.mutate({ input, channelIds })
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New shipping method</Heading>
      </Container>
      {loadFailed ? (
        <Alert variant="warning">
          Could not load zones, tax categories or pickup locations; enter the values by hand.
        </Alert>
      ) : null}
      <ShippingMethodForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("settings:write")}
        pending={create.isPending}
        onChange={changeValues}
        onSubmit={submit}
        channels={channelOptions}
        {...options}
      />
    </div>
  )
}
