
import type {
  outboxCdcRecordSchema,
  outboxRowSchema,
} from '@schemas/cdc-record';

import type { z } from 'zod';

export type OutboxCdcRecord = z.infer<typeof outboxCdcRecordSchema>;

export type OutboxRow = z.infer<typeof outboxRowSchema>;
