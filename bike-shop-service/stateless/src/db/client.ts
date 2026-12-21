import { drizzle } from '@aws/aurora-dsql-drizzle';

import { config } from '@config';
import * as schema from './schema';

export type BikeShopDb = ReturnType<typeof createDsqlDb>;

/**
 * Builds the drizzle database for aurora dsql.
 *
 * The aws adapter rides on drizzle-orm/node-postgres, with the aurora dsql connector as
 * the pool: it signs an iam authentication token for the database role we connect as,
 * and handles tls. There is no password anywhere, and no secret to rotate.
 *
 * `user` is required by the adapter (there is no default), so a connection never lands
 * on `admin` by omission. Our functions connect as `orders_app`, which only has the
 * privileges it needs, and only the migration function connects as `admin`.
 */
export function createDsqlDb(user: string = config.get('clusterUser')) {
  return drizzle({
    connection: {
      host: config.get('clusterEndpoint'),
      region: config.get('region'),
      user,
      application_name: 'gilmore-bikes',
      // our tables live in public, which admin creates and grants on, table by table
      options: '-c search_path=public',
    },
    schema,
  });
}
