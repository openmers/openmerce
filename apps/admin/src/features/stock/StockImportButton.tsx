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
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

type ImportResult = Awaited<ReturnType<typeof rpc.admin.stock.levels.importCsv>>

const EXAMPLE = "sku,location,on_hand\nMUG-1,Main warehouse,12"

/** Stock CSV import (sku, location, on_hand): read or paste, then apply; row errors are listed. */
export function StockImportButton() {
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [fileName, setFileName] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useMutation({
    mutationFn: () => rpc.admin.stock.levels.importCsv({ csv: text }),
    onSuccess: (next) => {
      setError(null)
      setResult(next)
      toast.success(`Stock import: ${next.applied} rows, ${next.errors.length} errors`)
      void queryClient.invalidateQueries({ queryKey: rpc.admin.stock.levels.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (!can("stock:write")) return null

  function changeText(value: string) {
    setText(value)
    setResult(null)
    setError(null)
  }
  async function readFile(file: File | undefined) {
    if (!file) return
    setFileName(file.name)
    changeText(await file.text())
  }

  return (
    <>
      <Button type="button" size="small" variant="secondary" onClick={() => setOpen(true)}>
        Import stock CSV
      </Button>
      <FocusModal
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            changeText("")
            setFileName(null)
          }
        }}
      >
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Import stock from CSV</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            <FocusModalDescription>
              Each row sets the absolute on-hand quantity of a SKU at a location (name or ID).
              Invalid rows are skipped and listed; valid rows are still applied.
            </FocusModalDescription>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="stock-import-file">CSV file</Label>
              <Input
                id="stock-import-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
              {fileName ? <Hint>{fileName}</Hint> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="stock-import-text">CSV text</Label>
              <Textarea
                id="stock-import-text"
                rows={8}
                placeholder={EXAMPLE}
                value={text}
                onChange={(event) => changeText(event.target.value)}
              />
              <Hint>Columns: sku, location, on_hand. At most 5000 rows.</Hint>
            </div>
            {result ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge color="green">Applied {result.applied}</Badge>
                  <Badge color={result.errors.length > 0 ? "red" : "grey"}>
                    Errors {result.errors.length}
                  </Badge>
                </div>
                {result.errors.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHeaderCell>Line</TableHeaderCell>
                          <TableHeaderCell>Error</TableHeaderCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {result.errors.map((row) => (
                          <TableRow key={row.line}>
                            <TableCell>{row.line}</TableCell>
                            <TableCell>{row.message}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </div>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <Button
              type="button"
              isLoading={run.isPending}
              disabled={text.trim() === "" || result !== null}
              onClick={() => run.mutate()}
            >
              Import
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
