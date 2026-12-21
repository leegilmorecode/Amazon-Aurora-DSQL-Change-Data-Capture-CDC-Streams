import {
  EventBridgeClient,
  PutEventsCommand,
  type PutEventsRequestEntry,
} from '@aws-sdk/client-eventbridge';

import { config } from '@config';
import { logger } from '@shared/logger';

// the client is created once per execution environment and reused across invocations
const client = new EventBridgeClient({ region: config.get('region') });

// eventbridge takes at most 10 entries per PutEvents call
const maxEntriesPerRequest = 10;

export interface PublishableEvent<T> {
  // ours, so we can report which events failed back to the caller
  reference: T;
  entry: PutEventsRequestEntry;
}

/**
 * Puts the events on the bus, and returns the references of the ones which failed.
 *
 * PutEvents is partially successful: the call can return 200 with individual entries
 * failed, so we read FailedEntryCount rather than trusting the status.
 */
export async function putEvents<T>(
  events: PublishableEvent<T>[],
): Promise<{ failed: T[] }> {
  const failed: T[] = [];

  for (let i = 0; i < events.length; i += maxEntriesPerRequest) {
    const batch = events.slice(i, i + maxEntriesPerRequest);

    const { Entries = [], FailedEntryCount = 0 } = await client.send(
      new PutEventsCommand({ Entries: batch.map(({ entry }) => entry) }),
    );

    if (FailedEntryCount === 0) continue;

    Entries.forEach((result, index) => {
      if (!result.ErrorCode) return;

      logger.error('event rejected by eventbridge', {
        errorCode: result.ErrorCode,
        errorMessage: result.ErrorMessage,
      });
      failed.push(batch[index].reference);
    });
  }

  logger.debug('events published', {
    published: events.length - failed.length,
    failed: failed.length,
  });

  return { failed };
}
