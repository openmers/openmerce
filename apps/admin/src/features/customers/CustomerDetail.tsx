import {
  Alert,
  Badge,
  Button,
  Container,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Heading,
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
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { RpcError, rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate, formatMoney } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { statusLabel } from "../../lib/statusLabel"
import { CustomerBounceAction } from "./CustomerBounceAction"
import { CustomerErasure } from "./CustomerErasure"
import { CustomerExportAction } from "./CustomerExportAction"
import { CustomerNotes } from "./CustomerNotes"
import { CustomerStateAction } from "./CustomerStateAction"
import { CustomerTags } from "./CustomerTags"
import { MergeCustomerAction } from "./MergeCustomerAction"

/** Customer profile with recent orders plus a destructive, irreversible GDPR anonymization. */
export function CustomerDetail({ id }: { id: string }) {
  const query = useQuery(rpc.admin.customers.get.queryOptions({ input: { id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />

  const { customer } = query.data
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ") || customer.email
  const money = (minor: number) => formatMoney(minor, customer.currency)
  const facts: [string, string][] = [
    ["Email", customer.email],
    ["Phone", customer.phone ?? "-"],
    ["Status", statusLabel(customer.state)],
    ["Created", formatDate(customer.createdAt)],
    ["Groups", customer.groups.length > 0 ? customer.groups.join(", ") : "-"],
    ["Addresses", String(customer.addressCount)],
    ["Default addresses", String(customer.defaultAddressCount)],
    ["Orders", String(customer.orderCount)],
    ["Lifetime paid", money(customer.paidTotal)],
  ]

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center gap-3">
        <Heading level="h1">{name}</Heading>
        <Badge size="2xsmall">{statusLabel(customer.state)}</Badge>
        {customer.state !== "anonymized" ? (
          <div className="ml-auto flex gap-2">
            <CustomerBounceAction id={customer.id} emailBouncedAt={customer.emailBouncedAt} />
            <CustomerExportAction id={customer.id} />
            {customer.state === "active" ? <MergeCustomerAction id={customer.id} /> : null}
            <CustomerStateAction id={customer.id} state={customer.state} />
            <AnonymizeAction id={customer.id} />
          </div>
        ) : null}
      </Container>
      <Container className="flex flex-col gap-1">
        <Heading level="h3">Profile</Heading>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>
                <Text size="small">{label}</Text>
              </dt>
              <dd className="text-right">
                <Text size="small">{value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </Container>
      {customer.state !== "anonymized" ? (
        <CustomerErasure
          id={customer.id}
          deletionRequestedAt={customer.deletionRequestedAt}
          legalHold={customer.legalHold}
        />
      ) : null}
      <CustomerTags id={customer.id} tags={customer.tags} />
      <Container className="px-0">
        <Heading level="h3" className="mb-2">
          Last orders
        </Heading>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Order</TableHeaderCell>
              <TableHeaderCell>Placed</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className="text-right">Total</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customer.lastOrders.map((order) => (
              <TableRow key={order.id}>
                <TableCell>
                  <Link
                    to="/orders/$orderId"
                    params={{ orderId: order.id }}
                    className="txt-compact-small-plus hover:underline"
                  >
                    {order.number}
                  </Link>
                </TableCell>
                <TableCell>{formatDate(order.placedAt)}</TableCell>
                <TableCell>{statusLabel(order.state)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(order.totalGross)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Container>
      <CustomerNotes customerId={customer.id} />
    </div>
  )
}

function anonymizeErrorMessage(error: unknown): string {
  if (error instanceof RpcError && error.code === "LEGAL_HOLD") {
    return "Customer is under legal hold"
  }
  return toApiError(error).message
}

function AnonymizeAction({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const anonymize = useMutation({
    mutationFn: () => rpc.admin.customers.anonymize({ id }),
    onSuccess: () => {
      toast.success("Customer anonymized")
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.customers.get.key({ input: { id } }),
      })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.customers.list.key() })
      setOpen(false)
    },
    onError: (failure) => setError(anonymizeErrorMessage(failure)),
  })

  if (!can("customers:write")) return null

  return (
    <>
      <Button
        type="button"
        size="small"
        variant="danger"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        Anonymize customer
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Anonymize customer</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              This permanently erases the customer's personal data and cannot be undone. Orders,
              payments and documents are kept.
            </FocusModalDescription>
            {error ? (
              <Alert variant="error" className="mt-3">
                {error}
              </Alert>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={anonymize.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button
              type="button"
              variant="danger"
              isLoading={anonymize.isPending}
              onClick={() => anonymize.mutate()}
            >
              Anonymize
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
