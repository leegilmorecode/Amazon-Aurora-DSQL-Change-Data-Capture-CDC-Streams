import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * The Gilmore Bikes order schema.
 *
 * Every table has a primary key, as cdc consumers can't reliably correlate deletes or
 * out of order changes without one. The keys are uuids defaulted with gen_random_uuid(),
 * which spreads writes across aurora dsql's distributed storage rather than contending
 * on one end of a sequence (as the aws veterinary-app example does).
 */

export const orders = pgTable('orders', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  customerId: varchar('customer_id', { length: 64 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  totalPence: integer('total_pence').notNull(),
  shippingCountry: varchar('shipping_country', { length: 2 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`),
});

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    orderId: uuid('order_id').notNull(),
    sku: varchar('sku', { length: 64 }).notNull(),
    name: varchar('name', { length: 256 }).notNull(),
    category: varchar('category', { length: 32 }).notNull(),
    quantity: integer('quantity').notNull(),
    unitPricePence: integer('unit_price_pence').notNull(),
  },
  (table) => [index('order_items_order_id_idx').on(table.orderId)],
);

/**
 * The transactional outbox: one row per business event, written in the same transaction
 * as the data it describes. The cdc stream carries each new row to kinesis, and the
 * publisher turns it into an eventbridge event.
 *
 * It is insert only. Don't insert and delete a row in the same transaction: cdc publishes
 * only each row's net effect per transaction, so that event would never be streamed.
 */
export const outbox = pgTable(
  'outbox',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    // the eventbridge detail-type (i.e. OrderCreated)
    eventType: varchar('event_type', { length: 64 }).notNull(),
    // the version of the event contract, so consumers can tell shapes apart
    eventVersion: varchar('event_version', { length: 8 }).notNull(),
    // what the event is about (the order id), for consumers which group by aggregate
    aggregateId: uuid('aggregate_id').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    // the business event itself. cdc serialises json columns as a string of raw json,
    // so the publisher parses it (see the dsql-cdc-record schema)
    payload: jsonb('payload').notNull(),
  },
  (table) => [index('outbox_aggregate_id_idx').on(table.aggregateId)],
);

export const schemaTables = { orders, orderItems, outbox } as const;

// the names as aurora dsql reports them in a cdc record's source.table
export const outboxTableName = 'outbox';
