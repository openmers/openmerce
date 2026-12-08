import { getCollection } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.collections.get`: normalized read; unknown or out-of-policy collection 404. */
export const getCollectionRoute = base.admin.collections.get.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const collection = await getCollection(context.ctx, input.publicId)
    if (!collection) throw new ORPCError("NOT_FOUND", { message: "collection not found" })
    return collection
  },
)
