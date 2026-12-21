import { injectLambdaContext } from '@aws-lambda-powertools/logger/middleware';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { captureLambdaHandler } from '@aws-lambda-powertools/tracer/middleware';
import middy from '@middy/core';
import type {
  CdkCustomResourceEvent,
  CdkCustomResourceResponse,
} from 'aws-lambda';
import * as path from 'node:path';
import { z } from 'zod';

import { logger, validate } from '@shared';
import { migrateDatabaseUseCase } from '@use-cases/migrate-database';

const tracer = new Tracer({});
// note the logger is a singleton so we import it from @shared

// the committed drizzle/ folder is copied next to the bundled handler at synth time
const migrationsFolder = path.join(
  process.env.LAMBDA_TASK_ROOT ?? process.cwd(),
  'drizzle',
);

const resourcePropertiesSchema = z.object({
  AppIamRoleArn: z.string().min(1),
});

/**
 * The custom resource which migrates the database on deploy.
 *
 * Create and Update run the migrations. Delete does nothing: dropping the schema with
 * the stack would take the orders with it, and the cluster's own removal policy decides
 * whether the data survives.
 */
export const migrateDatabaseAdapter = async (
  event: CdkCustomResourceEvent,
): Promise<CdkCustomResourceResponse> => {
  const physicalResourceId = 'gilmore-bikes-database-schema';

  if (event.RequestType === 'Delete') {
    logger.info('delete requested, leaving the schema in place');
    return { PhysicalResourceId: physicalResourceId };
  }

  const { AppIamRoleArn } = validate(
    resourcePropertiesSchema,
    event.ResourceProperties,
  );

  const { appliedStatements } = await migrateDatabaseUseCase({
    migrationsFolder,
    appIamRoleArn: AppIamRoleArn,
  });

  return {
    PhysicalResourceId: physicalResourceId,
    Data: { AppliedStatements: appliedStatements },
  };
};

// we don't catch here: cloudformation needs the failure, and the provider framework turns
// a thrown error into a FAILED response with the message
export const handler = middy(migrateDatabaseAdapter)
  .use(injectLambdaContext(logger, { resetKeys: true }))
  .use(captureLambdaHandler(tracer));
