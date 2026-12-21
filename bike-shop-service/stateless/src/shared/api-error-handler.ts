import { getHeaders } from '@shared/get-headers';
import { logger } from '@shared/logger';
import type { APIGatewayProxyResult } from 'aws-lambda';

/**
 * Logs the error and turns it into an api response. Only a ValidationError is safe to
 * show the caller, so every other error is a generic 500 (with the detail in the logs).
 */
export function apiErrorHandler(error: Error | unknown): APIGatewayProxyResult {
  let statusCode = 500;
  let message = 'Request failed. Check the Lambda logs and try again.';

  if (error instanceof Error) {
    switch (error.name) {
      case 'ValidationError':
        statusCode = 400;
        message = error.message;
        logger.warn('invalid request', {
          errorName: error.name,
          errorMessage: error.message,
        });
        break;
      case 'AwsDsqlRetryExhaustedError':
        // the transaction kept conflicting with other writes at commit, so the caller
        // can simply try again. nothing was committed
        statusCode = 503;
        message = 'The order could not be placed right now. Please try again.';
        logger.warn('transaction retries exhausted', {
          errorName: error.name,
          errorMessage: error.message,
        });
        break;
      default:
        logger.error('failed to process request', error);
    }
  } else {
    logger.error('failed to process request', { error: String(error) });
  }

  return {
    statusCode,
    headers: getHeaders(),
    body: JSON.stringify({ message }),
  };
}
