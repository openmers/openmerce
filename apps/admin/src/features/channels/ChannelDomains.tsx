import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import type { ChannelDetail } from "./channelForm"

type Action = "add" | "remove" | "setPrimary"

/** Domains table with add, remove and make-primary; the API refuses changes that would lock the owner out. */
export function ChannelDomains({ channel }: { channel: ChannelDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("channels:write")
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<string | null>(null)

  const write = useMutation({
    mutationFn: ({ action, domain }: { action: Action; domain: string }) =>
      api.admin.channels.domains[action]({ id: channel.id, domain }),
    onSuccess: (_result, { action }) => {
      setError(null)
      if (action === "add") setDraft("")
      toast.success("Domains updated")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.channels.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.trim()) write.mutate({ action: "add", domain: draft.trim() })
  }

  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3" className="px-6">
        Domains
      </Heading>
      {error ? (
        <Alert variant="error" className="mx-6">
          {error}
        </Alert>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Domain</TableHeaderCell>
            <TableHeaderCell>Mode</TableHeaderCell>
            {canWrite ? <TableHeaderCell /> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {channel.domains.map((d) => (
            <TableRow key={d.domain}>
              <TableCell>{d.domain}</TableCell>
              <TableCell>
                {d.isPrimary ? (
                  <Badge size="2xsmall" color="green">
                    Primary
                  </Badge>
                ) : (
                  d.secondaryMode
                )}
              </TableCell>
              {canWrite ? (
                <TableCell className="flex justify-end gap-2">
                  {d.isPrimary ? null : (
                    <Button
                      size="small"
                      variant="secondary"
                      disabled={write.isPending}
                      onClick={() => write.mutate({ action: "setPrimary", domain: d.domain })}
                    >
                      Make primary
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="danger"
                    aria-label={`Remove ${d.domain}`}
                    disabled={write.isPending}
                    onClick={() => write.mutate({ action: "remove", domain: d.domain })}
                  >
                    Remove
                  </Button>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {canWrite ? (
        <form className="flex items-end gap-2 px-6" onSubmit={add} noValidate>
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="new-domain">New domain</Label>
            <Input
              id="new-domain"
              placeholder="shop.example.com"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" isLoading={write.isPending}>
            Add domain
          </Button>
        </form>
      ) : null}
    </Container>
  )
}
