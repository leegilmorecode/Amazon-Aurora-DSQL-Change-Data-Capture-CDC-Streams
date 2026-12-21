import type * as cdk from 'aws-cdk-lib';
import * as sqs from 'aws-cdk-lib/aws-sqs';

import { Construct } from 'constructs';

interface SqsQueueProps extends Pick<
  sqs.QueueProps,
  'queueName' | 'removalPolicy' | 'retentionPeriod'
> {
  /**
   * The queue name
   */
  queueName: string;
  /**
   * The removal policy for the queue
   */
  removalPolicy: cdk.RemovalPolicy;
  /**
   * How long messages are kept (defaults to 4 days)
   */
  retentionPeriod?: cdk.Duration;
}

type FixedSqsQueueProps = Omit<
  sqs.QueueProps,
  'queueName' | 'removalPolicy' | 'retentionPeriod'
>;

export class SqsQueue extends Construct {
  public readonly queue: sqs.Queue;

  constructor(scope: Construct, id: string, props: SqsQueueProps) {
    super(scope, id);

    // these are our fixed props which every queue in our org gets
    const fixedProps: FixedSqsQueueProps = {
      // sqs managed encryption means eventbridge only needs sqs:SendMessage (no kms permissions)
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    };

    this.queue = new sqs.Queue(this, `${id}Queue`, {
      // fixed props
      ...fixedProps,
      // custom props
      ...props,
    });
  }
}
