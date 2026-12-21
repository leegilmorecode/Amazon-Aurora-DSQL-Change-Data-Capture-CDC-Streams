import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodeLambda from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';

import { Construct } from 'constructs';

interface LambdaFunctionProps extends Pick<
  nodeLambda.NodejsFunctionProps,
  'functionName' | 'entry' | 'environment' | 'memorySize' | 'description'
> {
  /**
   * The path to the TypeScript entry file of the handler
   */
  entry: string;
  /**
   * The name of the function
   */
  functionName: string;
  /**
   * The removal policy for the log group
   */
  removalPolicy: cdk.RemovalPolicy;
  /**
   * The function timeout
   */
  timeout?: cdk.Duration;
  /**
   * Folders to copy next to the bundled handler (i.e. the committed drizzle migrations,
   * which are read from disk at runtime rather than imported)
   */
  assetFolders?: { source: string; destination: string }[];
}

type FixedLambdaFunctionProps = Omit<
  nodeLambda.NodejsFunctionProps,
  | 'functionName'
  | 'entry'
  | 'environment'
  | 'memorySize'
  | 'description'
  | 'timeout'
>;

// esbuild only bundles what the handler imports, so anything read from disk at runtime is
// copied in after bundling (the commands run on the same machine as the cdk synth)
const copyAssetFolders = (
  assetFolders: { source: string; destination: string }[],
): nodeLambda.ICommandHooks => ({
  beforeBundling: () => [],
  beforeInstall: () => [],
  afterBundling: (_inputDir: string, outputDir: string) =>
    assetFolders.map(
      ({ source, destination }) =>
        `mkdir -p ${outputDir}/${destination} && cp -r ${source}/. ${outputDir}/${destination}`,
    ),
});

export class LambdaFunction extends Construct {
  public readonly function: nodeLambda.NodejsFunction;
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: LambdaFunctionProps) {
    super(scope, id);

    const {
      removalPolicy,
      environment,
      timeout,
      assetFolders,
      ...customProps
    } = props;

    this.logGroup = new logs.LogGroup(this, `${id}LogGroup`, {
      logGroupName: `/aws/lambda/${props.functionName}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy,
    });

    // these are our fixed props as an example only
    const fixedProps: FixedLambdaFunctionProps = {
      // pin the runtime so a cdk upgrade doesn't silently move us to a new node version
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'handler',
      tracing: lambda.Tracing.ACTIVE,
      logGroup: this.logGroup,
      // we bundle the handler with esbuild at synth time into a single minified file
      bundling: {
        // bundle every dependency, rather than relying on the runtime. by default cdk leaves
        // out @aws-sdk/* and @smithy/* (the sdkV3ExcludeSmithyPackages feature flag), but
        // the powertools tracer (aws-xray-sdk-core) needs its own @smithy package version,
        // which the runtime doesn't have. this also pins the aws sdk to our lockfile
        externalModules: [],
        minify: true,
        sourceMap: true,
        sourcesContent: false,
        target: 'node24',
        ...(assetFolders && { commandHooks: copyAssetFolders(assetFolders) }),
      },
    };

    this.function = new nodeLambda.NodejsFunction(this, `${id}Function`, {
      // fixed props
      ...fixedProps,
      // custom props
      ...customProps,
      timeout: timeout ?? cdk.Duration.seconds(10),
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
        ...environment,
      },
    });
  }
}
