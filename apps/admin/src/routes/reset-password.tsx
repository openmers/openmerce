import { createFileRoute } from "@tanstack/react-router"
import { ResetPasswordForm } from "../features/auth/ResetPasswordForm"

export const Route = createFileRoute("/reset-password")({ component: ResetPasswordForm })
