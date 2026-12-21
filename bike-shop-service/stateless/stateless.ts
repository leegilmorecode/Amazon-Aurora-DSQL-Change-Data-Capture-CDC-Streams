import * as path from 'node:path';

import type * as dsql from '@aws-cdk/aws-dsql-alpha';
import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import type * as iam from 'aws-cdk-lib/aws-iam';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import {
  KinesisEventSource,
  SqsDlq,
} from 'aws-cdk-lib/aws-lambda-event-sources';
import type * as kinesis from 'aws-cdk-lib/aws-kinesis';
import type { Construct } from 'constructs';

import type { LogLevel } from '../app-config';
import {
  CdcStream,
  DatabaseMigration,
  LambdaFunction,
  RestApi,
  SqsQueue,
} from '../app-constructs';
import type { Stage } from '../types';
import { getRemovalPolicyFromStage } from '../utils';
import { orderCreatedEventName } from './src/schemas/order-created-event';

export interface StatelessStackProps extends cdk.StackProps {
  stateless: {
    memorySize: number;
    timeoutSeconds: number;
    migrationTimeoutSeconds: number;
    throttlingRateLimit: number;
    throttlingBurstLimit: number;
    publisherBatchSize: number;
    publisherBatchWindowSeconds: number;
    publisherRetryAttempts: number;
    maxRetryAttempts: number;
    maxEventAgeSeconds: number;
  };
  shared: {
    stage: Stage | string;
    serviceName: string;
    metricNamespace: string;
    logLevel: LogLevel;
  };
  stateful: {
    tableName: string;
    eventBusName: string;
  };
  cluster: dsql.ICluster;
  table: dynamodb.ITableV2;
  eventBus: events.IEventBus;
  cdcTargetStream: kinesis.IStream;
}

export class BikeShopServiceStatelessStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: StatelessStackProps) {
    super(scope, id, props);

    const {
      shared: { stage, serviceName, metricNamespace, logLevel },
      stateless: {
        memorySize,
        timeoutSeconds,
        migrationTimeoutSeconds,
        throttlingRateLimit,
        throttlingBurstLimit,
        publisherBatchSize,
        publisherBatchWindowSeconds,
        publisherRetryAttempts,
        maxRetryAttempts,
        maxEventAgeSeconds,
      },
      stateful: { tableName, eventBusName },
      cluster,
      table,
      eventBus,
      cdcTargetStream,
    } = props;

    const removalPolicy = getRemovalPolicyFromStage(stage);
    const timeout = cdk.Duration.seconds(timeoutSeconds);

    // the two failure queues live with the delivery configuration which writes to them,
    // rather than in the stateful stack: eventbridge needs a queue policy naming the rule
    // that sends to it, so a queue in the other stack would make the two stacks depend on
    // each other
    //
    // cdc batches which the publisher couldn't put on the bus, after its retries
    const { queue: publisherFailureQueue } = new SqsQueue(
      this,
      'PublisherFailureQueue',
      {
        queueName: `gilmore-bikes-publisher-failures-${stage}`,
        retentionPeriod: cdk.Duration.days(14),
        removalPolicy,
      },
    );

    // events eventbridge has given up delivering to the warehouse
    const { queue: deadLetterQueue } = new SqsQueue(
      this,
      'SubscriberDeadLetterQueue',
      {
        queueName: `gilmore-bikes-subscriber-dlq-${stage}`,
        retentionPeriod: cdk.Duration.days(14),
        removalPolicy,
      },
    );

    const lambdaEnvironment = {
      STAGE: stage,
      CLUSTER_ENDPOINT: cluster.clusterEndpoint,
      EVENT_BUS_NAME: eventBusName,
      TABLE_NAME: tableName,
      POWERTOOLS_SERVICE_NAME: serviceName,
      POWERTOOLS_LOG_LEVEL: logLevel,
      POWERTOOLS_LOGGER_LOG_EVENT: 'false',
      POWERTOOLS_METRICS_NAMESPACE: metricNamespace,
      POWERTOOLS_TRACE_ENABLED: 'true',
      POWERTOOLS_TRACER_CAPTURE_HTTPS_REQUESTS: 'true',
      POWERTOOLS_TRACER_CAPTURE_RESPONSE: 'true',
      POWERTOOLS_TRACER_CAPTURE_ERROR: 'true',
    };

    // the create order function, which commits the order, its items and its OrderCreated
    // event in one transaction
    const { function: createOrderFunction } = new LambdaFunction(
      this,
      'CreateOrder',
      {
        functionName: `gilmore-bikes-create-order-${stage}`,
        description: `Gilmore Bikes create order ${stage}`,
        entry: path.join(
          __dirname,
          './src/adapters/primary/create-order/create-order.adapter.ts',
        ),
        removalPolicy,
        timeout,
        memorySize,
        environment: lambdaEnvironment,
      },
    );

