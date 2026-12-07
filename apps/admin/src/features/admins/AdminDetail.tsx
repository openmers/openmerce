import { Alert, Container, Heading, Hint, Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { meQuery } from "../../lib/session"
import { AdminAssignments } from "./AdminAssignments"
import { AdminStatus } from "./AdminStatus"
import type { AdminDetail as Detail } from "./adminsForm"

export function AdminDetail({ adminId }: { adminId: string }) {
  const query = useQuery(orpc.admin.admins.get.queryOptions({ input: { publicId: adminId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <DetailView key={query.data.publicId} admin={query.data} />
}

function DetailView({ admin }: { admin: Detail }) {
  const { can } = usePermissions()
  const me = useQuery(meQuery())
  const self = me.data?.admin.id === admin.publicId
  const canWrite = can("admins:write")
  const roles = useQuery({
    ...orpc.admin.roles.list.queryOptions(),
    enabled: can("roles:read"),
  })
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Heading level="h1">{admin.name}</Heading>
          <Text size="small" className="text-muted-foreground">
            {admin.email}
          </Text>
        </div>
        <AdminStatus admin={admin} canWrite={canWrite} self={self} />
      </Container>

      {self && canWrite ? (
        <Container>
          <Hint>You cannot change your own roles or status.</Hint>
        </Container>
      ) : null}

      <Container className="flex flex-col gap-3">
        <Heading level="h3">Assignments</Heading>
        <AdminAssignments
          admin={admin}
          roles={roles.data}
          channels={channels.data}
          canWrite={canWrite}
          self={self}
        />
      </Container>
    </div>
  )
}
