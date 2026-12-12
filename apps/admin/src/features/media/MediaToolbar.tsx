import {
  Button,
  DataTableToolbar,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRef } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { uploadMedia } from "../../lib/uploadMedia"

const ALL = "all"
/** Values are list `mime` filters: a trailing "/" matches the whole type. */
const KINDS = [
  { value: "image/", label: "Images" },
  { value: "application/pdf", label: "PDF" },
]
/** Mirrors the server's admin upload policies; images go public, other files private. */
const ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,application/pdf,application/zip,application/epub+zip"

/** Media title row: type filter and, with media:write, an upload button. */
export function MediaToolbar({
  mime,
  onMimeChange,
}: {
  mime: string | undefined
  onMimeChange: (mime: string | undefined) => void
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const input = useRef<HTMLInputElement>(null)
  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadMedia(file, file.type.startsWith("image/") ? "public" : "private"),
    onSuccess: () => {
      toast.success("File uploaded")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.media.key() })
    },
    onError: (failure) => toast.error(toApiError(failure).message),
  })

  return (
    <DataTableToolbar className="flex-wrap gap-2">
      <Heading level="h2" className="mr-auto">
        Media
      </Heading>
      <Select
        size="small"
        value={mime ?? ALL}
        onValueChange={(value) => onMimeChange(value === ALL ? undefined : value)}
      >
        <SelectTrigger aria-label="Type filter" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All types</SelectItem>
          {KINDS.map((kind) => (
            <SelectItem key={kind.value} value={kind.value}>
              {kind.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {can("media:write") ? (
        <>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            aria-label="Upload file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) upload.mutate(file)
            }}
          />
          <Button
            size="small"
            variant="secondary"
            isLoading={upload.isPending}
            onClick={() => input.current?.click()}
          >
            Upload
          </Button>
        </>
      ) : null}
    </DataTableToolbar>
  )
}
