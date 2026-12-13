import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { MaintenancesApiStack } from '../../lib/maintenances-api-stack';

process.env.STAGE_NAME = 'test';
process.env.SES_FROM_EMAIL = 'noreply@example.com';

// Skip esbuild bundling: these tests assert on the CloudFormation templates only.
const app = new cdk.App({ context: { 'aws:cdk:bundling-stacks': [] } });
const root = new MaintenancesApiStack(app, 'MainProjectStack');
const template = (id: string) => Template.fromStack(root.node.findChild(id) as cdk.Stack);

const apiStacks = ['CarsStack', 'MaintenancesStack', 'CarOwnersStack'];

describe('API stacks', () => {
  it.each(apiStacks)('%s protects every non-OPTIONS method with the Cognito authorizer', (id) => {
    const methods = template(id).findResources('AWS::ApiGateway::Method');
    const protectedMethods = Object.values(methods).filter((m) => m.Properties.HttpMethod !== 'OPTIONS');

    expect(protectedMethods.length).toBeGreaterThan(0);
    for (const method of protectedMethods) {
      expect(method.Properties.AuthorizationType).toBe('COGNITO_USER_POOLS');
    }
  });

  it.each(apiStacks)('%s uses on-demand DynamoDB billing', (id) => {
    template(id).hasResourceProperties('AWS::DynamoDB::Table', { BillingMode: 'PAY_PER_REQUEST' });
  });

  it.each(apiStacks)('%s runs its five CRUD Lambdas on Node.js 22', (id) => {
    const functions = template(id).findResources('AWS::Lambda::Function');
    expect(Object.keys(functions)).toHaveLength(5);
    for (const fn of Object.values(functions)) {
      expect(fn.Properties.Runtime).toBe('nodejs22.x');
    }
  });

  it.each(apiStacks)('%s does not provision a paid API Gateway cache cluster', (id) => {
    const stages = template(id).findResources('AWS::ApiGateway::Stage');
    for (const stage of Object.values(stages)) {
      expect(stage.Properties.CacheClusterEnabled ?? false).toBe(false);
    }
  });
});

describe('AuthStack', () => {
  it('creates a user pool with a password policy that survives stack deletion', () => {
    const auth = template('AuthStack');
    auth.hasResource('AWS::Cognito::UserPool', {
      DeletionPolicy: 'Retain',
      Properties: Match.objectLike({
        Policies: { PasswordPolicy: Match.objectLike({ MinimumLength: 8 }) },
      }),
    });
    auth.resourceCountIs('AWS::Cognito::UserPoolClient', 1);
  });
});

describe('NotificationsStack', () => {
  const notifications = () => template('NotificationsStack');

  it('triggers the reminder Lambda every day at 09:00 UTC', () => {
    notifications().hasResourceProperties('AWS::Events::Rule', {
      ScheduleExpression: 'cron(0 9 * * ? *)',
      State: 'ENABLED',
    });
  });

  it('lets the reminder Lambda send email through SES only as the configured sender', () => {
    notifications().hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['ses:SendEmail']),
            Effect: 'Allow',
            Condition: { StringEquals: { 'ses:FromAddress': 'noreply@example.com' } },
          }),
        ]),
      },
    });
  });
});
