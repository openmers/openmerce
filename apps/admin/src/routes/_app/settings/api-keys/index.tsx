import { createFileRoute } from "@tanstack/react-router"
import { ApiKeysPage } from "../../../../features/apiKeys/ApiKeysPage"

export const Route = createFileRoute("/_app/settings/api-keys/")({
  component: ApiKeysPage,
})
