import { logger } from '@shared/logger';

/**
 * Logs the error and rethrows it. We never turn an error into a response here (as an api
 * would): throwing is what makes lambda or eventbridge retry the event, and then send it
 * to the on failure queue.
 */
export function eventErrorHandler(error: Error | unknown): never {
  if (error instanceof Error) {
    switch (error.name) {
      case 'ValidationError':
        // a retry won't fix an invalid event, but we still throw so it lands in the
        // on failure queue where we can inspect it
        logger.warn('invalid event', {
          errorName: error.name,
          errorMessage: error.message,
        });
        break;
      default:
        logger.error('failed to process event', error);
    }
  } else {
    logger.error('failed to process event', { error: String(error) });
  }

  throw error;
}
