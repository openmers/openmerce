/**
 * Admin procedures that stay closed to the chat agent on purpose (07-istemciler/05-agentic-builder §4,
 * parity rule). Every other Admin procedure must carry `agentTool` meta; a contract test enforces both
 * directions and requires a non-empty reason here.
 */
export const AGENT_EXEMPT: Record<string, string> = {
  // Setup runs before any session exists and creates the first admin.
  "setup.create": "Runs before login and creates the first admin account.",
  "setup.taxCountries": "Setup form data served before login.",
  // Credentials and sessions are a human boundary; the agent cannot sign itself in or out.
  "auth.login": "Establishes the admin session; only a human may sign in.",
  "auth.logout": "Ends the admin session that carries the agent's own context.",
  "auth.acceptInvite": "Sets a first password from an invite token; human-only.",
  me: "Describes the caller's own session and permissions.",
  // The chat surface itself (sessions, streaming, approval, undo) is not a tool for the model.
  "agent.status": "Chat runtime status for the UI, not an admin action.",
  "agent.sessions.list": "Chat session list managed by the UI.",
  "agent.sessions.create": "Chat session creation managed by the UI.",
  "agent.sessions.get": "Chat transcript read used by the UI on reconnect.",
  "agent.send": "Starts the agent loop; calling it from a tool would recurse.",
  "agent.events": "Live loop event stream consumed by the UI.",
  "agent.undo": "Reverses the agent's own checkpoint; the human presses it.",
  "agent.approve": "The human approval decision itself; a tool cannot approve tools.",
  // Granting admin access is deliberate privilege escalation, kept human-only.
  "invites.create": "Grants admin access and sends an invite mail; kept human-only.",
}
