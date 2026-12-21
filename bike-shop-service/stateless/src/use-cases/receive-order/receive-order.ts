import { putItemIfNotExists } from '@adapters/secondary/dynamodb-adapter';
import { config } from '@config';
import type { OrderCreatedEvent } from '@dto/order-created-event';
import { getISOString, logger } from '@shared';

const tableName = config.get('tableName');

export interface ReceiveOrderResult {
  // true when we had already received this event (so nothing was written)
  alreadyReceived: boolean;
}

/**
 * The warehouse's side of the contract: record the order for picking, once.
 *
 * Aurora DSQL cdc delivery is at least once, and so is a lambda event source mapping, so
 * the same OrderCreated event can arrive more than once. We write it conditionally on the
 * event id (the outbox row id), which never changes however many times it is delivered.
 */
export async function receiveOrderUseCase(
  eventId: string,
  event: OrderCreatedEvent,
): Promise<ReceiveOrderResult> {
  const created = await putItemIfNotExists(tableName, {
    pk: `ORDER#${event.orderId}`,
    sk: 'PICK',
    eventId,
    orderId: event.orderId,
    status: 'AWAITING_PICK',
    shippingMethod: event.shippingMethod,
    shippingCountry: event.shippingCountry,
    itemCount: event.itemCount,
    totalPence: event.totalPence,
    currency: event.currency,
    skus: event.items.map(({ sku }) => sku),
    received: getISOString(),
  });

  if (!created) {
    logger.info('order already received', { orderId: event.orderId });
    return { alreadyReceived: true };
  }

  logger.info('order received for picking', {
    orderId: event.orderId,
    shippingMethod: event.shippingMethod,
    itemCount: event.itemCount,
  });

  return { alreadyReceived: false };
}
