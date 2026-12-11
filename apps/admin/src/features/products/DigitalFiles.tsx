import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Prompt,
  PromptAction,
  PromptCancel,
  PromptContent,
  PromptDescription,
  PromptFooter,
  PromptHeader,
  PromptTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"

/** Mirrors the server's private upload policy; the server checks both again. */
const ACCEPT =
  "application/pdf,application/zip,application/epub+zip,image/png,image/jpeg,image/webp"
const MAX_BYTES = 100 * 1024 * 1024

const sizeOf = (bytes: number | null) =>
  bytes === null ? "-" : `${(bytes / (1024 * 1024)).toFixed(1)} MB`

/** Private upload (signed `PUT`, then confirm) and attach as the variant's next file version. */
async function uploadAndAttach(variantId: string, file: File, label: string) {
  const ticket = await rpc.admin.media.create({
    mime: file.type,
    bytes: file.size,
    bucket: "private",
  })
  const put = await fetch(ticket.uploadUrl, { method: "PUT", headers: ticket.headers, body: file })
  if (!put.ok) throw new Error("Upload failed")
  const confirmed = await rpc.admin.media.confirm({ id: ticket.id })
  if (confirmed.status !== "ready") throw new Error(`File rejected (${confirmed.reason ?? "type"})`)
  return rpc.admin.products.digital.attach({ variantId, mediaId: ticket.id, label })
}

/** Downloadable files of one digital variant; buyers get the newest version. */
export function DigitalFiles({ variantId, sku }: { variantId: string; sku: string }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("products:write") && can("media:write")
  const input = { variantId }
  const query = useQuery(rpc.admin.products.digital.list.queryOptions({ input }))
  const [file, setFile] = useState<File | null>(null)
  const [label, setLabel] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: rpc.admin.products.digital.list.key({ input }) })

  const upload = useMutation({
    mutationFn: (f: File) => uploadAndAttach(variantId, f, label.trim()),
    onSuccess: async () => {
      setFile(null)
      setLabel("")
      toast.success("File attached")
      await refresh()
    },
    onError: (e) => setError(toApiError(e).message),
  })
  const remove = useMutation({
    mutationFn: (mediaId: string) => rpc.admin.products.digital.remove({ variantId, mediaId }),
    onSuccess: async () => {
      setRemoveId(null)
      toast.success("File removed")
      await refresh()
    },
    onError: (e) => toast.error(toApiError(e).message),
  })

  function submit() {
    if (!file) return setError("Choose a file")
    if (file.size > MAX_BYTES) return setError("File must be 100 MB or smaller")
    if (!/^[^/\\]{1,120}$/.test(label.trim())) {
      return setError("Name must be 1-120 characters without slashes")
    }
    setError(null)
    upload.mutate(file)
  }

  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3" className="px-6">
        Downloadable files: {sku}
      </Heading>
      {query.error ? (
        <Text className="px-6 text-fg-error">{toApiError(query.error).message}</Text>
      ) : !query.data ? (
        <Skeleton className="mx-6 h-12" />
      ) : query.data.items.length === 0 ? (
        <Text className="px-6 text-fg-muted">No file yet; buyers receive nothing.</Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Name</TableHeaderCell>
              <TableHeaderCell>Version</TableHeaderCell>
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell className="text-right">Size</TableHeaderCell>
              <TableHeaderCell>Added</TableHeaderCell>
              <TableHeaderCell />
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.items.map((item) => (
              <TableRow key={`${item.mediaId}-${item.version}`}>
                <TableCell>{item.label ?? "-"}</TableCell>
                <TableCell>{item.version}</TableCell>
                <TableCell>{item.mime ?? "-"}</TableCell>
                <TableCell className="text-right">{sizeOf(item.bytes)}</TableCell>
                <TableCell>{formatDate(item.createdAt)}</TableCell>
                <TableCell className="text-right">
                  {canWrite ? (
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => setRemoveId(item.mediaId)}
                    >
                      Remove
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {canWrite ? (
        <div className="flex flex-wrap items-end gap-3 px-6">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`file-${variantId}`}>File (PDF, ZIP, EPUB or image)</Label>
            <Input
              id={`file-${variantId}`}
              type="file"
              accept={ACCEPT}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                setFile(picked)
                if (picked && !label) setLabel(picked.name.slice(0, 120))
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`label-${variantId}`}>Name shown to buyers</Label>
            <Input
              id={`label-${variantId}`}
              value={label}
              maxLength={120}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <Button isLoading={upload.isPending} onClick={submit}>
            Upload and attach
          </Button>
        </div>
      ) : null}
      {error ? <Text className="px-6 text-fg-error">{error}</Text> : null}
      <Prompt open={removeId !== null} onOpenChange={(open) => !open && setRemoveId(null)}>
        <PromptContent>
          <PromptHeader>
            <PromptTitle>Remove file?</PromptTitle>
            <PromptDescription>
              New buyers no longer receive it. Existing buyers keep their download.
            </PromptDescription>
          </PromptHeader>
          <PromptFooter>
            <PromptCancel disabled={remove.isPending}>Keep</PromptCancel>
            <PromptAction
              isLoading={remove.isPending}
              onClick={() => removeId && remove.mutate(removeId)}
            >
              Remove
            </PromptAction>
          </PromptFooter>
        </PromptContent>
      </Prompt>
    </Container>
  )
}
