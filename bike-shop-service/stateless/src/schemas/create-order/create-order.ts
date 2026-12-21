import { productCategories } from '@domain/order';
import { z } from 'zod';


export const orderItemSchema = z.strictObject({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(256),
  category: z.enum(productCategories),
  quantity: z.int().min(1).max(100),
  unitPricePence: z.int().positive().max(10_000_00),
});

// the POST /orders request body. a transaction can modify up to 3,000 rows, so the item
// limit here is about a sensible basket, not about aurora dsql
export const createOrderSchema = z.strictObject({
  customerId: z.string().trim().min(1).max(64),
  currency: z.literal('GBP'),
  shippingCountry: z.string().trim().length(2),
  items: z.array(orderItemSchema).min(1).max(50),
});
