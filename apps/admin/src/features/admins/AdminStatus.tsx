import { Alert, Hint, Label, StatusBadge, Switch, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { type AdminDetail, statusColor, statusLabel } from "./adminsForm"

/** Active ↔ suspended switch; invited admins become active only by accepting their invite. */
export function AdminStatus({
  admin,
  canWrite,
  self,
}: {
  admin: AdminDetail
  canWrite: boolean
  self: boolean
}) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const setStatus = useMutation({
    mutationFn: (status: "active" | "suspended") =>
      api.admin.admins.setStatus({ adminId: admin.publicId, status }),
    onSuccess: () => {
      setError(null)
      toast.success("Status updated")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.admins.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  return (
    <div className="flex flex-col gap-2">
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex items-center gap-2">
        <StatusBadge color={statusColor(admin.status)}>{statusLabel(admin.status)}</StatusBadge>
        {admin.status === "invited" ? (
          <Hint>Invited admins become active when they accept the invite.</Hint>
        ) : canWrite ? (
          <>
            <Switch
              id="admin-active"
              checked={admin.status === "active"}
              disabled={self || setStatus.isPending}
              aria-label="Active"
              onCheckedChange={(active) => setStatus.mutate(active ? "active" : "suspended")}
            />
            <Label htmlFor="admin-active">Active</Label>
          </>
        ) : null}
      </div>
    </div>
  )
}
