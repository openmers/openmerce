import { Button, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/** Copies the list with all its prices and opens the copy. */
export function DuplicatePriceListButton({ publicId }: { publicId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const duplicate = useMutation({
    mutationFn: () => rpc.admin.priceLists.duplicate({ publicId }),
    onSuccess: (result) => {
      toast.success("Copy created")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.priceLists.key() })
      void navigate({
        to: "/settings/prices/$priceListId",
        params: { priceListId: result.publicId },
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
