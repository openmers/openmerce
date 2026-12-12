import type { CtxActor } from "@openmers/core"

/** Audit actor of a request: admins, apps and API keys by id, anything else as `system`. */
export function auditActorOf(actor: CtxActor) {
  return actor.type === "admin" || actor.type === "app" || actor.type === "apiKey"
    ? { type: actor.type, id: actor.id }
    : { type: "system" as const }
}
