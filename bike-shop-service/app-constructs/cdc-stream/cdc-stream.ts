import type * as dsql from '@aws-cdk/aws-dsql-alpha';
import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type * as kinesis from 'aws-cdk-lib/aws-kinesis';

import { Construct } from 'constructs';

interface CdcStreamProps {
  /**
   * The aurora dsql cluster to stream committed changes from
   */
  cluster: dsql.ICluster;
  /**
   * The kinesis data stream aurora dsql delivers the records to. It must be in the same
   * account and region as the cluster
   */
  target: kinesis.IStream;
  /**
   * The removal policy for the cdc stream
   */
  removalPolicy: cdk.RemovalPolicy;
}

/**
 * An Aurora DSQL change data capture stream.
 *
 * Every committed insert, update and delete across every user table in the cluster is
 * delivered to the kinesis stream as json, at least once and in approximate commit order
 * (UNORDERED is the only mode). There is no table or column filter on the stream itself,
 * so consumers filter.
 *
 * CloudFormation has AWS::DSQL::Stream, but aws-cdk-lib 2.279.0 only generates CfnCluster
 * in aws-dsql (there is no CfnStream), and the alpha L2 has nothing for streams either.
 * So we declare it with a raw CfnResource escape hatch, and swap it for the L1 when one
 * lands.
 */
export class CdcStream extends Construct {
  public readonly stream: cdk.CfnResource;
  /**
   * The role aurora dsql assumes to write records to the kinesis stream
   */
  public readonly role: iam.Role;
  public readonly streamArn: string;
  public readonly streamIdentifier: string;

  constructor(scope: Construct, id: string, props: CdcStreamProps) {
    super(scope, id);

    const { cluster, target, removalPolicy } = props;

    const stack = cdk.Stack.of(this);

    // aurora dsql assumes this role to call PutRecords on our stream. the source
    // conditions stop another account's cluster from using it (the confused deputy
    // problem), and the wildcard is needed because the stream id doesn't exist yet
    this.role = new iam.Role(this, `${id}Role`, {
      assumedBy: new iam.ServicePrincipal('dsql.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': stack.account },
          ArnLike: {
            'aws:SourceArn': stack.formatArn({
              service: 'dsql',
              resource: 'cluster',
              resourceName: `${cluster.clusterIdentifier}/stream/*`,
              arnFormat: cdk.ArnFormat.SLASH_RESOURCE_NAME,
            }),
          },
        },
      }),
      description: 'Allows Aurora DSQL to publish cdc records to the stream',
    });

    target.grantWrite(this.role);

    this.stream = new cdk.CfnResource(this, `${id}CdcStream`, {
      type: 'AWS::DSQL::Stream',
      properties: {
        ClusterIdentifier: cluster.clusterIdentifier,
        TargetDefinition: {
          Kinesis: {
            StreamArn: target.streamArn,
            RoleArn: this.role.roleArn,
          },
        },
        // the only values either property accepts today
        Ordering: 'UNORDERED',
        Format: 'JSON',
      },
    });

    // the role's policy must exist before aurora dsql starts writing, or the stream is
    // created and then fails with ROLE_ACCESS_DENIED
    this.stream.node.addDependency(this.role);

    // at synth, cdk validates the template against the cloudformation schema bundled with
    // aws-cdk-lib, which doesn't know AWS::DSQL::Stream yet. we acknowledge just that
    // rule, and only for this resource
    cdk.Validations.of(this.stream).acknowledge({
      id: 'CloudFormation-Validate::F3006',
      reason:
        'The bundled CloudFormation schema predates AWS::DSQL::Stream (there is no L1 for it in aws-cdk-lib 2.279.0)',
    });

    this.stream.applyRemovalPolicy(removalPolicy);

    this.streamArn = this.stream.getAtt('Arn').toString();
    this.streamIdentifier = this.stream.getAtt('StreamIdentifier').toString();
  }
}
