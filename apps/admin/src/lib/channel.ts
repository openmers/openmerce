import { atom } from "nanostores"

export const CHANNEL_STORAGE_KEY = "openmers.admin.channel"

/** Active channel code; empty means the API resolves the channel from Host. The last choice survives reloads. */
export const $channel = atom<string>(
  globalThis.localStorage?.getItem(CHANNEL_STORAGE_KEY) ??
    import.meta.env.VITE_OPENMERS_CHANNEL ??
    "",
)

$channel.listen((code) => {
  if (code) globalThis.localStorage?.setItem(CHANNEL_STORAGE_KEY, code)
  else globalThis.localStorage?.removeItem(CHANNEL_STORAGE_KEY)
})

/** Same name as the API's `CHANNEL_HEADER`; the client must not import server-side core. */
export function channelHeaders(): Record<string, string> {
  const channel = $channel.get()
  return channel ? { "x-openmers-channel": channel } : {}
}