    // the function always has an execution role, and the migration maps the orders_app
    // database role to it
    const createOrderRole = createOrderFunction.role as iam.IRole;

    // it connects as the orders_app database role, which only needs dsql:DbConnect (and
    // not dsql:DbConnectAdmin). the role itself is created by the migration below
    cluster.grantConnect(createOrderFunction);

    // the deploy time migration, as admin: it creates the orders_app role, maps it to the
    // create order function's iam role, applies the committed migrations and grants
    // orders_app select and insert on the three tables
    const migration = new DatabaseMigration(this, 'DatabaseMigration', {
      functionName: `gilmore-bikes-migrate-database-${stage}`,
      cluster,
      appRole: createOrderRole,
      removalPolicy,
      timeout: cdk.Duration.seconds(migrationTimeoutSeconds),
      memorySize,
      environment: lambdaEnvironment,
    });

    // the cdc stream, which delivers every committed row change in the cluster to the
    // kinesis stream. CreateStream needs an ACTIVE cluster, and the migration is what
    // wakes an idle one, so it runs first
    const cdcStream = new CdcStream(this, 'OrdersCdc', {
      cluster,
      target: cdcTargetStream,
      removalPolicy,
    });

    cdcStream.node.addDependency(migration.customResource);

    // the publisher, which turns each new outbox row into an eventbridge event
    const { function: publishEventsFunction } = new LambdaFunction(
      this,
      'PublishEvents',
      {
        functionName: `gilmore-bikes-publish-events-${stage}`,
        description: `Gilmore Bikes publish outbox events ${stage}`,
        entry: path.join(
          __dirname,
          './src/adapters/primary/publish-events/publish-events.adapter.ts',
        ),
        removalPolicy,
        timeout,
        memorySize,
        environment: lambdaEnvironment,
      },
    );

    eventBus.grantPutEventsTo(publishEventsFunction);

    publishEventsFunction.addEventSource(
      new KinesisEventSource(cdcTargetStream, {
        // from the start of the stream, so nothing committed before the function existed
        // is missed
        startingPosition: lambda.StartingPosition.TRIM_HORIZON,
        batchSize: publisherBatchSize,
        maxBatchingWindow: cdk.Duration.seconds(publisherBatchWindowSeconds),
        // the filter is matched against the cdc record's own json, so only new outbox
        // rows ever invoke the function. the order and item rows from the same
        // transaction (and any later outbox delete) are skipped by the iterator, and
        // cost us no invocation at all
        filters: [
          lambda.FilterCriteria.filter({
            data: {
              source: { table: lambda.FilterRule.isEqual('outbox') },
              op: lambda.FilterRule.isEqual('c'),
            },
          }),
        ],
        // we report the records we couldn't publish, so lambda retries from the first
        // failure rather than the whole batch
        reportBatchItemFailures: true,
        bisectBatchOnError: true,
        retryAttempts: publisherRetryAttempts,
        onFailure: new SqsDlq(publisherFailureQueue),
      }),
    );

    // the warehouse's function, which receives OrderCreated and records the pick
    const { function: receiveOrderFunction } = new LambdaFunction(
      this,
      'ReceiveOrder',
      {
        functionName: `gilmore-bikes-receive-order-${stage}`,
        description: `Gilmore Bikes receive order ${stage}`,
        entry: path.join(
          __dirname,
          './src/adapters/primary/receive-order/receive-order.adapter.ts',
        ),
        removalPolicy,
        timeout,
        memorySize,
        environment: lambdaEnvironment,
      },
    );

    table.grantWriteData(receiveOrderFunction);

    // the warehouse subscribes to the event, not to the table
    new events.Rule(this, 'OrderCreatedRule', {
      ruleName: `gilmore-bikes-order-created-${stage}`,
      description: 'Sends every new order to the warehouse',
      eventBus,
      eventPattern: {
        detailType: [orderCreatedEventName],
      },
      targets: [
        new targets.LambdaFunction(receiveOrderFunction, {
          retryAttempts: maxRetryAttempts,
          maxEventAge: cdk.Duration.seconds(maxEventAgeSeconds),
          deadLetterQueue,
        }),
      ],
    });

    // the api our customers place orders through. note: it's public with no
    // authentication, as this is a demo
    const { api } = new RestApi(this, 'Orders', {
      restApiName: serviceName,
      description: `Gilmore Bikes api ${stage}`,
      throttlingRateLimit,
      throttlingBurstLimit,
    });

    // POST /orders
    api.root
      .addResource('orders')
      .addMethod('POST', new apigateway.LambdaIntegration(createOrderFunction));

    new cdk.CfnOutput(this, 'ApiUrl', {
      description: 'The orders api url (npm run send posts orders to it)',
      value: api.url,
    });

    new cdk.CfnOutput(this, 'CdcStreamIdentifier', {
      description:
        'The Aurora DSQL cdc stream id (for GetStream and its metrics)',
      value: cdcStream.streamIdentifier,
    });
  }
}
