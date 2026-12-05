import { defineEvent } from "../../events"

/** `checkout` emits this name when a reservation settles (`settle.ts`). */
export const ORDER_PLACED = defineEvent<
  "order.placed",
  { order: string; reservation: string; late: boolean }
>("order.placed")

export const checkoutEvents = [ORDER_PLACED] as const
