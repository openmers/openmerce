import { useMutation } from "@tanstack/react-query"
import { useLocation, useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { AuthCard } from "./AuthCard"

const fields = [
  { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
]

const MISSING_TOKEN = "This reset link is incomplete. Open the link from the e-mail again."
const INVALID_LINK = "This reset link is invalid, expired or already used. Ask for a new one."
const PASSWORD_LENGTH = "Use 8 to 128 characters for the password."
const LOCAL_MESSAGES = new Set([MISSING_TOKEN, INVALID_LINK, PASSWORD_LENGTH])

/**
 * Public reset page: the token arrives in the URL fragment (never sent to a server, so no access
 * log holds it) and is posted once with the new password; every session ends, then sign in again.
 */
export function ResetPasswordForm() {
  const navigate = useNavigate()
  const token = useLocation({ select: (l) => new URLSearchParams(l.hash).get("token") ?? "" })
  const reset = useMutation({
    mutationFn: async (password: string) => {
      if (!token) throw new Error(MISSING_TOKEN)
      // Same limits as the API's `adminPasswordSchema`; checked here so the message is specific.
      if (password.length < 8 || password.length > 128) throw new Error(PASSWORD_LENGTH)
      try {
        await rpc.admin.auth.resetPassword({ token, password })
      } catch (error) {
        throw toApiError(error).code === "INVALID_INPUT" ? new Error(INVALID_LINK) : error
      }
    },
    onSuccess: () => navigate({ to: "/login" }),
  })
  const error = reset.error
    ? LOCAL_MESSAGES.has(reset.error.message)
      ? reset.error.message
      : toApiError(reset.error).message
    : token
      ? undefined
      : MISSING_TOKEN

  return (
    <AuthCard
      title="Choose a new password"
      fields={fields}
      submitLabel="Set password"
      pending={reset.isPending}
      error={error}
      onSubmit={(values) => reset.mutate(values.password ?? "")}
    />
  )
}
