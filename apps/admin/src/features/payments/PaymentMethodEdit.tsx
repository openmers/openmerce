import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { PaymentMethodDelete } from "./PaymentMethodDelete"
import { PaymentMethodForm } from "./PaymentMethodForm"
import {
  buildUpdate,
  type FieldErrors,
  type PaymentFormValues,
  type PaymentMethodDetail,
  toValues,
  type UpdateInput,
} from "./paymentsForm"

type Submit = { input: UpdateInput; channelIds?: string[] }

export function PaymentMethodEdit({ code }: { code: string }) {
  const query = useQuery(orpc.admin.paymentMethods.get.queryOptions({ input: { code } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.code} method={query.data} />
}

/** Edits against `base`; `setChannels` runs only when the channel set changed. */
function EditForm({ method }: { method: PaymentMethodDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("settings:write")
  const [base, setBase] = useState(method)
  const [values, setValues] = useState<PaymentFormValues>(() => toValues(method))
  const [errors, setErrors] = useState<FieldErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined

  const save = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await api.admin.paymentMethods.update(input)
      if (channelIds) {
        await api.admin.paymentMethods.setChannels({ code: input.code, channelIds })
      }
      return result
    },
    onSuccess: () => {
      setBase((current) => ({ ...current, channelIds: values.channelIds }))
      toast.success("Payment method saved")
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.paymentMethods.get.key({ input: { code: method.code } }),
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
        {canSave ? <PaymentMethodDelete code={method.code} /> : null}
      </Container>
      <PaymentMethodForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        onChange={setValues}
        onSubmit={submit}
        channels={channelOptions}
      />
    </div>
  )
}
