import {
  Alert,
  Badge,
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

type ImportResult = Awaited<ReturnType<typeof rpc.admin.products.importCsv>>

const EXAMPLE = "sku,name,taxCategoryCode,slug,lang\nMUG-1,Blue mug,standard,blue-mug,en"

function Counts({ result }: { result: ImportResult }) {
  const { created, updated, unchanged, failed } = result.counts
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge color="green">Created {created}</Badge>
      <Badge color="blue">Updated {updated}</Badge>
      <Badge color="grey">Unchanged {unchanged}</Badge>
      <Badge color={failed > 0 ? "red" : "grey"}>Errors {failed}</Badge>
    </div>
  )
}

function RowErrors({ result }: { result: ImportResult }) {
  const failed = result.rows.filter((row) => !row.ok)
  if (failed.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <Text size="small" weight="plus">
        Row errors
      </Text>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Line</TableHeaderCell>
              <TableHeaderCell>Error</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {failed.map((row) => (
              <TableRow key={row.line}>
                <TableCell>{row.line}</TableCell>
                <TableCell>
                  {row.ok ? null : `${row.code}${row.message ? `: ${row.message}` : ""}`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

/** Product list CSV import: read or paste, preview counts and row errors, then confirm. */
export function ProductImportButton() {
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [fileName, setFileName] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [imported, setImported] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useMutation({
    mutationFn: (dryRun: boolean) => rpc.admin.products.importCsv({ csv: text, dryRun }),
    onSuccess: (result) => {
      setError(null)
      if (result.dryRun) {
        setPreview(result)
        setImported(null)
        return
      }
      setPreview(null)
      setImported(result)
      const written = result.counts.created + result.counts.updated + result.counts.unchanged
      toast.success(`Import: ${written} rows, ${result.counts.failed} errors`)
      void queryClient.invalidateQueries({ queryKey: rpc.admin.products.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (!can("products:write")) return null

  function reset() {
    setText("")
    setFileName(null)
    setPreview(null)
    setImported(null)
    setError(null)
  }
  function changeText(value: string) {
    setText(value)
    setPreview(null)
    setImported(null)
    setError(null)
  }
  async function readFile(file: File | undefined) {
    if (!file) return
    setFileName(file.name)
    changeText(await file.text())
  }

  const shown = imported ?? preview
  const validRows = preview ? preview.total - preview.counts.failed : 0

  return (
    <>
      <Button size="small" variant="secondary" onClick={() => setOpen(true)}>
        Import CSV
      </Button>
      <FocusModal
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) reset()
        }}
      >
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Import products from CSV</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            <FocusModalDescription>
              Paste CSV text or read a file. Preview first; the import runs through the same upsert
              path as the bulk API. Empty cells leave stored values unchanged.
            </FocusModalDescription>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="product-import-file">CSV file</Label>
              <Input
                id="product-import-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
              {fileName ? <Hint>{fileName}</Hint> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="product-import-text">CSV text</Label>
              <Textarea
                id="product-import-text"
                rows={8}
                placeholder={EXAMPLE}
                value={text}
                onChange={(event) => changeText(event.target.value)}
              />
              <Hint>
                Columns: sku, name, taxCategoryCode, slug, lang, description, seoTitle,
                seoDescription, status (draft|active|archived), facetValues (facetCode:code|...).
              </Hint>
            </div>
            {shown ? (
              <div className="flex flex-col gap-2">
                <Counts result={shown} />
                <RowErrors result={shown} />
                {preview && preview.counts.failed > 0 ? (
                  <Alert variant="warning">
                    Invalid rows are skipped; the {validRows} valid rows can still be imported.
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <Button
              type="button"
              variant="secondary"
              isLoading={run.isPending && run.variables === true}
              disabled={text.trim() === ""}
              onClick={() => run.mutate(true)}
            >
              Preview
            </Button>
            <Button
              type="button"
              isLoading={run.isPending && run.variables === false}
              disabled={!preview || validRows === 0}
              onClick={() => run.mutate(false)}
            >
              {validRows > 0 ? `Import ${validRows} rows` : "Import rows"}
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
