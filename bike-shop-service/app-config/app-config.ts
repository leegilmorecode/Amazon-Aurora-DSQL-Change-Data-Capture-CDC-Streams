import { Region, Stage } from '../types';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface EnvironmentConfig {
  shared: {
    stage: Stage | string;
    serviceName: string;
    // the cloudwatch namespace our functions publish their custom metrics to
    metricNamespace: string;
    logLevel: LogLevel;
  };
  env: {
    // the aws account id (12 digits) the stage deploys to
    account: string;
    region: string;
  };
  stateless: {
    // the memory size of our functions in mb
    memorySize: number;
    // how long our functions can run. api gateway gives up after 29 seconds, so keep
    // the create order function under it
    timeoutSeconds: number;
    // how long the migration custom resource can run for
    migrationTimeoutSeconds: number;
    // how many requests per second the api allows (steady state, and in a burst)
    throttlingRateLimit: number;
    throttlingBurstLimit: number;
    // how many cdc records the publisher takes per invocation (up to 10,000)
    publisherBatchSize: number;
    // how long lambda waits to fill a batch before invoking the publisher
    publisherBatchWindowSeconds: number;
    // how many times a kinesis batch is retried before it goes to the on failure queue
    publisherRetryAttempts: number;
    // how many times eventbridge retries delivering an event to the warehouse
    maxRetryAttempts: number;
    // how old an event can get (in seconds) before eventbridge stops retrying it
    maxEventAgeSeconds: number;
  };
  stateful: {
    clusterName: string;
    tableName: string;
    eventBusName: string;
    kinesisStreamName: string;
    // how long the kinesis stream keeps records (24 hours to 365 days). aurora dsql holds
    // undelivered changes for a week, and this is how long they survive once delivered
    kinesisRetentionHours: number;
    // the largest record the kinesis stream accepts. aurora dsql cdc needs 10 MiB
    kinesisMaxRecordSizeInKiB: number;
    // whether the cluster refuses to be deleted
    deletionProtection: boolean;
  };
}

// todo: replace these placeholder account ids with your own before deploying. cdk will
// refuse to deploy a stage whose account doesn't match the credentials you deploy with
const accounts: Record<Stage, string> = {
  [Stage.develop]: '111111111111',
  [Stage.test]: '222222222222',
  [Stage.staging]: '333333333333',
  [Stage.prod]: '444444444444',
};

// we pin the region to dublin (check aurora dsql cdc streams are available in your region)
const region = Region.dublin;

// aws recommends 10 MiB, as a cdc record carries the whole row plus its column names, and
// an oversized record turns the stream IMPAIRED
const kinesisMaxRecordSizeInKiB = 10_240;

export const getEnvironmentConfig = (stage: string): EnvironmentConfig => {
  switch (stage) {
    case Stage.test:
      return {
        shared: {
          stage: Stage.test,
          serviceName: `gilmore-bikes-service-${Stage.test}`,
          metricNamespace: `gilmore-bikes-${Stage.test}`,
          logLevel: 'DEBUG',
        },
        env: { account: accounts[Stage.test], region },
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
        stateful: {
          clusterName: `gilmore-bikes-orders-${Stage.test}`,
          tableName: `gilmore-bikes-warehouse-${Stage.test}`,
          eventBusName: `gilmore-bikes-orders-${Stage.test}`,
          kinesisStreamName: `gilmore-bikes-cdc-${Stage.test}`,
          kinesisRetentionHours: 24,
          kinesisMaxRecordSizeInKiB,
          deletionProtection: false,
        },
      };
    case Stage.staging:
      return {
        shared: {
          stage: Stage.staging,
          serviceName: `gilmore-bikes-service-${Stage.staging}`,
          metricNamespace: `gilmore-bikes-${Stage.staging}`,
          logLevel: 'INFO',
        },
        env: { account: accounts[Stage.staging], region },
        stateless: {
          memorySize: 1024,
          timeoutSeconds: 25,
          migrationTimeoutSeconds: 600,
          throttlingRateLimit: 10,
          throttlingBurstLimit: 20,
          publisherBatchSize: 100,
          publisherBatchWindowSeconds: 5,
          publisherRetryAttempts: 10,
          maxRetryAttempts: 10,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          clusterName: `gilmore-bikes-orders-${Stage.staging}`,
          tableName: `gilmore-bikes-warehouse-${Stage.staging}`,
          eventBusName: `gilmore-bikes-orders-${Stage.staging}`,
          kinesisStreamName: `gilmore-bikes-cdc-${Stage.staging}`,
          kinesisRetentionHours: 24,
          kinesisMaxRecordSizeInKiB,
          deletionProtection: true,
        },
      };
    case Stage.prod:
      return {
        shared: {
          stage: Stage.prod,
          serviceName: `gilmore-bikes-service-${Stage.prod}`,
          metricNamespace: `gilmore-bikes-${Stage.prod}`,
          logLevel: 'INFO',
        },
        env: { account: accounts[Stage.prod], region },
        stateless: {
          memorySize: 1024,
          timeoutSeconds: 25,
          migrationTimeoutSeconds: 600,
          throttlingRateLimit: 10,
          throttlingBurstLimit: 20,
          publisherBatchSize: 100,
          publisherBatchWindowSeconds: 5,
          publisherRetryAttempts: 10,
          maxRetryAttempts: 10,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          clusterName: `gilmore-bikes-orders-${Stage.prod}`,
          tableName: `gilmore-bikes-warehouse-${Stage.prod}`,
          eventBusName: `gilmore-bikes-orders-${Stage.prod}`,
          kinesisStreamName: `gilmore-bikes-cdc-${Stage.prod}`,
          kinesisRetentionHours: 24,
          kinesisMaxRecordSizeInKiB,
          deletionProtection: true,
        },
      };
    case Stage.develop:
      return {
        shared: {
          stage: Stage.develop,
          serviceName: `gilmore-bikes-service-${Stage.develop}`,
          metricNamespace: `gilmore-bikes-${Stage.develop}`,
          logLevel: 'DEBUG',
        },
        env: { account: accounts[Stage.develop], region },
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
        stateful: {
          clusterName: `gilmore-bikes-orders-${Stage.develop}`,
          tableName: `gilmore-bikes-warehouse-${Stage.develop}`,
          eventBusName: `gilmore-bikes-orders-${Stage.develop}`,
          kinesisStreamName: `gilmore-bikes-cdc-${Stage.develop}`,
          kinesisRetentionHours: 24,
          kinesisMaxRecordSizeInKiB,
          deletionProtection: false,
        },
      };
    default:
      // ephemeral environments (i.e. pr-123 or feature branches)
      return {
        shared: {
          stage: stage,
          serviceName: `gilmore-bikes-service-${stage}`,
          metricNamespace: `gilmore-bikes-${stage}`,
          logLevel: 'DEBUG',
        },
        env: { account: accounts[Stage.develop], region },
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
        stateful: {
          clusterName: `gilmore-bikes-orders-${stage}`,
          tableName: `gilmore-bikes-warehouse-${stage}`,
          eventBusName: `gilmore-bikes-orders-${stage}`,
          kinesisStreamName: `gilmore-bikes-cdc-${stage}`,
          kinesisRetentionHours: 24,
          kinesisMaxRecordSizeInKiB,
          deletionProtection: false,
        },
      };
  }
};
