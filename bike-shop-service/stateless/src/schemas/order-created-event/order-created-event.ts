
import { orderStatuses, shippingMethods } from '@domain/order';
import { orderItemSchema } from '@schemas/create-order';
import { z } from 'zod';

// the business event contract. it is written in code, committed to the outbox in the
// same transaction as the order, and published as it stands: consumers never see our
// table rows, so the columns can change without breaking them
export const orderCreatedEventName = 'OrderCreated';
export const orderCreatedEventVersion = '1.0';

export const orderCreatedEventSchema = z.strictObject({
  eventVersion: z.literal(orderCreatedEventVersion),
  orderId: z.uuid(),
  customerId: z.string().min(1).max(64),
  status: z.enum(orderStatuses),
  currency: z.literal('GBP'),
  totalPence: z.int().positive(),
  itemCount: z.int().positive(),
  shippingCountry: z.string().length(2),
  shippingMethod: z.enum(shippingMethods),
  items: z.array(orderItemSchema).min(1),
});
