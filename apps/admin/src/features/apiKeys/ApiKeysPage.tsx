import {
  Alert,
  Code,
  createDataTableColumnHelper,
  DataTable,
  DataTableTable,
  DataTableToolbar,
  Heading,
  StatusBadge,
  Text,
  useDataTable,
} from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import {
  type ApiKeyListItem,
  channelsLabel,
  isRevoked,
  keyStatusColor,
  keyStatusLabel,
} from "./apiKeysForm"
import { CreateApiKey } from "./CreateApiKey"
import { RevokeApiKey } from "./RevokeApiKey"

const column = createDataTableColumnHelper<ApiKeyListItem>()

/** Machine API keys; the secret is never listed, only the prefix. */
export function ApiKeysPage() {
  const { can } = usePermissions()
  const query = useQuery(rpc.admin.apiKeys.list.queryOptions())
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })
  const columns = [
    column.accessor("name", { header: "Name" }),
    column.accessor("keyPrefix", {
      header: "Key prefix",
      cell: ({ row }) => <Code>{row.original.keyPrefix}</Code>,
    }),
    column.display({
      id: "permissions",
      header: "Permissions",
      cell: ({ row }) => row.original.permissions.length,
    }),
    column.display({
      id: "channels",
      header: "Channels",
      cell: ({ row }) => channelsLabel(row.original.channelIds, channels.data),
    }),
    column.accessor("createdAt", {
      header: "Created",
      cell: ({ row }) => formatDate(row.original.createdAt),
    }),
    column.display({
      id: "lastUsedAt",
      header: "Last used",
      cell: ({ row }) =>
        row.original.lastUsedAt === null ? (
          <Text size="small" className="text-muted-foreground">
            Never
          </Text>
        ) : (
          formatDate(row.original.lastUsedAt)
        ),
    }),
    column.display({
      id: "expiresAt",
      header: "Expires",
      cell: ({ row }) =>
        row.original.expiresAt === null ? (
          <Text size="small" className="text-muted-foreground">
            Never
          </Text>
        ) : (
          formatDate(row.original.expiresAt)
        ),
    }),
    column.display({
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <StatusBadge color={keyStatusColor(row.original)}>
          {keyStatusLabel(row.original)}
        </StatusBadge>
      ),
    }),
    column.display({
      id: "actions",
      header: "",
      cell: ({ row }) =>
        can("apiKeys:write") && !isRevoked(row.original) ? (
          <RevokeApiKey apiKey={row.original} />
        ) : null,
    }),
  ]
  const instance = useDataTable({
    data: query.data ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">API keys</Heading>
        {can("apiKeys:write") ? <CreateApiKey /> : null}
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: "No API keys",
              description: "Create a key to let a script call the store API.",
            },
          }}
        />
      )}
    </DataTable>
  )
}
