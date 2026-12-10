import { Alert } from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { AuthCard } from "./AuthCard"

const fields = [{ name: "email", label: "Email", type: "email", autoComplete: "username" }]

/**
 * Public page that asks for a reset link. The API answers the same for every address, so the
 * confirmation never tells whether an admin account exists.
 */
export function ForgotPasswordForm() {
  const request = useMutation({
    mutationFn: (email: string) => rpc.admin.auth.requestPasswordReset({ email }),
  })

  return (
    <AuthCard
      title="Reset your password"
      fields={fields}
      submitLabel="Send reset link"
      pending={request.isPending}
      error={request.error ? toApiError(request.error).message : undefined}
      onSubmit={(values) => request.mutate(values.email ?? "")}
      footer={
        <>
          {request.isSuccess ? (
            <Alert variant="success">
              If an active admin account uses this address, a reset link is on its way. It works
              once and expires in one hour.
            </Alert>
          ) : null}
          <Link to="/login" className="txt-compact-small self-center hover:underline">
            Back to sign in
          </Link>
        </>
      }
    />
  )
}
