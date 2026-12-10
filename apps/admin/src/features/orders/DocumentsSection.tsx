import { Button, Container, Heading, toast } from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { printHtml } from "../../lib/printHtml"

const DOCUMENTS = [
  { kind: "order_summary", label: "Order summary" },
  { kind: "packing_slip", label: "Packing slip" },
  { kind: "delivery_note", label: "Delivery note" },
] as const

/** Prints the order's documents on demand; each render is versioned server-side. */
export function DocumentsSection({ orderId }: { orderId: string }) {
  const print = useMutation({
    mutationFn: (kind: (typeof DOCUMENTS)[number]["kind"]) =>
      rpc.admin.documents.get({ orderId, kind }),
    onSuccess: (document) => printHtml(document.html),
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3">Documents</Heading>
      <div className="flex flex-wrap gap-2">
        {DOCUMENTS.map((document) => (
          <Button
            key={document.kind}
            type="button"
            size="small"
            variant="secondary"
            disabled={print.isPending}
            onClick={() => print.mutate(document.kind)}
          >
            {document.label}
          </Button>
        ))}
      </div>
    </Container>
  )
}
