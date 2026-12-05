import { listDeadRoute } from "./listDead"
import { requeueRoute } from "./requeue"

/** Admin dead-letter router: same shape as `contract.admin.outbox`. */
export const outboxRouter = {
  listDead: listDeadRoute,
  requeue: requeueRoute,
}
