import type { CtxActor } from "../../../ctx"
import type { AuditActor } from "../../audit"

/** Audit actor for a report write; mirrors the notification admin rule without importing notify. */
export function reportAuditActor(actor: CtxActor): AuditActor {
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
