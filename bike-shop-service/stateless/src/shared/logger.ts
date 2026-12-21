import { Logger } from '@aws-lambda-powertools/logger';

// the logger is a singleton, so every module imports this one instance. the service name
// and log level come from the POWERTOOLS_SERVICE_NAME and POWERTOOLS_LOG_LEVEL environment
// variables
export const logger = new Logger();
