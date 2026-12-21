import type { createOrderSchema, orderItemSchema } from '@schemas/create-order';
import type { z } from 'zod';

export type CreateOrder = z.infer<typeof createOrderSchema>;

export type OrderItem = z.infer<typeof orderItemSchema>;
