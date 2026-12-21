type ConfigSchema = {
  stage: string;
  clusterEndpoint: string;
  clusterUser: string;
  tableName: string;
  eventBusName: string;
  eventSource: string;
  region: string;
};

const schema: Record<keyof ConfigSchema, { env: string; default: string }> = {
  stage: { env: 'STAGE', default: 'local' },
  // <cluster-id>.dsql.<region>.on.aws
  clusterEndpoint: { env: 'CLUSTER_ENDPOINT', default: '' },
  // the database role we connect as (never admin, outside the migration function)
  clusterUser: { env: 'CLUSTER_USER', default: 'orders_app' },
  tableName: { env: 'TABLE_NAME', default: '' },
  eventBusName: { env: 'EVENT_BUS_NAME', default: '' },
  // the source on every event we put on the bus
  eventSource: { env: 'EVENT_SOURCE', default: 'gilmore-bikes.orders' },
  // lambda sets AWS_REGION for us
  region: { env: 'AWS_REGION', default: 'eu-west-1' },
};

const loaded: ConfigSchema = Object.entries(schema).reduce(
  (acc, [key, { env, default: def }]) => {
    acc[key as keyof ConfigSchema] = process.env[env] ?? def;
    return acc;
  },
  {} as ConfigSchema,
);

class Config {
  private values: ConfigSchema;
  constructor(values: ConfigSchema) {
    this.values = values;
  }
  get<K extends keyof ConfigSchema>(key: K): ConfigSchema[K] {
    if (!(key in this.values)) {
      throw new Error(`Unknown config key: ${String(key)}`);
    }
    return this.values[key];
  }
}

export const config = new Config(loaded);
