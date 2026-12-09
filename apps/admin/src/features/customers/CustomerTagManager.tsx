import {
  Alert,
  Badge,
  Button,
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
  Skeleton,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

const listInput = {}

/** Channel-level tag manager: counts per tag plus a rename/merge confirm; writes need `customers:write`. */
export function CustomerTagManager() {
  const { can } = usePermissions()
  const canWrite = can("customers:write")
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null)

  const query = useQuery({
    ...orpc.admin.customers.tags.list.queryOptions({ input: listInput }),
    enabled: open,
  })
  const rename = useMutation({
    mutationFn: (input: { from: string; to: string }) =>
      api.admin.customers.tags.rename({ from: input.from, to: input.to }),
    onSuccess: (result) => {
      toast.success(
        result.changed > 0
          ? `Renamed on ${result.changed} customer${result.changed === 1 ? "" : "s"}`
          : "No customers changed",
      )
      setRenaming(null)
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.customers.tags.list.key({ input: listInput }),
      })
      void queryClient.invalidateQueries({ queryKey: orpc.admin.customers.list.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) setRenaming(null)
  }

  return (
    <>
      <Button type="button" size="small" variant="secondary" onClick={() => setOpen(true)}>
        Manage tags
      </Button>
      <FocusModal open={open} onOpenChange={onOpenChange}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Customer tags</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              Renaming a tag updates every customer in this channel; an existing tag is merged.
            </FocusModalDescription>
            {renaming ? (
              <div className="mt-4 flex flex-col gap-2">
                <Text size="small">
                  Rename <Badge size="2xsmall">{renaming.from}</Badge> to
                </Text>
                <Input
                  aria-label="New tag name"
                  placeholder="e.g. vip"
                  value={renaming.to}
                  onChange={(event) => setRenaming({ ...renaming, to: event.target.value })}
                />
                <Hint>Customers at the 30-tag limit without the new tag are skipped.</Hint>
              </div>
            ) : query.error ? (
              <Alert variant="error" className="mt-4">
                {toApiError(query.error).message}
              </Alert>
            ) : !query.data ? (
              <Skeleton className="mt-4 h-24 w-full" />
            ) : query.data.items.length === 0 ? (
              <Text size="small" className="mt-4 text-muted-foreground">
                No tags yet.
              </Text>
            ) : (
              <div className="mt-4 flex flex-col gap-2">
                {query.data.items.map((item) => (
                  <div key={item.tag} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Badge size="2xsmall">{item.tag}</Badge>
                      <Text size="small" className="text-muted-foreground">
                        {item.customerCount} customer{item.customerCount === 1 ? "" : "s"}
                      </Text>
                    </div>
                    {canWrite ? (
                      <Button
                        type="button"
                        size="small"
                        variant="secondary"
                        aria-label={`Rename or merge ${item.tag}`}
                        onClick={() => setRenaming({ from: item.tag, to: "" })}
                      >
                        Rename
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </FocusModalBody>
          <FocusModalFooter>
            {renaming ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={rename.isPending}
                  onClick={() => setRenaming(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  isLoading={rename.isPending}
                  disabled={renaming.to.trim().length === 0}
                  onClick={() => rename.mutate(renaming)}
                >
                  Rename tag
                </Button>
              </>
            ) : (
              <FocusModalClose asChild>
                <Button type="button" variant="secondary">
                  Close
                </Button>
              </FocusModalClose>
            )}
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
