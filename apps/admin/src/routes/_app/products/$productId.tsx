import { createFileRoute } from "@tanstack/react-router"
import { ProductEdit } from "../../../features/products/ProductEdit"

export const Route = createFileRoute("/_app/products/$productId")({
  component: function ProductRoute() {
    const { productId } = Route.useParams()
    return <ProductEdit id={productId} />
  },
})
