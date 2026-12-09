import { systemStatusRoute } from "./status"

/** Admin system router: same shape as `contract.admin.system`. */
export const systemRouter = { status: systemStatusRoute }
