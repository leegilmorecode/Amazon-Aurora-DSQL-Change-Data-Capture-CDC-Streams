import { injectLambdaContext } from '@aws-lambda-powertools/logger/middleware';
import { Metrics, MetricUnit } from '@aws-lambda-powertools/metrics';
import { logMetrics } from '@aws-lambda-powertools/metrics/middleware';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { captureLambdaHandler } from '@aws-lambda-powertools/tracer/middleware';
import middy from '@middy/core';
import type { KinesisStreamEvent, KinesisStreamHandler } from 'aws-lambda';

import { outboxCdcRecordSchema } from '@schemas/cdc-record';
import { eventErrorHandler, logger, validate } from '@shared';
import {
  type OutboxCdcChange,
  publishEventsUseCase,
} from '@use-cases/publish-events';

const tracer = new Tracer({});
const metrics = new Metrics({});
// note the logger is a singleton so we import it from @shared

/**
 * Invoked with the aurora dsql cdc records for new outbox rows only. The event source
 * mapping filters on the record's own json (source.table and op), so the order and item
 * rows from the same transaction never reach us, and never cost an invocation.
 */
export const publishEventsAdapter = async (
  event: KinesisStreamEvent,
): Promise<{ batchItemFailures: { itemIdentifier: string }[] }> => {
  try {
    const changes: OutboxCdcChange[] = event.Records.map(({ kinesis }) => ({
      sequenceNumber: kinesis.sequenceNumber,
      // kinesis record data is base64 encoded in the lambda event
      record: validate(
        outboxCdcRecordSchema,
        JSON.parse(Buffer.from(kinesis.data, 'base64').toString('utf8')),
      ),
    }));

    // the lag from commit to this invocation, which is worth watching
    const [first] = changes;
    if (first) {
      logger.debug('cdc batch received', {
        records: changes.length,
        txId: first.record.source.txId,
        replicationLagMs: first.record.ts_ms - first.record.source.ts_ms,
      });
    }

    const { failedSequenceNumbers } = await publishEventsUseCase(changes);

    tracer.putAnnotation('SuccessfulPublishEvents', true);
    metrics.addMetric(
      'SuccessfulPublishEvents',
      MetricUnit.Count,
      changes.length - failedSequenceNumbers.length,
    );
    if (failedSequenceNumbers.length > 0) {
      metrics.addMetric(
        'PublishEventsFailure',
        MetricUnit.Count,
        failedSequenceNumbers.length,
      );
    }

    // lambda checkpoints at the lowest failed sequence number and retries from there, so
    // only the events we couldn't publish are tried again (and consumers dedupe on the
    // event id, which is why republishing one is safe)
    return {
      batchItemFailures: failedSequenceNumbers.map((itemIdentifier) => ({
        itemIdentifier,
      })),
    };
  } catch (error) {
    tracer.putAnnotation('SuccessfulPublishEvents', false);
    metrics.addMetric('PublishEventsError', MetricUnit.Count, 1);

    // logs and rethrows, so the whole batch is retried (and then sent to the on failure
    // queue). a record we can't even parse is a bug or a schema change, not a bad event
    return eventErrorHandler(error);
  }
};

export const handler: KinesisStreamHandler = middy(publishEventsAdapter)
  .use(injectLambdaContext(logger, { resetKeys: true }))
  .use(captureLambdaHandler(tracer))
  .use(logMetrics(metrics));
