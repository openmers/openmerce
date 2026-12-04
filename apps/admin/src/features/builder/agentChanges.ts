import { atom } from "nanostores"

/** Bumped whenever an agent step, approval or undo was persisted; the embedded admin refetches on change. */
export const $agentChanges = atom(0)

export function noteAgentChange() {
  $agentChanges.set($agentChanges.get() + 1)
}
