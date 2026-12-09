import {
  Alert,
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Input,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

const COUNT_LABELS: Record<string, string> = {
  orders: "orders",
  carts: "carts",
  addresses: "addresses",
  groupMemberships: "group memberships",
  tags: "tags",
  notes: "notes",
  consents: "consents",
  channelLinks: "channel links",
}

/** Irreversible merge of this customer (the source) into a kept customer found by search. */
export function MergeCustomerAction({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [keepId, setKeepId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const preview = useQuery({
    ...orpc.admin.customers.mergePreview.queryOptions({
      input: { keepId: keepId ?? "", mergeId: id },
    }),
    enabled: open && keepId !== null,
    retry: false,
  })
  const search = useQuery({
    ...orpc.admin.customers.list.queryOptions({
      input: { limit: 5, q: draft.trim(), state: "active" },
    }),
    enabled: open && draft.trim().length >= 2,
  })
  const candidates = (search.data?.items ?? []).filter((customer) => customer.id !== id)
  const merge = useMutation({
    mutationFn: (target: string) => api.admin.customers.merge({ keepId: target, mergeId: id }),
    onSuccess: () => {
      toast.success("Customers merged")
      // Close first and drop the kept id so the preview is not refetched for a merged pair (409).
      setOpen(false)
      setKeepId(null)
      void queryClient.invalidateQueries({ queryKey: orpc.admin.customers.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (!can("customers:write")) return null

  const report = keepId !== null ? preview.data : undefined
  const counts = report
    ? Object.entries(report.counts).map(([key, n]) => `${COUNT_LABELS[key] ?? key}: ${n}`)
    : []

  return (
    <>
      <Button
        type="button"
        size="small"
        variant="secondary"
        onClick={() => {
          setDraft("")
          setKeepId(null)
          setError(null)
          setOpen(true)
        }}
      >
        Merge into another customer
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Merge into another customer</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            <FocusModalDescription>
              Orders, carts, addresses, notes, consents, tags and groups move to the kept customer.
              This customer can no longer sign in. This cannot be undone.
            </FocusModalDescription>
            <Input
              type="search"
              aria-label="Search the kept customer"
              placeholder="Search by name, email or phone"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setKeepId(null)
                setError(null)
              }}
            />
            {keepId === null && candidates.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {candidates.map((customer) => (
                  <li key={customer.id}>
                    <Button
                      type="button"
                      size="small"
                      variant="secondary"
                      onClick={() => setKeepId(customer.id)}
                    >
                      {customer.email}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {preview.error && keepId !== null ? (
              <Alert variant="error">{toApiError(preview.error).message}</Alert>
            ) : null}
            {report ? (
              <div className="flex flex-col gap-1">
                <Text size="small">Keep: {report.keep.email}</Text>
                <Text size="small">Moves {counts.join(", ")}</Text>
                {report.conflicts.duplicateTags.length > 0 ? (
                  <Text size="small">
                    Duplicate tags: {report.conflicts.duplicateTags.join(", ")}
                  </Text>
                ) : null}
                <Text size="small">
                  Addresses after merge: {report.conflicts.addressesAfterMerge}
                </Text>
                {report.conflicts.hiddenChannelOrders > 0 ? (
                  <Text size="small">
                    Orders in other channels: {report.conflicts.hiddenChannelOrders}
                  </Text>
                ) : null}
                {report.blockers.length > 0 ? (
                  <Alert variant="error">Blocked: {report.blockers.join(", ")}</Alert>
                ) : null}
              </div>
            ) : null}
            {error ? <Alert variant="error">{error}</Alert> : null}
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={merge.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button
              type="button"
              variant="danger"
              disabled={!report?.canMerge}
              isLoading={merge.isPending}
              onClick={() => keepId && merge.mutate(keepId)}
            >
              Merge customers
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
