import {
  Alert,
  Button,
  Hint,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import {
  type AdminAssignment,
  type AdminDetail,
  type ChannelOption,
  channelCode,
  type RoleOption,
} from "./adminsForm"
import { RoleChannelPicker } from "./RoleChannelPicker"

/** Assignments table with add and remove; self changes stay disabled because the API refuses them. */
export function AdminAssignments({
  admin,
  roles,
  channels,
  canWrite,
  self,
}: {
  admin: AdminDetail
  roles: RoleOption[] | undefined
  channels: ChannelOption[] | undefined
  canWrite: boolean
  self: boolean
}) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<{ roleId: string; channelId: string | null }>({
    roleId: "",
    channelId: null,
  })
  const [error, setError] = useState<string | null>(null)
  const disabled = !canWrite || self

  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.admin.admins.key() })
  const add = useMutation({
    mutationFn: () =>
      api.admin.admins.assign({
        adminId: admin.publicId,
        roleId: draft.roleId,
        channelId: draft.channelId,
      }),
    onSuccess: () => {
      setError(null)
      setDraft({ roleId: "", channelId: null })
      toast.success("Assignment added")
      void refresh()
    },
    onError: (failure) => setError(toApiError(failure).message),
  })
  const remove = useMutation({
    mutationFn: (assignment: AdminAssignment) =>
      api.admin.admins.unassign({
        adminId: admin.publicId,
        roleId: assignment.roleId,
        channelId: assignment.channelId,
      }),
    onSuccess: () => {
      setError(null)
      toast.success("Assignment removed")
      void refresh()
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  function assign() {
    if (draft.roleId === "") {
      setError("Choose a role before adding an assignment.")
      return
    }
    add.mutate()
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <Alert variant="error">{error}</Alert> : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Role</TableHeaderCell>
            <TableHeaderCell>Channel</TableHeaderCell>
            {canWrite ? <TableHeaderCell /> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {admin.assignments.map((assignment) => (
            <TableRow key={`${assignment.roleId}:${assignment.channelId ?? "all"}`}>
              <TableCell>{assignment.roleCode}</TableCell>
              <TableCell>{channelCode(channels, assignment.channelId)}</TableCell>
              {canWrite ? (
                <TableCell className="flex justify-end">
                  <Button
                    size="small"
                    variant="danger"
                    disabled={disabled || remove.isPending}
                    aria-label={`Remove ${assignment.roleCode}`}
                    onClick={() => remove.mutate(assignment)}
                  >
                    Remove
                  </Button>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {admin.assignments.length === 0 ? <Hint>This admin has no assignments.</Hint> : null}

      {canWrite ? (
        roles && channels ? (
          <div className="flex flex-wrap items-end gap-2">
            <RoleChannelPicker
              idPrefix="assign"
              roleId={draft.roleId}
              channelId={draft.channelId}
              roles={roles}
              channels={channels}
              disabled={disabled || add.isPending}
              onChange={setDraft}
            />
            <Button
              type="button"
              size="small"
              variant="secondary"
              disabled={disabled}
              isLoading={add.isPending}
              onClick={assign}
            >
              Add assignment
            </Button>
          </div>
        ) : (
          <Hint>Role and channel lists are unavailable.</Hint>
        )
      ) : null}
    </div>
  )
}
