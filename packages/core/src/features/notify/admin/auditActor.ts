// A notification handler runs in the admin request context; the audit actor follows the same rule as
// other settings writes without importing another feature (notify depends only on `audit`).
import type { CtxActor } from "../../../ctx"
import type { AuditActor } from "../../audit"

export function auditActorOf(actor: CtxActor): AuditActor {
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
