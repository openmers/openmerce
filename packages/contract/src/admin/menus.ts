import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin navigation menus: one named, channel-scoped menu whose ordered item tree is replaced as a
// whole. Item targets are a URL or the `public_id` of a collection/product/page/post.

const handleSchema = z.string().trim().min(1).max(40)
const targetTypeSchema = z.enum(["url", "collection", "product", "page", "post"])

export type MenuItemInput = {
  label: string
  targetType: z.infer<typeof targetTypeSchema>
  target: string
  children?: MenuItemInput[]
}

const menuItemInputSchema: z.ZodType<MenuItemInput> = z.lazy(() =>
  z.object({
    label: z.string().trim().min(1).max(120),
    targetType: targetTypeSchema,
    target: z.string().trim().min(1).max(2048),
    children: z.array(menuItemInputSchema).max(100).optional(),
  }),
)

export type MenuItemNode = {
  label: string
  targetType: z.infer<typeof targetTypeSchema>
  target: string
  position: number
  broken: boolean
  children: MenuItemNode[]
}

const menuItemNodeSchema: z.ZodType<MenuItemNode> = z.lazy(() =>
  z.object({
    label: z.string(),
    targetType: targetTypeSchema,
    target: z.string(),
    position: z.number().int(),
    broken: z.boolean(),
    children: z.array(menuItemNodeSchema),
  }),
)

export const menuSetInputSchema = z.object({
  handle: handleSchema,
  title: z.string().trim().min(1).max(200),
  /** Required to match the stored version when the menu already exists. */
  version: z.number().int().min(0).optional(),
  items: z.array(menuItemInputSchema).max(100),
})

const menuListItemSchema = z.object({
  publicId: z.string(),
  handle: z.string(),
  title: z.string(),
  version: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const menuDetailSchema = z.object({
  publicId: z.string(),
  handle: z.string(),
  title: z.string(),
  version: z.number().int(),
  items: z.array(menuItemNodeSchema),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const menuWriteResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  handle: z.string(),
  version: z.number().int(),
})

/** `admin.menus.list`: keyset page of the current channel's menus. */
export const adminMenusList = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "List navigation menus of the current channel." }))
  .input(cursorInputSchema)
  .output(pageSchema(menuListItemSchema))

/** `admin.menus.get`: one menu with its nested, ordered item tree. */
export const adminMenusGet = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "Read a navigation menu and its item tree." }))
  .input(z.object({ handle: handleSchema }))
  .output(menuDetailSchema)

/** `admin.menus.set`: creates or replaces the whole tree; versioned when it already exists. */
export const adminMenusSet = adminProcedure("pages:write")
  .meta(agentTool({ risk: "write", summary: "Create or replace a navigation menu tree." }))
  .input(menuSetInputSchema)
  .output(menuWriteResultSchema)

/** `admin.menus.duplicate`: copy of the tree in the same channel under a free `-copy` handle. */
export const adminMenusDuplicate = adminProcedure("pages:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Copy a navigation menu and its items under a new handle in the same channel.",
    }),
  )
  .input(z.object({ handle: handleSchema }))
  .output(menuWriteResultSchema)

/** `admin.menus.delete`: removes the menu and all its items. */
export const adminMenusDelete = adminProcedure("pages:write")
  .meta(agentTool({ risk: "destructive", summary: "Delete a navigation menu and its items." }))
  .input(z.object({ handle: handleSchema }))
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

export const adminMenus = {
  list: adminMenusList,
  get: adminMenusGet,
  set: adminMenusSet,
  duplicate: adminMenusDuplicate,
  delete: adminMenusDelete,
}
