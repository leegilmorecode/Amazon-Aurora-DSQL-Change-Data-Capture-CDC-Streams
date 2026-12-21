import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';

import { BikeShopServiceStatefulStack } from '../stateful/stateful';
import { BikeShopServiceStatelessStack } from './stateless';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const env = { account: '111111111111', region: 'eu-west-1' };
  const stateful = {
    clusterName: 'gilmore-bikes-orders-test',
    tableName: 'gilmore-bikes-warehouse-test',
    eventBusName: 'gilmore-bikes-orders-test',
    kinesisStreamName: 'gilmore-bikes-cdc-test',
    kinesisRetentionHours: 24,
    kinesisMaxRecordSizeInKiB: 10_240,
    deletionProtection: false,
  };
  const shared = {
    stage: 'test',
    serviceName: 'gilmore-bikes-service-test',
    metricNamespace: 'gilmore-bikes-test',
    logLevel: 'DEBUG' as const,
  };

  const statefulStack = new BikeShopServiceStatefulStack(app, 'StatefulStack', {
    env,
    stateful,
    shared,
  });

  const stack = new BikeShopServiceStatelessStack(app, 'StatelessStack', {
    env,
    stateful,
    shared,
    stateless: {
      memorySize: 512,
      timeoutSeconds: 25,
      migrationTimeoutSeconds: 600,
      throttlingRateLimit: 10,
      throttlingBurstLimit: 20,
      publisherBatchSize: 100,
      publisherBatchWindowSeconds: 5,
      publisherRetryAttempts: 3,
      maxRetryAttempts: 3,
      maxEventAgeSeconds: 3600,
    },
    cluster: statefulStack.cluster,
    table: statefulStack.table,
    eventBus: statefulStack.eventBus,
    cdcTargetStream: statefulStack.cdcTargetStream,
  });

  template = Template.fromStack(stack);
});

// the iam statements for the function whose policy is named after the construct id
const getStatements = (constructId: string) => {
  const [policy] = Object.entries(template.findResources('AWS::IAM::Policy'))
    .filter(([logicalId]) => logicalId.startsWith(constructId))
    .map(([, resource]) => resource);
  return policy.Properties.PolicyDocument.Statement;
};

const getCdcStream = () => {
  const [stream] = Object.values(template.findResources('AWS::DSQL::Stream'));
  return stream;
};

const functionNames = [
  'gilmore-bikes-create-order-test',
  'gilmore-bikes-publish-events-test',
  'gilmore-bikes-receive-order-test',
  'gilmore-bikes-migrate-database-test',
];

describe('the functions', () => {
  it.each(functionNames)('%s runs on node 24', (functionName) => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: functionName,
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
    });
  });

  it.each(functionNames)(
    '%s configures powertools, without logging the event',
    (functionName) => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: functionName,
        TracingConfig: { Mode: 'Active' },
        Environment: {
          Variables: Match.objectLike({
            POWERTOOLS_SERVICE_NAME: 'gilmore-bikes-service-test',
            POWERTOOLS_LOG_LEVEL: 'DEBUG',
            POWERTOOLS_LOGGER_LOG_EVENT: 'false',
            POWERTOOLS_METRICS_NAMESPACE: 'gilmore-bikes-test',
          }),
        },
      });
    },
  );

  it('only lets create order connect as a custom database role', () => {
    expect(getStatements('CreateOrder')).toEqual([
      expect.objectContaining({
        Action: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords'],
      }),
      expect.objectContaining({ Action: 'dsql:DbConnect' }),
    ]);
  });

  it('only lets the migration connect as admin', () => {
    const statements = getStatements('DatabaseMigration');

    expect(statements).toContainEqual(
      expect.objectContaining({ Action: 'dsql:DbConnectAdmin' }),
    );
    expect(JSON.stringify(statements)).not.toContain('dsql:DbConnect"');
  });

  it('only lets the publisher read the stream and put events', () => {
    const actions = getStatements('PublishEvents').map(
      ({ Action }: { Action: string | string[] }) => Action,
    );

    expect(actions).toContainEqual('events:PutEvents');
    expect(JSON.stringify(actions)).not.toContain('kinesis:PutRecord');
  });
});

describe('the cdc stream', () => {
  it('streams the cluster to the kinesis stream as unordered json', () => {
    template.hasResourceProperties('AWS::DSQL::Stream', {
      ClusterIdentifier: Match.anyValue(),
      TargetDefinition: {
        Kinesis: {
          StreamArn: Match.anyValue(),
          RoleArn: Match.anyValue(),
        },
      },
      // the only values either property accepts today
      Ordering: 'UNORDERED',
      Format: 'JSON',
    });

    // there is no CfnStream in aws-cdk-lib yet, so the stream is a raw CfnResource: the
    // template is the only thing which proves it is right
    expect(Object.keys(getCdcStream().Properties)).toEqual([
      'ClusterIdentifier',
      'TargetDefinition',
      'Ordering',
      'Format',
    ]);
  });

  it('is created after the migration, which wakes an idle cluster', () => {
    const [migrationResourceId] = Object.keys(
      template.findResources('AWS::CloudFormation::CustomResource'),
    );

    expect(getCdcStream().DependsOn).toContain(migrationResourceId);
  });

  it('is written to by aurora dsql itself, and only for this cluster', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Principal: { Service: 'dsql.amazonaws.com' },
            Condition: {
              StringEquals: { 'aws:SourceAccount': '111111111111' },
              ArnLike: { 'aws:SourceArn': Match.anyValue() },
            },
          }),
        ],
      },
    });
  });
});

describe('the publisher event source', () => {
  it('only receives new outbox rows, filtering on the cdc record itself', () => {
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      FilterCriteria: {
        Filters: [
          {
            Pattern: JSON.stringify({
              data: { source: { table: ['outbox'] }, op: ['c'] },
            }),
          },
        ],
      },
    });
  });

  it('reads from the start of the stream and reports partial failures', () => {
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      StartingPosition: 'TRIM_HORIZON',
      BatchSize: 100,
      MaximumBatchingWindowInSeconds: 5,
      MaximumRetryAttempts: 3,
      BisectBatchOnFunctionError: true,
      FunctionResponseTypes: ['ReportBatchItemFailures'],
      DestinationConfig: { OnFailure: { Destination: Match.anyValue() } },
    });
  });
});

describe('the warehouse', () => {
  it('subscribes to OrderCreated events, and not to the database', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'gilmore-bikes-order-created-test',
      EventPattern: { 'detail-type': ['OrderCreated'] },
      Targets: [
        Match.objectLike({
          RetryPolicy: {
            MaximumRetryAttempts: 3,
            MaximumEventAgeInSeconds: 3600,
          },
          DeadLetterConfig: { Arn: Match.anyValue() },
        }),
      ],
    });
  });
});

describe('the api', () => {
  it('routes POST /orders to the create order function', () => {
    const [resourceId] = Object.keys(
      template.findResources('AWS::ApiGateway::Resource', {
        Properties: { PathPart: 'orders' },
      }),
    );
    const methods = Object.values(
      template.findResources('AWS::ApiGateway::Method', {
        Properties: { HttpMethod: 'POST', ResourceId: { Ref: resourceId } },
      }),
    );

    expect(methods).toHaveLength(1);
    expect(JSON.stringify(methods[0].Properties.Integration.Uri)).toContain(
      '"CreateOrder',
    );
  });

  it('is throttled, as every order is a transaction', () => {
    template.hasResourceProperties('AWS::ApiGateway::Stage', {
      MethodSettings: [
        Match.objectLike({ ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 }),
      ],
    });
  });
});
