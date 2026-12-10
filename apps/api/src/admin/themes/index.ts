import { contract } from "@openmers/contract"
import { publishBuild, publishSettings, rollback, saveDraft, themeState } from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { themeActor, themeChannelId } from "./channel"

const state = fromContract(contract.admin.themes.state)
const saveDraftSettings = fromContract(contract.admin.themes.saveDraftSettings)
const publishSettingsRoute = fromContract(contract.admin.themes.publishSettings)
const publishBuildRoute = fromContract(contract.admin.themes.publishBuild)
const rollbackRoute = fromContract(contract.admin.themes.rollback)

/** Admin themes (`/rpc/admin/themes/*`): state, draft settings, publish and one-step rollback. */
export const themesRoutes = new Hono<RpcEnv>()
  .post("/state", state.guard, state.input, async (c) => {
    const channelId = await themeChannelId(
      c.var.rpc,
      contract.admin.themes.state,
      c.req.valid("json").channelId,
    )
    return c.json(await themeState(c.var.rpc.ctx.platform, channelId), 200)
  })
  .post("/saveDraftSettings", saveDraftSettings.guard, saveDraftSettings.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await saveDraft(
        c.var.rpc.ctx.platform,
        {
          channelId: await themeChannelId(
            c.var.rpc,
            contract.admin.themes.saveDraftSettings,
            input.channelId,
          ),
          themePublicId: input.themeId,
          settings: input.settings,
          expectedVersion: input.expectedVersion,
          actor: themeActor(c.var.rpc),
          requestId: c.var.rpc.ctx.requestId,
        },
        c.var.rpc.ctx.now,
      ),
      200,
    )
  })
  .post("/publishSettings", publishSettingsRoute.guard, publishSettingsRoute.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await publishSettings(
        c.var.rpc.ctx.platform,
        {
          channelId: await themeChannelId(
            c.var.rpc,
            contract.admin.themes.publishSettings,
            input.channelId,
          ),
          themePublicId: input.themeId,
          expectedVersion: input.expectedVersion,
          actor: themeActor(c.var.rpc),
          requestId: c.var.rpc.ctx.requestId,
        },
        c.var.rpc.ctx.now,
      ),
      200,
    )
  })
  .post("/publishBuild", publishBuildRoute.guard, publishBuildRoute.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await publishBuild(
        c.var.rpc.ctx.platform,
        {
          channelId: await themeChannelId(
            c.var.rpc,
            contract.admin.themes.publishBuild,
            input.channelId,
          ),
          buildPublicId: input.buildId,
          expectedVersion: input.expectedVersion,
          actor: themeActor(c.var.rpc),
          requestId: c.var.rpc.ctx.requestId,
        },
        c.var.rpc.ctx.now,
      ),
      200,
    )
  })
  .post("/rollback", rollbackRoute.guard, rollbackRoute.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await rollback(
        c.var.rpc.ctx.platform,
        {
          channelId: await themeChannelId(
            c.var.rpc,
            contract.admin.themes.rollback,
            input.channelId,
          ),
          actor: themeActor(c.var.rpc),
          requestId: c.var.rpc.ctx.requestId,
        },
        c.var.rpc.ctx.now,
      ),
      200,
    )
  })
