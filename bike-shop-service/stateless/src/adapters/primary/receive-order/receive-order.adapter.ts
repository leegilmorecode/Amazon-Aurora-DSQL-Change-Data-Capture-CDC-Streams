import { injectLambdaContext } from '@aws-lambda-powertools/logger/middleware';
import { MetricUnit, Metrics } from '@aws-lambda-powertools/metrics';
import { logMetrics } from '@aws-lambda-powertools/metrics/middleware';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { captureLambdaHandler } from '@aws-lambda-powertools/tracer/middleware';
import middy from '@middy/core';
import { z } from 'zod';

import { orderCreatedEventSchema } from '@schemas/order-created-event';
import { eventErrorHandler, logger, validate } from '@shared';
import { receiveOrderUseCase } from '@use-cases/receive-order';

const tracer = new Tracer({});
const metrics = new Metrics({});
// note the logger is a singleton so we import it from @shared

// the eventbridge event our publisher puts on the bus. we only read the fields the
// warehouse needs, so a new field in the envelope doesn't break us
const orderCreatedBusEventSchema = z.object({
  id: z.string().min(1),
  'detail-type': z.literal('OrderCreated'),
  detail: z.object({
    eventId: z.uuid(),
    occurredAt: z.iso.datetime(),
    data: orderCreatedEventSchema,
  }),
});

// invoked by the OrderCreated rule on the orders bus
export const receiveOrderAdapter = async (event: unknown): Promise<void> => {
  try {
    const {
      id,
      detail: { eventId, data },
    } = validate(orderCreatedBusEventSchema, event);

    logger.appendKeys({ eventId, eventBridgeEventId: id });

    const { alreadyReceived } = await receiveOrderUseCase(eventId, data);

    tracer.putAnnotation('SuccessfulReceiveOrder', true);
    metrics.addMetric(
      alreadyReceived ? 'OrderAlreadyReceived' : 'SuccessfulReceiveOrder',
      MetricUnit.Count,
      1,
    );
  } catch (error) {
    tracer.putAnnotation('SuccessfulReceiveOrder', false);
    metrics.addMetric('ReceiveOrderError', MetricUnit.Count, 1);

    // logs and rethrows, so eventbridge retries the event and then sends it to the dead
    // letter queue
    return eventErrorHandler(error);
  }
};

// note: there is no http error handler middleware (as there would be behind an api), as
// it would turn our errors into responses, which eventbridge treats as delivered
export const handler = middy(receiveOrderAdapter)
  .use(injectLambdaContext(logger, { resetKeys: true }))
  .use(captureLambdaHandler(tracer))
  .use(logMetrics(metrics));
