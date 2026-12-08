import { createPostTagRoute } from "./create"
import { deletePostTagRoute } from "./delete"
import { getPostTagRoute } from "./get"
import { listPostTagsRoute } from "./list"
import { updatePostTagRoute } from "./update"

/** Admin blog tags router: same shape as the contract (`contract.admin.postTags`). */
export const postTagsRouter = {
  list: listPostTagsRoute,
  get: getPostTagRoute,
  create: createPostTagRoute,
  update: updatePostTagRoute,
  delete: deletePostTagRoute,
}
