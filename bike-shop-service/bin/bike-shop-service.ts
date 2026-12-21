#!/usr/bin/env node

import * as cdk from 'aws-cdk-lib';

import { getEnvironmentConfig } from '../app-config';
import { BikeShopServiceStatefulStack } from '../stateful/stateful';
import { BikeShopServiceStatelessStack } from '../stateless/stateless';
import { getStage } from '../utils';

const stage = getStage(process.env.STAGE as string);
if (!stage) {
  throw new Error('STAGE must be set (i.e. STAGE=develop)');
}

const appConfig = getEnvironmentConfig(stage);

const app = new cdk.App();

const statefulStack = new BikeShopServiceStatefulStack(
  app,
  `BikeShopServiceStatefulStack${stage}`,
  {
    env: appConfig.env,
    stateful: appConfig.stateful,
    shared: appConfig.shared,
    stackName: `gilmore-bikes-service-${stage}-stateful`,
  },
);

new BikeShopServiceStatelessStack(
  app,
  `BikeShopServiceStatelessStack${stage}`,
  {
    env: appConfig.env,
    stateless: appConfig.stateless,
    stateful: appConfig.stateful,
    shared: appConfig.shared,
    cluster: statefulStack.cluster,
    table: statefulStack.table,
    eventBus: statefulStack.eventBus,
    cdcTargetStream: statefulStack.cdcTargetStream,
    stackName: `gilmore-bikes-service-${stage}-stateless`,
  },
);
