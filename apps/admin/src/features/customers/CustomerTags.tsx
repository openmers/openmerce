import { Badge, Button, Container, Heading, Input, Text, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Customer tags: chips with remove, plus an add field. Writes only with `customers:write`. */
export function CustomerTags({ id, tags }: { id: string; tags: string[] }) {
  const { can } = usePermissions()
  const canWrite = can("customers:write")
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState("")
  const invalidate = () =>
    void queryClient.invalidateQueries({
      queryKey: orpc.admin.customers.get.key({ input: { id } }),
    })
  const onError = (error: unknown) => toast.error(toApiError(error).message)

  const add = useMutation({
    mutationFn: () => api.admin.customers.tags.add({ customerId: id, tag: draft }),
    onSuccess: () => {
      setDraft("")
      invalidate()
    },
    onError,
  })
  const remove = useMutation({
    mutationFn: (tag: string) => api.admin.customers.tags.remove({ customerId: id, tag }),
    onSuccess: invalidate,
    onError,
  })

  return (
    <Container className="flex flex-col gap-2 px-0">
      <Heading level="h3">Tags</Heading>
      <div className="flex flex-wrap items-center gap-2">
        {tags.length === 0 ? (
          <Text size="small" className="text-muted-foreground">
            No tags yet.
          </Text>
        ) : null}
        {tags.map((tag) => (
          <div key={tag} className="flex items-center gap-1">
            <Badge size="2xsmall">{tag}</Badge>
            {canWrite ? (
              <Button
                type="button"
                size="small"
                variant="secondary"
                aria-label={`Remove tag ${tag}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(tag)}
              >
                Remove
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      {canWrite ? (
        <div className="flex items-end gap-2">
          <Input
            aria-label="New tag"
            placeholder="e.g. vip"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="button"
            size="small"
            disabled={add.isPending || draft.trim().length === 0}
            onClick={() => add.mutate()}
          >
            Add tag
          </Button>
        </div>
      ) : null}
    </Container>
  )
}
