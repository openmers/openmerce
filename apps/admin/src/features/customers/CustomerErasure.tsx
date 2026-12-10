import { Container, Heading, Switch, Text, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"

/**
 * Erasure status: the customer's pending deletion request (anonymized 10 days after it unless held)
 * and the legal hold switch. The API enforces `customers:write`; without it the switch is read-only.
 */
export function CustomerErasure({
  id,
  deletionRequestedAt,
  legalHold,
}: {
  id: string
  deletionRequestedAt: number | null
  legalHold: boolean
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()

  const mutation = useMutation({
    mutationFn: (on: boolean) => rpc.admin.customers.setLegalHold({ id, on }),
    onSuccess: (_, on) => {
      toast.success(on ? "Legal hold set" : "Legal hold cleared")
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.customers.get.key({ input: { id } }),
      })
    },
    onError: (failure) => toast.error(toApiError(failure).message),
  })

  return (
    <Container className="flex flex-col gap-2">
      <Heading level="h3">Data deletion</Heading>
      <Text size="small">
        {deletionRequestedAt === null
          ? "No deletion request."
          : `Deletion requested on ${formatDate(deletionRequestedAt)}. ${
              legalHold
                ? "On hold: data is kept until the hold is cleared."
                : "Personal data is erased 10 days after the request."
            }`}
      </Text>
      <div className="flex items-center gap-2">
        <Switch
          aria-label="Legal hold"
          checked={legalHold}
          disabled={!can("customers:write") || mutation.isPending}
          onCheckedChange={(on) => mutation.mutate(on)}
        />
        <Text size="small">Legal hold (blocks erasure)</Text>
      </div>
    </Container>
  )
}
