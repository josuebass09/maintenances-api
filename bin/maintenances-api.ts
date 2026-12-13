#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { MaintenancesApiStack } from '../lib/maintenances-api-stack';

const app = new cdk.App();

// Environment-agnostic: the account and region come from the CLI profile (or the
// local emulator) at deploy time, so the same template deploys anywhere.
new MaintenancesApiStack(app, 'MainProjectStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
});
