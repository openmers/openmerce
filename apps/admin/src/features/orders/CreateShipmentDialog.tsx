import {
  Button,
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
  Text,
  toast,
} from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

type Line = { id: string; name: string; quantity: number }

/** Create-shipment form: pick lines and quantities, optional carrier and tracking number. */
export function CreateShipmentDialog({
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
  const [qty, setQty] = useState<Record<string, number>>({})
  const [carrier, setCarrier] = useState("")
  const [tracking, setTracking] = useState("")

  useEffect(() => {
    if (!open) return
    setQty(Object.fromEntries(lines.map((line) => [line.id, 0])))
    setCarrier("")
    setTracking("")
  }, [open, lines])

  const create = useMutation({
    mutationFn: () => {
      const selected = lines
        .filter((line) => (qty[line.id] ?? 0) > 0)
        .map((line) => ({ orderLineId: line.id, quantity: qty[line.id] ?? 0 }))
      return rpc.admin.fulfillments.create({
        orderId,
        lines: selected,
        carrier: carrier.trim() || undefined,
        trackingNumber: tracking.trim() || undefined,
      })
    },
    onSuccess: () => {
      toast.success("Shipment created")
      onOpenChange(false)
      onCreated()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const selectedUnits = Object.values(qty).reduce((sum, n) => sum + (n || 0), 0)

  return (
    <FocusModal open={open} onOpenChange={onOpenChange}>
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>Create shipment</FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <div className="flex flex-col gap-3">
            {lines.map((line) => (
              <div key={line.id} className="flex items-end gap-2">
                <div className="flex-1">
                  <Text size="small">{line.name}</Text>
                  <Text size="small" className="text-muted-foreground">
                    Ordered {line.quantity}
                  </Text>
                </div>
                <div className="flex w-24 flex-col gap-1">
                  <Label htmlFor={`qty-${line.id}`}>Qty</Label>
                  <Input
                    id={`qty-${line.id}`}
                    type="number"
                    min={0}
                    max={line.quantity}
                    value={qty[line.id] ?? 0}
                    onChange={(event) => setQty({ ...qty, [line.id]: Number(event.target.value) })}
                  />
                </div>
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label htmlFor="carrier">Carrier</Label>
              <Input id="carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="tracking">Tracking number</Label>
              <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} />
            </div>
            {selectedUnits === 0 ? <Hint variant="error">Select at least one line.</Hint> : null}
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
            disabled={selectedUnits === 0}
            onClick={() => create.mutate()}
          >
            Create
          </Button>
        </FocusModalFooter>
      </FocusModalContent>
    </FocusModal>
  )
}
