import { rpc } from "./api"

/** Signed `PUT` then confirm; resolves to the ready media id or throws with the rejection reason. */
export async function uploadMedia(file: File, bucket: "public" | "private"): Promise<string> {
  const ticket = await rpc.admin.media.create({ mime: file.type, bytes: file.size, bucket })
  const put = await fetch(ticket.uploadUrl, { method: "PUT", headers: ticket.headers, body: file })
  if (!put.ok) throw new Error("Upload failed")
  const confirmed = await rpc.admin.media.confirm({ id: ticket.id })
  if (confirmed.status !== "ready") throw new Error(`File rejected (${confirmed.reason ?? "type"})`)
  return ticket.id
}
