import * as dsql from '@aws-cdk/aws-dsql-alpha';
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as events from 'aws-cdk-lib/aws-events';
import type * as kinesis from 'aws-cdk-lib/aws-kinesis';

import type { Construct } from 'constructs';
import { DynamoDbTable, EventBus, KinesisStream } from '../app-constructs';
import type { Stage } from '../types';
import { getRemovalPolicyFromStage } from '../utils';

export interface StatefulStackProps extends cdk.StackProps {
  stateful: {
    clusterName: string;
    tableName: string;
    eventBusName: string;
    kinesisStreamName: string;
    kinesisRetentionHours: number;
    kinesisMaxRecordSizeInKiB: number;
    deletionProtection: boolean;
  };
  shared: {
    stage: Stage | string;
  };
}

export class BikeShopServiceStatefulStack extends cdk.Stack {
  public readonly cluster: dsql.Cluster;
  public readonly table: dynamodb.TableV2;
  public readonly eventBus: events.EventBus;
  public readonly cdcTargetStream: kinesis.Stream;

  constructor(scope: Construct, id: string, props: StatefulStackProps) {
    super(scope, id, props);

    const {
      stateful: {
        clusterName,
        tableName,
        eventBusName,
        kinesisStreamName,
        kinesisRetentionHours,
        kinesisMaxRecordSizeInKiB,
        deletionProtection,
      },
      shared: { stage },
    } = props;

    const removalPolicy = getRemovalPolicyFromStage(stage);

    // the orders database. aurora dsql is serverless and postgres compatible, so there
    // is no instance size, no vpc and no connection pooling to run ourselves
    this.cluster = new dsql.Cluster(this, 'OrdersCluster', {
      clusterName,
      deletionProtection,
      removalPolicy,
    });

    // the kinesis stream the cdc stream delivers every committed row change to. 
    // we own it: cdc is bring your own target
    this.cdcTargetStream = new KinesisStream(this, 'CdcTarget', {
      streamName: kinesisStreamName,
      retentionPeriod: cdk.Duration.hours(kinesisRetentionHours),
      maxRecordSizeInKiB: kinesisMaxRecordSizeInKiB,
      removalPolicy,
    }).stream;

    // the bus our business events are published to. consumers subscribe to the events,
    // and never to the database
    this.eventBus = new EventBus(this, 'OrdersBus', {
      eventBusName,
      description: 'Gilmore Bikes order business events',
      removalPolicy,
    }).eventBus;

    // the warehouse's own table, which is how it dedupes the events it receives
    this.table = new DynamoDbTable(this, 'WarehouseTable', {
      tableName,
      partitionKey: {
        name: 'pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'sk',
        type: dynamodb.AttributeType.STRING,
      },
      removalPolicy,
    }).table;

    new cdk.CfnOutput(this, 'ClusterIdentifier', {
      description: 'The Aurora DSQL cluster the orders are written to',
      value: this.cluster.clusterIdentifier,
    });

    new cdk.CfnOutput(this, 'ClusterEndpoint', {
      description: 'The Aurora DSQL cluster endpoint',
      value: this.cluster.clusterEndpoint,
    });

    new cdk.CfnOutput(this, 'CdcTargetStreamName', {
      description: 'The Kinesis data stream the cdc stream delivers to',
      value: this.cdcTargetStream.streamName,
    });

    new cdk.CfnOutput(this, 'EventBusName', {
      description: 'The bus the OrderCreated events are published to',
      value: this.eventBus.eventBusName,
    });

    new cdk.CfnOutput(this, 'TableName', {
      description: 'The warehouse table the receive order function writes to',
      value: this.table.tableName,
    });
  }
}
