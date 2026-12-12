import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Skeleton,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"

type Note = {
  id: number
  body: string
  visibility: "internal" | "customer"
  pinned: boolean
  authorName: string
  createdAt: number
  editedAt: number | null
  editable: boolean
}

/** Internal notes of one order: list, add, and the author/window-gated edit, pin and delete. */
export function NotesSection({ orderId }: { orderId: string }) {
  const { can } = usePermissions()
  const canWrite = can("orders:write")
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null)

  const query = useQuery(rpc.admin.orders.notes.list.queryOptions({ input: { orderId } }))
  const invalidate = () =>
    void queryClient.invalidateQueries({
      queryKey: rpc.admin.orders.notes.list.key({ input: { orderId } }),
    })

  const onError = (error: unknown) => toast.error(toApiError(error).message)
  const add = useMutation({
    mutationFn: () => rpc.admin.orders.notes.add({ orderId, body: draft }),
    onSuccess: () => {
      setDraft("")
      invalidate()
    },
    onError,
  })
  const edit = useMutation({
    mutationFn: (input: { id: number; body: string }) =>
      rpc.admin.orders.notes.edit({ orderId, id: input.id, body: input.body }),
    onSuccess: () => {
      setEditing(null)
      invalidate()
    },
    onError,
  })
  const pin = useMutation({
    mutationFn: (id: number) => rpc.admin.orders.notes.pin({ orderId, id }),
    onSuccess: invalidate,
    onError,
  })
  const remove = useMutation({
    mutationFn: (id: number) => rpc.admin.orders.notes.delete({ orderId, id }),
    onSuccess: invalidate,
    onError,
  })

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />
  const notes = query.data.items as Note[]

  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3">Notes</Heading>
      {notes.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No notes yet.
        </Text>
      ) : null}
      {notes.map((note) => (
        <Container key={note.id} className="flex flex-col gap-2 px-0">
          <div className="flex flex-wrap items-center gap-2">
            {note.visibility === "customer" ? (
              <Badge size="2xsmall" color="blue">
                Customer
              </Badge>
            ) : null}
            {note.pinned ? <Badge size="2xsmall">Pinned</Badge> : null}
            <Text size="small">{note.authorName}</Text>
            <Text size="small" className="text-muted-foreground">
              {formatDate(note.createdAt)}
              {note.editedAt ? " (edited)" : ""}
            </Text>
          </div>
          {editing?.id === note.id ? (
            <div className="flex flex-col gap-2">
              <Textarea
                aria-label="Edit note"
                rows={3}
                value={editing.body}
                onChange={(event) => setEditing({ id: note.id, body: event.target.value })}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="small"
                  disabled={edit.isPending || editing.body.trim().length === 0}
                  onClick={() => edit.mutate({ id: note.id, body: editing.body })}
                >
                  Save
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Text size="small">{note.body}</Text>
          )}
          {canWrite && editing?.id !== note.id ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="small"
                variant="secondary"
                disabled={pin.isPending}
                onClick={() => pin.mutate(note.id)}
              >
                {note.pinned ? "Unpin" : "Pin"}
              </Button>
              {note.editable ? (
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  onClick={() => setEditing({ id: note.id, body: note.body })}
                >
                  Edit
                </Button>
              ) : null}
              <Button
                type="button"
                size="small"
                variant="secondary"
                disabled={remove.isPending}
                onClick={() => remove.mutate(note.id)}
              >
                Delete
              </Button>
            </div>
          ) : null}
        </Container>
      ))}
      {canWrite ? (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label="New note"
            rows={3}
            placeholder="Add an internal note"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="button"
            size="small"
            disabled={add.isPending || draft.trim().length === 0}
            onClick={() => add.mutate()}
          >
            Add note
          </Button>
        </div>
      ) : null}
    </Container>
  )
}
