import {
  type PublishableEvent,
  putEvents,
} from '@adapters/secondary/eventbridge-adapter';
import { config } from '@config';
import type { OutboxCdcRecord } from '@dto/cdc-record';
import { logger } from '@shared';

const eventSource = config.get('eventSource');
const eventBusName = config.get('eventBusName');

export interface OutboxCdcChange {
  // the kinesis sequence number, which is how we report a failure back to lambda
  sequenceNumber: string;
  record: OutboxCdcRecord;
}

/**
 * Turns each new outbox row into an eventbridge event, and returns the sequence numbers
 * of the ones which couldn't be published.
 *
 * Nothing is derived from the row apart from the envelope: the payload is the business
 * event our own code wrote, so this function is a pipe rather than a translator.
 */
export async function publishEventsUseCase(
  changes: OutboxCdcChange[],
): Promise<{ failedSequenceNumbers: string[] }> {
  const publishable: PublishableEvent<string>[] = changes.map(
    ({ sequenceNumber, record }) => {
      const { after, source } = record;

      return {
        reference: sequenceNumber,
        entry: {
          EventBusName: eventBusName,
          Source: eventSource,
          DetailType: after.event_type,
          // aurora dsql serialises timestamptz as microseconds since the epoch
          Time: new Date(Math.floor(after.occurred_at / 1000)),
          Detail: JSON.stringify({
            // delivery is at least once, so every consumer dedupes on this
            eventId: after.id,
            eventVersion: after.event_version,
            aggregateId: after.aggregate_id,
            occurredAt: new Date(
              Math.floor(after.occurred_at / 1000),
            ).toISOString(),
            // the commit timestamp, which is the total order of transactions if a
            // consumer needs to tell two events about the same order apart
            commitTimestampNs: String(source.ts_ns),
            data: after.payload,
          }),
        },
      };
    },
  );

  const { failed } = await putEvents(publishable);

  logger.info('outbox events published', {
    received: changes.length,
    published: changes.length - failed.length,
    failed: failed.length,
  });

  return { failedSequenceNumbers: failed };
}
