import { createFileRoute } from "@tanstack/react-router"
import { CollectionCreate } from "../../../features/collections/CollectionCreate"

export const Route = createFileRoute("/_app/collections/new")({
  component: CollectionCreate,
})
