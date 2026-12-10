// Every Admin call goes through the Hono RPC client (`hc`); the session cookie (`om_a`) travels with it.
export { RpcError, rpc } from "./apiRpc"
