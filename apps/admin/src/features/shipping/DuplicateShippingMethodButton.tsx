import { Button, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/** Copies the method as an inactive one (no channels) and opens the copy. */
export function DuplicateShippingMethodButton({ publicId }: { publicId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const duplicate = useMutation({
    mutationFn: () => rpc.admin.shippingMethods.duplicate({ publicId }),
    onSuccess: (result) => {
      toast.success("Inactive copy created")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.shippingMethods.key() })
      void navigate({
        to: "/settings/shipping/$shippingMethodId",
        params: { shippingMethodId: result.publicId },
      })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  return (
    <Button
      type="button"
      size="small"
      variant="secondary"
      isLoading={duplicate.isPending}
      onClick={() => duplicate.mutate()}
    >
      Duplicate
    </Button>
  )
}
