import { createFileRoute } from "@tanstack/react-router"
import { ProductCreate } from "../../../features/products/ProductCreate"

export const Route = createFileRoute("/_app/products/new")({ component: ProductCreate })
