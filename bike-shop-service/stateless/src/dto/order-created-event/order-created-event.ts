import type { orderCreatedEventSchema } from '@schemas/order-created-event';
import type { z } from 'zod';

export type OrderCreatedEvent = z.infer<typeof orderCreatedEventSchema>;
