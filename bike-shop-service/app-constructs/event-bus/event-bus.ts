import type * as cdk from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';

import { Construct } from 'constructs';

interface EventBusProps extends Pick<
  events.EventBusProps,
  'eventBusName' | 'description'
> {
  /**
   * The event bus name
   */
  eventBusName: string;
  /**
   * The removal policy for the event bus
   */
  removalPolicy: cdk.RemovalPolicy;
}

/**
 * The custom event bus our business events are published to.
 */
export class EventBus extends Construct {
  public readonly eventBus: events.EventBus;

  constructor(scope: Construct, id: string, props: EventBusProps) {
    super(scope, id);

    const { removalPolicy, ...customProps } = props;

    this.eventBus = new events.EventBus(this, `${id}EventBus`, {
      ...customProps,
    });

    this.eventBus.applyRemovalPolicy(removalPolicy);
  }
}
