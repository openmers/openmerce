import { iyzicoArgs } from "./args"
import { iyzicoPaymentHandler } from "./handler"

export type { IyzicoArgs } from "./args"
export { iyzicoArgs, iyzicoArgs as args } from "./args"
export {
  createIyzicoPaymentHandler,
  iyzicoPaymentHandler,
  iyzicoPaymentHandler as handler,
} from "./handler"

/**
 * Registration shape used by the core registry (`{ handler, args }`), exported for a host that
 * spreads it into its handler map. Nothing is wired into apps here.
 */
export const iyzicoHandlerDefinition: {
  handler: typeof iyzicoPaymentHandler
  args: typeof iyzicoArgs
} = {
  handler: iyzicoPaymentHandler,
  args: iyzicoArgs,
}
