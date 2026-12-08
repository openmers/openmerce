import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

type Status = "awaiting" | "shipped" | "delivered"

type Shipment = {
  id: string
  returnCode: string | null
  shipmentStatus: Status | null
  shipmentCarrier: string | null
  trackingNumber: string | null
}

/** Seller-paid return shipment, recorded by hand: code, carrier, tracking number and status. */
export function ReturnShipmentForm({ data, onSaved }: { data: Shipment; onSaved: () => void }) {
  const [returnCode, setReturnCode] = useState(data.returnCode ?? "")
  const [carrier, setCarrier] = useState(data.shipmentCarrier ?? "")
  const [tracking, setTracking] = useState(data.trackingNumber ?? "")
  const [status, setStatus] = useState<Status>(data.shipmentStatus ?? "awaiting")
  const field = (name: string) => `return-${name}-${data.id}`

  const save = useMutation({
    mutationFn: () =>
      api.admin.returns.setShipment({
        id: data.id,
        returnCode: returnCode.trim() || undefined,
        carrier: carrier.trim() || undefined,
        trackingNumber: tracking.trim() || undefined,
        status,
      }),
    onSuccess: () => {
      toast.success("Return shipment saved")
      onSaved()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={field("code")}>Return code</Label>
          <Input
            id={field("code")}
            value={returnCode}
            onChange={(event) => setReturnCode(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={field("status-label")}>Status</Label>
          <Select value={status} onValueChange={(value) => setStatus(value as Status)}>
            <SelectTrigger aria-labelledby={field("status-label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="awaiting">Awaiting</SelectItem>
              <SelectItem value="shipped">Shipped</SelectItem>
              <SelectItem value="delivered">Delivered</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={field("carrier")}>Carrier</Label>
          <Input
            id={field("carrier")}
            value={carrier}
            onChange={(event) => setCarrier(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={field("tracking")}>Tracking number</Label>
          <Input
            id={field("tracking")}
            value={tracking}
            onChange={(event) => setTracking(event.target.value)}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="small" isLoading={save.isPending}>
          Save shipment
        </Button>
      </div>
    </form>
  )
}
