import { injectLambdaContext } from '@aws-lambda-powertools/logger/middleware';
import { MetricUnit, Metrics } from '@aws-lambda-powertools/metrics';
import { logMetrics } from '@aws-lambda-powertools/metrics/middleware';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { captureLambdaHandler } from '@aws-lambda-powertools/tracer/middleware';
import middy from '@middy/core';
import httpErrorHandler from '@middy/http-error-handler';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';

import { apiEventSchema } from '@schemas/api-event';
import { createOrderSchema } from '@schemas/create-order';
import { apiErrorHandler, getHeaders, logger, validate } from '@shared';
import { createOrderUseCase } from '@use-cases/create-order';

const tracer = new Tracer({});
const metrics = new Metrics({});
// note the logger is a singleton so we import it from @shared

const createOrderEventSchema = apiEventSchema(createOrderSchema);

// POST /orders: places an order and commits its OrderCreated event in the same
// transaction. we return as soon as it is committed: publishing the event is the cdc
// stream's job, and nothing here waits for it
export const createOrderAdapter = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    const { body } = validate(createOrderEventSchema, event);

    const {
      orderId,
      eventId,
      event: orderCreated,
    } = await createOrderUseCase(body);

    // the ids go on every log line from here on (injectLambdaContext resets them at the
    // end of the invocation)
    logger.appendKeys({ orderId, eventId });

    tracer.putAnnotation('SuccessfulCreateOrder', true);
    metrics.addMetric('SuccessfulCreateOrder', MetricUnit.Count, 1);

    return {
      statusCode: 201,
      headers: getHeaders(),
      body: JSON.stringify({ orderId, eventId, order: orderCreated }),
    };
  } catch (error) {
    tracer.putAnnotation('SuccessfulCreateOrder', false);
    metrics.addMetric('CreateOrderError', MetricUnit.Count, 1);

    // logs the error and turns it into a 400, 503 or 500 response
    return apiErrorHandler(error);
  }
};

// the http error handler is the backstop for errors thrown outside of our adapter (i.e. by
// another middleware), as the adapter turns its own errors into responses
export const handler = middy(createOrderAdapter)
  .use(injectLambdaContext(logger, { resetKeys: true }))
  .use(captureLambdaHandler(tracer))
  .use(logMetrics(metrics))
  .use(
    httpErrorHandler({
      logger: (error) => logger.error('unhandled error', error),
    }),
  );
