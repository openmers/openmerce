import { contract } from "@openmers/contract"
import { readSetupChecklist } from "@openmers/core"
import { Hono } from "hono"
import { guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

/**
 * Admin onboarding (`/rpc/admin/onboarding/checklist`): first-run setup steps for the request channel.
 * The e-mail provider is injected from the app's notification config, so its presence is the signal.
 */
export const onboardingRoutes = new Hono<RpcEnv>().post(
  "/checklist",
  guardOf(contract.admin.onboarding.checklist),
  async (c) =>
    c.json(
      await readSetupChecklist(c.var.rpc.ctx.platform, {
        channelId: c.var.rpc.ctx.channel.id,
        emailConfigured: Boolean(c.var.rpc.notify?.email),
      }),
      200,
    ),
)
