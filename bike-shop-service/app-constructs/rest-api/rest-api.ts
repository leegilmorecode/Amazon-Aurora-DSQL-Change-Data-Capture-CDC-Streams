import * as apigateway from 'aws-cdk-lib/aws-apigateway';

import { Construct } from 'constructs';

interface RestApiProps extends Pick<
  apigateway.RestApiProps,
  'restApiName' | 'description'
> {
  /**
   * The name of the api
   */
  restApiName: string;
  /**
   * How many requests per second the api allows (steady state)
   */
  throttlingRateLimit: number;
  /**
   * How many requests the api allows in a burst
   */
  throttlingBurstLimit: number;
}

/**
 * The rest api our customers place orders through. It is throttled, as every request
 * writes a transaction to aurora dsql.
 */
export class RestApi extends Construct {
  public readonly api: apigateway.RestApi;

  constructor(scope: Construct, id: string, props: RestApiProps) {
    super(scope, id);

    const { throttlingRateLimit, throttlingBurstLimit, ...customProps } = props;

    this.api = new apigateway.RestApi(this, `${id}Api`, {
      ...customProps,
      deployOptions: {
        throttlingRateLimit,
        throttlingBurstLimit,
        // so we can see the latency of a create order call next to the function's own logs
        metricsEnabled: true,
      },
    });
  }
}
