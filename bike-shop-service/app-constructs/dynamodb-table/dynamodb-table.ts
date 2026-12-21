import type * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';

import { Construct } from 'constructs';

interface DynamoDbTableProps extends Pick<
  dynamodb.TablePropsV2,
  | 'removalPolicy'
  | 'partitionKey'
  | 'sortKey'
  | 'tableName'
  | 'globalSecondaryIndexes'
> {
  /**
   * The partition key attribute for the table
   */
  partitionKey: dynamodb.Attribute;
  /**
   * The sort key attribute for the table
   */
  sortKey: dynamodb.Attribute;
  /**
   * The removal policy for the table
   */
  removalPolicy: cdk.RemovalPolicy;
  /**
   * The table name
   */
  tableName: string;
  /**
   * Any global secondary indexes for the table
   */
  globalSecondaryIndexes?: dynamodb.GlobalSecondaryIndexPropsV2[];
}

type FixedDynamoDbTableProps = Omit<
  dynamodb.TablePropsV2,
  | 'removalPolicy'
  | 'partitionKey'
  | 'sortKey'
  | 'tableName'
  | 'globalSecondaryIndexes'
>;

export class DynamoDbTable extends Construct {
  public readonly table: dynamodb.TableV2;

  constructor(scope: Construct, id: string, props: DynamoDbTableProps) {
    super(scope, id);

    // these are our fixed props which every table in our org gets
    const fixedProps: FixedDynamoDbTableProps = {
      billing: dynamodb.Billing.onDemand(),
      encryption: dynamodb.TableEncryptionV2.awsManagedKey(),
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true,
      },
    };

    this.table = new dynamodb.TableV2(this, `${id}Table`, {
      // fixed props
      ...fixedProps,
      // custom props
      ...props,
    });
  }
}
