import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // resolve the tsconfig path aliases (@shared, @use-cases/* etc.)
    tsconfigPaths: true,
  },
  test: {
    environment: 'node',
    env: {
      // keep the powertools logger, tracer and metrics quiet in unit tests
      POWERTOOLS_LOG_LEVEL: 'SILENT',
      POWERTOOLS_SERVICE_NAME: 'gilmore-bikes-service-test',
      POWERTOOLS_METRICS_NAMESPACE: 'gilmore-bikes-test',
      POWERTOOLS_METRICS_DISABLED: 'true',
      POWERTOOLS_TRACE_ENABLED: 'false',
    },
    include: ['**/*.test.ts'],
    exclude: ['node_modules', 'cdk.out'],
    // the CDK synth test bundles the app with esbuild so give it some headroom
    testTimeout: 30_000,
  },
});
