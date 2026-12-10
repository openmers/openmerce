import { RpcError } from "@openmers/contract/client"
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import { type ClientResponse, hc, type InferRequestType, type InferResponseType } from "hono/client"
// Type-only: erased from the bundle, so no server code ships to the browser.
import type { RpcApp } from "../../../api/src/rpc"
import { channelHeaders } from "./channel"

const baseUrl = (import.meta.env.VITE_API_BASE ?? "/rpc") as `/${string}`
const withCookies: typeof fetch = (url, init) =>
  globalThis.fetch(url, { ...init, credentials: "include" })

export { RpcError }

export const client = hc<RpcApp>(baseUrl, { fetch: withCookies, headers: () => channelHeaders() })

type Post = { $post: (args: never) => Promise<ClientResponse<unknown>> }

export async function unwrap(res: Response): Promise<unknown> {
  const body: unknown = await res.json().catch(() => null)
  if (res.ok) return body
  // A Hono RPC route answers `{ code, message, data }`, the API shell `{ code }`.
  const failure = (body ?? {}) as { code?: unknown; message?: unknown; data?: unknown }
  throw new RpcError(String(failure.code ?? "INTERNAL"), {
    message: typeof failure.message === "string" ? failure.message : undefined,
    status: res.status,
    data: failure.data,
  })
}

/**
 * One Hono RPC route as a callable with the oRPC query helpers' shape: `rpc.admin.x.y(input)`,
 * `.queryOptions({ input })` and `.key()`. Keys match the oRPC ones, so invalidation works across both.
 */
export function procedure<E extends Post>(path: string[], endpoint: E) {
  type Input = InferRequestType<E["$post"]> extends { json: infer I } ? I : undefined
  type Output = InferResponseType<E["$post"], 200>
  const send = endpoint.$post as (args?: unknown) => Promise<ClientResponse<unknown>>
  const call = async (input?: Input): Promise<Output> =>
    (await unwrap(
      (await send(input === undefined ? undefined : { json: input })) as Response,
    )) as Output
  return Object.assign(call, {
    key: (options?: { input?: Input }) => (options ? [path, { input: options.input }] : [path]),
    queryOptions: (options: { input?: Input } = {}) =>
      queryOptions({
        queryKey: [path, { input: options.input, type: "query" }],
        queryFn: () => call(options.input),
      }),
    infiniteOptions: <TPageParam>(options: {
      input: (param: TPageParam) => Input
      initialPageParam: TPageParam
      getNextPageParam: (lastPage: Output) => unknown
    }) =>
      infiniteQueryOptions({
        queryKey: [path, { input: options.input(options.initialPageParam), type: "infinite" }],
        queryFn: ({ pageParam }) => call(options.input(pageParam as TPageParam)),
        initialPageParam: options.initialPageParam,
        getNextPageParam: options.getNextPageParam,
      }),
  })
}
