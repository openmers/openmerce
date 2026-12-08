import { createPostRoute } from "./create"
import { deletePostRoute } from "./delete"
import { getPostRoute } from "./get"
import { listPostsRoute } from "./list"
import { setPostChannelsRoute } from "./setChannels"
import { setPostTagsRoute } from "./setTags"
import { updatePostRoute } from "./update"

/** Admin posts router: same shape as the contract (`contract.admin.posts`). */
export const postsRouter = {
  list: listPostsRoute,
  get: getPostRoute,
  create: createPostRoute,
  update: updatePostRoute,
  delete: deletePostRoute,
  setChannels: setPostChannelsRoute,
  setTags: setPostTagsRoute,
}
