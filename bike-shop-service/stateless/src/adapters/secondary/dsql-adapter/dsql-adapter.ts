import { createDsqlDb, orderItems, orders, outbox } from '@db';
import type { CreateOrder } from '@dto/order';
import type { OrderCreatedEvent } from '@dto/order-created-event';
import {
  orderCreatedEventName,
  orderCreatedEventVersion,
} from '@schemas/order-created-event';
import { logger } from '@shared/logger';

// the database (and its connection pool) is created once per execution environment and
// reused across invocations, so a warm function doesn't sign a new token or reconnect
const db = createDsqlDb();

interface NewOrder {
  order: Omit<CreateOrder, 'items'> & { totalPence: number; status: string };
  items: CreateOrder['items'];
  // built from the committed order id, so it is created inside the transaction
  toEvent: (orderId: string) => OrderCreatedEvent;
}

/**
 * Writes the order, its items and its business event in one transaction, and returns the
 * ids aurora dsql generated.
 *
 * This is the whole point of the outbox: either the order and the event are both
 * committed, or neither is. There is no window in which we have saved the order but
 * failed to publish the event (or the other way round).
 *
 * Aurora dsql uses optimistic concurrency control, so nothing blocks and conflicts come
 * back as SQLSTATE 40001: OC000 at commit when two transactions wrote the same row, or
 * OC001 part way through when a migration has moved the schema under a cached catalog.
 * This function only ever inserts new rows with generated ids, so OC000 is close to
 * unreachable here; OC001 during a deploy is the case that actually happens.
 *
 * Either way `transactionWithRetry` re-runs the whole callback, which is safe because the
 * callback has no side effects: it only writes rows, which are rolled back with
 * everything else. The event is a row, not a PutEvents call, which is exactly why this
 * can be retried at all.
 */
export async function insertOrderWithEvent({
  order,
  items,
  toEvent,
}: NewOrder): Promise<{ orderId: string; eventId: string }> {
  return db.transactionWithRetry(
    async (tx) => {
      const [inserted] = await tx
        .insert(orders)
        .values({
          customerId: order.customerId,
          currency: order.currency,
          totalPence: order.totalPence,
          shippingCountry: order.shippingCountry,
          status: order.status,
        })
        // gen_random_uuid() runs in the database, so we read the id back
        .returning({ id: orders.id });

      const orderId = inserted.id;

      await tx.insert(orderItems).values(
        items.map((item) => ({
          orderId,
          sku: item.sku,
          name: item.name,
          category: item.category,
          quantity: item.quantity,
          unitPricePence: item.unitPricePence,
        })),
      );

      const [event] = await tx
        .insert(outbox)
        .values({
          eventType: orderCreatedEventName,
          eventVersion: orderCreatedEventVersion,
          aggregateId: orderId,
          payload: toEvent(orderId),
        })
        .returning({ id: outbox.id });

      return { orderId, eventId: event.id };
    },
    // repeatable read is the only isolation level aurora dsql documents for BEGIN and
    // START TRANSACTION, so this is explicit rather than a choice. it also isn't quite
    // postgres's repeatable read: dsql takes the snapshot at BEGIN, where postgres waits
    // for the first statement that needs one
    { isolationLevel: 'repeatable read' },
    {
      onRetry: (_error, attempt, maxAttempts) =>
        logger.warn('transaction conflicted, retrying', {
          attempt,
          maxAttempts,
        }),
    },
  );
}
