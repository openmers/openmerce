import { listRoute } from "./list"
import { listDeadRoute } from "./listDead"
import { requeueRoute } from "./requeue"

/** Admin outbox router: same shape as `contract.admin.outbox`. */
export const outboxRouter = {
  list: listRoute,
  listDead: listDeadRoute,
  requeue: requeueRoute,
}
