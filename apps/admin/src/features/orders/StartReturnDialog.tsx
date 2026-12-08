import {
  Button,
  Checkbox,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { api } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

type Line = { id: string; name: string; quantity: number }
type Kind = "withdrawal" | "other"

/** Admin-initiated return: pick lines and quantities, choose the kind, then create it. */
export function StartReturnDialog({
  open,
  onOpenChange,
  orderId,
  lines,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  orderId: string
  lines: Line[]
  onCreated: () => void
}) {
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [qty, setQty] = useState<Record<string, number>>({})
  const [restock, setRestock] = useState<Record<string, boolean>>({})
  const [kind, setKind] = useState<Kind>("withdrawal")
  const [reason, setReason] = useState("")
  const [autoApprove, setAutoApprove] = useState(false)

  useEffect(() => {
    if (!open) return
    setPicked({})
    setQty(Object.fromEntries(lines.map((line) => [line.id, 1])))
    setRestock({})
    setKind("withdrawal")
    setReason("")
    setAutoApprove(false)
  }, [open, lines])

  const create = useMutation({
    mutationFn: () => {
      const selected = lines
        .filter((line) => picked[line.id])
        .map((line) => ({
          orderLineId: line.id,
          quantity: Math.min(Math.max(1, qty[line.id] ?? 1), line.quantity),
          // Left untouched, the server decides (custom or digital goods never restock).
          restockable: restock[line.id],
        }))
      return api.admin.returns.create({
        orderId,
        lines: selected,
        kind,
        reason: reason.trim() || undefined,
        autoApprove: autoApprove || undefined,
      })
    },
    onSuccess: () => {
      toast.success("Return started")
      onOpenChange(false)
      onCreated()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const selectedCount = lines.filter((line) => picked[line.id]).length

  return (
    <FocusModal open={open} onOpenChange={onOpenChange}>
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>Start return</FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <div className="flex flex-col gap-3">
            <Text size="small" className="text-muted-foreground">
              Pick the order lines the customer sends back.
            </Text>
            {lines.map((line) => (
              <div key={line.id} className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      aria-label={`Return ${line.name}`}
                      checked={picked[line.id] ?? false}
                      onCheckedChange={(checked) =>
                        setPicked((current) => ({ ...current, [line.id]: checked }))
                      }
                    />
                    <Text size="small">{line.name}</Text>
                  </div>
                  <Text size="small" className="text-muted-foreground">
                    Ordered {line.quantity}
                  </Text>
                </div>
                {picked[line.id] ? (
                  <div className="flex items-end gap-3">
                    <div className="flex w-24 flex-col gap-1">
                      <Label htmlFor={`return-qty-${line.id}`}>Quantity</Label>
                      <Input
                        id={`return-qty-${line.id}`}
                        aria-label={`Quantity for ${line.name}`}
                        type="number"
                        min={1}
                        max={line.quantity}
                        value={qty[line.id] ?? 1}
                        onChange={(event) =>
                          setQty((current) => ({
                            ...current,
                            [line.id]: Number(event.target.value),
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 pb-2">
                      <Switch
                        aria-label={`Restock ${line.name}`}
                        checked={restock[line.id] ?? true}
                        onCheckedChange={(checked) =>
                          setRestock((current) => ({ ...current, [line.id]: checked }))
                        }
                      />
                      <Text size="small">Restock</Text>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label id="return-kind-label">Kind</Label>
              <Select value={kind} onValueChange={(value) => setKind(value as Kind)}>
                <SelectTrigger aria-labelledby="return-kind-label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="withdrawal">Withdrawal</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="return-reason">Reason</Label>
              <Textarea
                id="return-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                aria-label="Approve immediately"
                checked={autoApprove}
                onCheckedChange={setAutoApprove}
              />
              <Text size="small">Approve immediately</Text>
            </div>
            {selectedCount === 0 ? <Hint variant="error">Select at least one line.</Hint> : null}
          </div>
        </FocusModalBody>
        <FocusModalFooter>
          <FocusModalClose asChild>
            <Button type="button" variant="secondary" disabled={create.isPending}>
              Cancel
            </Button>
          </FocusModalClose>
          <Button
            type="button"
            isLoading={create.isPending}
            disabled={selectedCount === 0}
            onClick={() => create.mutate()}
          >
            Create return
          </Button>
        </FocusModalFooter>
      </FocusModalContent>
    </FocusModal>
  )
}
