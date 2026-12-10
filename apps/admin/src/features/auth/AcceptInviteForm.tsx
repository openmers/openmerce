import { useMutation } from "@tanstack/react-query"
import { useLocation, useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { AuthCard } from "./AuthCard"

const fields = [
  { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
]

const MISSING_TOKEN = "This invite link is incomplete. Open the link from the invite e-mail again."
const INVALID_INVITE = "This invite link is invalid, expired or already used. Ask for a new invite."
const PASSWORD_LENGTH = "Use 8 to 128 characters for the password."
const LOCAL_MESSAGES = new Set([MISSING_TOKEN, INVALID_INVITE, PASSWORD_LENGTH])

/**
 * Public invite page: the token arrives in the URL fragment (never sent to a server, so no access
 * log holds it) and is posted once with the first password; then the admin signs in as usual.
 */
export function AcceptInviteForm() {
  const navigate = useNavigate()
  const token = useLocation({ select: (l) => new URLSearchParams(l.hash).get("token") ?? "" })
  const accept = useMutation({
    mutationFn: async (password: string) => {
      if (!token) throw new Error(MISSING_TOKEN)
      // Same limits as the API's `adminPasswordSchema`; checked here so the message is specific.
      if (password.length < 8 || password.length > 128) throw new Error(PASSWORD_LENGTH)
      try {
        await rpc.admin.auth.acceptInvite({ token, password })
      } catch (error) {
        throw toApiError(error).code === "INVALID_INPUT" ? new Error(INVALID_INVITE) : error
      }
    },
    onSuccess: () => navigate({ to: "/login" }),
  })
  const error = accept.error
    ? LOCAL_MESSAGES.has(accept.error.message)
      ? accept.error.message
      : toApiError(accept.error).message
    : token
      ? undefined
      : MISSING_TOKEN

  return (
    <AuthCard
      title="Accept your invite"
      fields={fields}
      submitLabel="Set password"
      pending={accept.isPending}
      error={error}
      onSubmit={(values) => accept.mutate(values.password ?? "")}
    />
  )
}
