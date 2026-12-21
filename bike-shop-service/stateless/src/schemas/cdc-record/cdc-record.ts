import { orderCreatedEventSchema } from '@schemas/order-created-event';
import { z } from 'zod';

/**
 * The aurora dsql cdc record, as far as the publisher cares about it.
 *
 * We only ever see `op: 'c'` records for the outbox table, because the event source
 * mapping filters on the record's own json. The schemas are loose (z.object, not
 * z.strictObject) on purpose: from the october 2026 envelope onwards aurora dsql can add
 * fields in a minor version bump, and consumers are told to ignore the ones they don't
 * know and to tolerate unknown enum values.
 */

// timestamptz columns arrive as microseconds since the epoch, and jsonb columns as a
// string of raw json. we accept the object form too, in case a future envelope inlines it
const parseJsonColumn = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value; // leave it for the schema to reject
  }
};

export const outboxRowSchema = z.object({
  id: z.uuid(),
  event_type: z.string().min(1).max(64),
  event_version: z.string().min(1).max(8),
  aggregate_id: z.uuid(),
  // microseconds since the epoch (how aurora dsql serialises timestamptz)
  occurred_at: z.int(),
  payload: z.preprocess(parseJsonColumn, orderCreatedEventSchema),
});

export const cdcSourceSchema = z.object({
  version: z.string(),
  ts_ms: z.number(),
  ts_ns: z.number(),
  txId: z.string(),
  schema: z.string(),
  table: z.string(),
  db: z.string(),
  cluster: z.string(),
});

export const outboxCdcRecordSchema = z.object({
  // 'full' is the only type we can see: a record is only chunked above 9 MiB, and
  // fragments carry no source, so the event filter would drop them anyway
  type: z.literal('full'),
  op: z.literal('c'),
  after: outboxRowSchema,
  source: cdcSourceSchema,
  ts_ms: z.number(),
  transaction: z
    .object({
      total_records: z.number(),
      record_id: z.string(),
    })
    .optional(),
});
