import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useDefaultChannel } from "../channels/useDefaultChannel"
import { PaymentMethodForm } from "./PaymentMethodForm"
import {
  buildCreate,
  type CreateInput,
  emptyPayment,
  type FieldErrors,
  type PaymentFormValues,
} from "./paymentsForm"

type Submit = { input: CreateInput; channelIds?: string[] }

/** New payment method; the API links the caller's channel, then `setChannels` applies the selection. */
export function PaymentMethodCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<PaymentFormValues>(emptyPayment)
  const [errors, setErrors] = useState<FieldErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined
  const selection = useDefaultChannel({
    channels: channelOptions,
    value: values.channelIds,
    onChange: (channelIds) => setValues((current) => ({ ...current, channelIds })),
  })

  const create = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await api.admin.paymentMethods.create(input)
      if (channelIds) {
        await api.admin.paymentMethods.setChannels({ code: result.code, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Payment method created")
      void navigate({
        to: "/settings/payments/$paymentMethodCode",
        params: { paymentMethodCode: result.code },
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function changeValues(next: PaymentFormValues) {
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
        <Heading level="h1">New payment method</Heading>
      </Container>
      <PaymentMethodForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("settings:write")}
        pending={create.isPending}
        onChange={changeValues}
        onSubmit={submit}
        channels={channelOptions}
      />
    </div>
  )
}
