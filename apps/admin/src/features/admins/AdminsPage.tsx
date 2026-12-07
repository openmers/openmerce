import {
  Alert,
  createDataTableColumnHelper,
  DataTable,
  DataTableTable,
  DataTableToolbar,
  Heading,
  StatusBadge,
  useDataTable,
} from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { type AdminListItem, assignmentsLabel, statusColor, statusLabel } from "./adminsForm"
import { InviteAdmin } from "./InviteAdmin"

const column = createDataTableColumnHelper<AdminListItem>()

/** Every admin; a store has few, so the list is not paginated. */
export function AdminsPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery(orpc.admin.admins.list.queryOptions())
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })
  const columns = [
    column.accessor("name", { header: "Name" }),
    column.accessor("email", { header: "Email" }),
    column.accessor("status", {
      header: "Status",
      cell: ({ row }) => (
        <StatusBadge color={statusColor(row.original.status)}>
          {statusLabel(row.original.status)}
        </StatusBadge>
      ),
    }),
    column.display({
      id: "assignments",
      header: "Assignments",
      cell: ({ row }) => assignmentsLabel(row.original.assignments, channels.data),
    }),
  ]
  const instance = useDataTable({
    data: query.data ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
    onRowClick: (_event, row) =>
      void navigate({ to: "/settings/admins/$adminId", params: { adminId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Admins</Heading>
        {can("admins:write") ? <InviteAdmin /> : null}
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: "No admins",
              description: "Invite a teammate to manage the store.",
            },
          }}
        />
      )}
    </DataTable>
  )
}
