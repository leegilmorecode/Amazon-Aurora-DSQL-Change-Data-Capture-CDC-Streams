import type * as cdk from 'aws-cdk-lib';
import * as kinesis from 'aws-cdk-lib/aws-kinesis';

import { Construct } from 'constructs';

interface KinesisStreamProps extends Pick<
  kinesis.StreamProps,
  'streamName' | 'removalPolicy' | 'retentionPeriod'
> {
  /**
   * The stream name
   */
  streamName: string;
  /**
   * The removal policy for the stream
   */
  removalPolicy: cdk.RemovalPolicy;
  /**
   * How long records are kept (24 hours to 365 days, and anything over 24 hours costs more)
   */
  retentionPeriod?: cdk.Duration;
  /**
   * The largest record the stream accepts, in KiB. Aurora DSQL cdc needs 10240 (10 MiB):
   * at the kinesis default of 1 MiB an oversized fragment turns the cdc stream IMPAIRED
   * with KINESIS_OVERSIZE_RECORD
   */
  maxRecordSizeInKiB: number;
}

type FixedKinesisStreamProps = Omit<
  kinesis.StreamProps,
  'streamName' | 'removalPolicy' | 'retentionPeriod'
>;

/**
 * The kinesis data stream an aurora dsql cdc stream delivers to. Cdc is bring your own
 * target: we own the stream, its capacity, its encryption and its retention.
 */
export class KinesisStream extends Construct {
  public readonly stream: kinesis.Stream;

  constructor(scope: Construct, id: string, props: KinesisStreamProps) {
    super(scope, id);

    const { maxRecordSizeInKiB, ...customProps } = props;

    // these are our fixed props which every stream in our org gets
    const fixedProps: FixedKinesisStreamProps = {
      // on demand scales shard capacity for us, which aws recommends for cdc. kinesis can
      // still throttle during a sharp burst while it scales
      streamMode: kinesis.StreamMode.ON_DEMAND,
      // the aws managed key, so the cdc service role only needs kinesis permissions (a
      // customer managed key would also need kms:GenerateDataKey)
      encryption: kinesis.StreamEncryption.MANAGED,
    };

    this.stream = new kinesis.Stream(this, `${id}Stream`, {
      // fixed props
      ...fixedProps,
      // custom props
      ...customProps,
    });

    // the L2 has no record size prop, so we set it on the L1
    (this.stream.node.defaultChild as kinesis.CfnStream).maxRecordSizeInKiB =
      maxRecordSizeInKiB;
  }
}
