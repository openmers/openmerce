import { agentRpc } from "./apiRpcAgent"
import { catalogRpc } from "./apiRpcCatalog"
import { commerceRpc } from "./apiRpcCommerce"
import { newRpc } from "./apiRpcNew"
import { productsRpc } from "./apiRpcProducts"

export { RpcError } from "./apiRpcShared"

/** Hono RPC routes (migrated from oRPC one area at a time). */
export const rpc = {
  admin: { ...catalogRpc, ...newRpc, ...commerceRpc, ...productsRpc, ...agentRpc },
}
