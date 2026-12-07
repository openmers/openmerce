import {
  Alert,
  Badge,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Text,
  useDataTable,
} from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import type { RoleListItem } from "./rolesForm"

const column = createDataTableColumnHelper<RoleListItem>()
const columns = [
  column.accessor("name", { header: "Name" }),
  column.accessor("code", { header: "Code" }),
  column.accessor("isSystem", {
    header: "Type",
    cell: ({ row }) =>
      row.original.isSystem ? (
        <Badge size="2xsmall">System</Badge>
      ) : (
        <Text size="small" className="text-muted-foreground">
          Custom
        </Text>
      ),
  }),
  column.display({
    id: "permissions",
    header: "Permissions",
    cell: ({ row }) => (row.original.isSystem ? "All" : row.original.permissions.length),
  }),
  column.accessor("assignmentCount", { header: "Assignments" }),
]

/** Every role; a store has few, so the list is not paginated. */
export function RolesPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery(orpc.admin.roles.list.queryOptions())
  const instance = useDataTable({
    data: query.data ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
    onRowClick: (_event, row) =>
      void navigate({ to: "/settings/roles/$roleId", params: { roleId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Roles</Heading>
        {can("roles:write") ? (
          <Button
            size="small"
            variant="secondary"
            className="ml-auto"
            onClick={() => navigate({ to: "/settings/roles/new" })}
          >
            New role
          </Button>
        ) : null}
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: "No roles",
              description: "Create a role to group permissions for your team.",
            },
          }}
        />
      )}
    </DataTable>
  )
}
