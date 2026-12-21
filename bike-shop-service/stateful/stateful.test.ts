import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';

import { BikeShopServiceStatefulStack } from './stateful';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const stack = new BikeShopServiceStatefulStack(app, 'StatefulStack', {
    env: { account: '111111111111', region: 'eu-west-1' },
    stateful: {
      clusterName: 'gilmore-bikes-orders-test',
      tableName: 'gilmore-bikes-warehouse-test',
      eventBusName: 'gilmore-bikes-orders-test',
      kinesisStreamName: 'gilmore-bikes-cdc-test',
      kinesisRetentionHours: 24,
      kinesisMaxRecordSizeInKiB: 10_240,
      deletionProtection: false,
    },
    shared: { stage: 'test' },
  });
  template = Template.fromStack(stack);
});

const getStream = () => {
  const [stream] = Object.values(
    template.findResources('AWS::Kinesis::Stream'),
  );
  return stream.Properties;
};

describe('the aurora dsql cluster', () => {
  it('is created without deletion protection outside production', () => {
    template.hasResourceProperties('AWS::DSQL::Cluster', {
      DeletionProtectionEnabled: false,
    });
  });
});

describe('the kinesis stream the cdc stream delivers to', () => {
  it('accepts 10 MiB records, which aurora dsql cdc needs', () => {
    // at the kinesis default of 1 MiB an oversized fragment turns the cdc stream
    // IMPAIRED with KINESIS_OVERSIZE_RECORD
    expect(getStream().MaxRecordSizeInKiB).toBe(10_240);
  });

  it('is on demand, so it scales with our write rate', () => {
    expect(getStream().StreamModeDetails).toEqual({
      StreamMode: 'ON_DEMAND',
    });
  });

  it('is encrypted with the aws managed key', () => {
    expect(getStream().StreamEncryption).toEqual({
      EncryptionType: 'KMS',
      KeyId: 'alias/aws/kinesis',
    });
  });
});

describe('the event bus', () => {
  it('is a custom bus for our business events', () => {
    template.hasResourceProperties('AWS::Events::EventBus', {
      Name: 'gilmore-bikes-orders-test',
    });
  });
});

describe('the warehouse table', () => {
  it('is keyed by order, so an event can only be received once', () => {
    template.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
      TableName: 'gilmore-bikes-warehouse-test',
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
    });
  });
});

describe('the failure queues', () => {
  it('has none: they live with the delivery configuration, in the stateless stack', () => {
    template.resourceCountIs('AWS::SQS::Queue', 0);
  });
});
