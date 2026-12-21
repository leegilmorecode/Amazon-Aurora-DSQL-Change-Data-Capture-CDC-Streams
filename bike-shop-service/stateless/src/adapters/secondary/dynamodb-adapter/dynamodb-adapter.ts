import {
  ConditionalCheckFailedException,
  DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { config } from '@config';
import { logger } from '@shared/logger';

// the client is created once per execution environment and reused across invocations
const client = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: config.get('region') }),
  {
    marshallOptions: { removeUndefinedValues: true },
  },
);

/**
 * Writes the item unless one with the same key already exists.
 * Returns true when the item was written, and false when it already existed.
 */
export async function putItemIfNotExists<T extends Record<string, unknown>>(
  tableName: string,
  item: T,
): Promise<boolean> {
  try {
    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) {
      logger.debug('item already exists', { tableName });
      return false;
    }
    throw error;
  }

  logger.debug('item created', { tableName });

  return true;
}
