import { RpcError } from "@openmers/contract"
import { getAccountProfile } from "@openmers/core"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { addressesRoutes } from "./addresses"
import { authRoutes } from "./auth"
import { consentRoutes } from "./consent"
import { requireCustomer } from "./requireCustomer"

/** Shop account (`/rpc/shop/account/*`): auth, the session customer's profile (no internal id), addresses, consent. */
export const accountRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .route("/auth", authRoutes)
  .post("/me", async (c) => {
    const context = c.var.rpc
    const customer = requireCustomer(context)
    const profile = await getAccountProfile(context.platform, customer.id)
    if (!profile) throw new RpcError("UNAUTHENTICATED")
    return c.json(
      {
        customer: {
          id: profile.publicId,
          email: profile.email,
          firstName: profile.firstName,
          lastName: profile.lastName,
          version: profile.version,
        },
      },
      200,
    )
  })
  .route("/addresses", addressesRoutes)
  .route("/consent", consentRoutes)
