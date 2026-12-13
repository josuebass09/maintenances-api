# Cars Maintenance API

[![CI](https://github.com/josuebass09/maintenances-api/actions/workflows/ci.yml/badge.svg)](https://github.com/josuebass09/maintenances-api/actions/workflows/ci.yml)
![AWS CDK](https://img.shields.io/badge/AWS_CDK-v2-FF9900?logo=amazonaws&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE.md)

A serverless REST API on AWS for tracking car maintenance, with a daily job that emails owners before a service is due. Everything is infrastructure as code with AWS CDK, and the whole system runs locally on an AWS emulator, so you can deploy and test it without an AWS account.

- **6 CDK stacks**: Cognito auth, three REST APIs (15 Lambda handlers, 3 DynamoDB tables), and an EventBridge → Lambda → SES reminder pipeline
- **Tested at three levels**: unit tests for handlers and the data layer, CDK assertion tests on the synthesized templates, and an end-to-end smoke test against the deployed stacks
- **CI on every PR**: lint, typecheck, tests and `cdk synth`, then a full deploy to the [Floci](https://github.com/floci-io/floci) emulator and the end-to-end run

## Architecture

```
                 ┌──────────────┐   ┌──────────────────┐   ┌─────────────────┐
  client ──JWT──▶│ API Gateway  │──▶│ Lambda (Node 22) │──▶│ DynamoDB        │
                 │ + Cognito    │   │ CRUD handlers    │   │ cars, owners,   │
                 │   authorizer │   │ zod validation   │   │ maintenances    │
                 └──────────────┘   └──────────────────┘   └────────┬────────┘
                                                                    │ scan
                 ┌──────────────┐   ┌──────────────────┐            │
                 │ EventBridge  │──▶│ sendReminders    │◀───────────┘
                 │ 09:00 UTC    │   │ Lambda           │──▶ Amazon SES ──▶ owner inbox
                 └──────────────┘   └──────────────────┘
```

| Stack | Resources |
|-------|-----------|
| `AuthStack` | Cognito user pool (email sign-in, password policy, retained on delete) + app client |
| `CarsStack` | `cars` table (key: `licensePlate`) + REST API + 5 Lambdas |
| `CarOwnersStack` | `carOwners` table (key: `id`) + REST API + 5 Lambdas |
| `MaintenancesStack` | `maintenances` table (key: `name`) + REST API + 5 Lambdas |
| `NotificationsStack` | Daily EventBridge rule + `sendReminders` Lambda + SES policy scoped to the sender address |

## Design decisions

- **Pay-per-request everything.** Lambda, on-demand DynamoDB and API Gateway cost nothing at idle; the low-traffic estimate below is ~$0/month. The API Gateway cache cluster was removed because it bills hourly even with no traffic.
- **One stack per bounded context.** Each API owns its table and handlers, so a change to cars deploys and rolls back independently of maintenances.
- **Validation at the edge of each handler.** Request bodies are parsed with [zod](https://zod.dev) schemas; invalid input returns `400` with field-level messages before touching DynamoDB.
- **Reminders are data-driven.** Each owner chooses their windows (`daysBeforeReminder`, default 30/7/1/0 days) and gets one overdue nudge 7 days after the due date. A failure on one record is logged and counted without stopping the rest of the run.
- **Least privilege.** The reminder Lambda gets read-only access to the three tables and may send email only as the configured sender (`ses:FromAddress` condition).
- **Infrastructure is tested like code.** CDK assertion tests fail the build if a method loses its Cognito authorizer, a table switches to provisioned billing, or the paid cache comes back.

## Run it locally (no AWS account needed)

Requires Docker, Node.js 22+ and the AWS CLI.

```bash
npm ci
npm run local:up       # start Floci (local AWS emulator) on :4566
npm run local:deploy   # cdk bootstrap + deploy all 6 stacks to the emulator
npm run local:smoke    # 18 end-to-end checks through API Gateway, Lambda, DynamoDB and SES
npm run local:down
```

The smoke test creates an owner, a car and maintenance records, checks validation errors, triggers the reminder Lambda and confirms the email was sent through SES, then cleans up. Emails sent locally can be inspected at `http://localhost:4566/_aws/ses`.

> Floci's CloudFormation support stubs Cognito, so the authorizer is not enforced locally. On AWS every endpoint requires a valid JWT (covered by the infrastructure tests).

## Deploy to AWS

```bash
cp .env.example .env    # set STAGE_NAME and a SES-verified SES_FROM_EMAIL
npx cdk bootstrap       # first time per account/region
npx cdk deploy --all
```

Verify the sender address in SES first; new SES accounts are in sandbox mode and can only send to verified recipients.

## Testing

| Level | What it covers | Command |
|-------|----------------|---------|
| Unit | DynamoDB service layer, reminder windows, email content | `npm test` |
| Infrastructure | Synthesized CloudFormation: auth on every method, billing mode, runtimes, schedule, IAM | `npm test` |
| End to end | Deployed stacks on the local emulator | `npm run local:smoke` |

## API

All endpoints require a Cognito JWT in the `Authorization` header.

| Resource | Endpoints |
|----------|-----------|
| Car owners | `GET /owners` · `GET /owners/{id}` · `POST /owners` · `PUT /owners/{id}` · `DELETE /owners/{id}` |
| Cars | `GET /cars?ownerId=` · `GET /cars/{licensePlate}` · `POST /cars` · `PUT /cars/{licensePlate}` · `DELETE /cars/{licensePlate}` |
| Maintenances | `GET /maintenances?ownerId=&carId=` · `GET /maintenance/{name}` · `POST /maintenance` · `PUT /maintenance/{name}` · `DELETE /maintenance/{name}` |

<details>
<summary>Request bodies</summary>

**POST /owners**
```json
{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@example.com",
  "phone": "+1234567890",
  "notificationPreferences": { "emailEnabled": true, "daysBeforeReminder": [30, 7, 1, 0] }
}
```

**POST /cars**
```json
{
  "vin": "1HGBH41JXMN109186",
  "make": "Honda",
  "model": "Civic",
  "year": 2022,
  "color": "Blue",
  "licensePlate": "ABC-1234",
  "fuel": "gasoline",
  "transmission": "automatic",
  "odometer": 15000,
  "ownerId": "<owner-id>"
}
```

**POST /maintenance** (`nextMaintenance` is computed from `intervalMonths`, default 6)
```json
{
  "name": "Oil Change",
  "type": "engine",
  "product": "Mobil 1 5W-30",
  "odometer": 15000,
  "carId": "ABC-1234",
  "ownerId": "<owner-id>",
  "intervalMonths": 6
}
```
</details>

## Project structure

```
bin/maintenances-api.ts        CDK app entry point
lib/
  maintenances-api-stack.ts    wires the stacks together
  stacks/                      Auth, Cars, CarOwners, Maintenances, Notifications
  lambdas/                     one folder per handler (bundled with esbuild)
  services/dynamo.ts           typed DynamoDB helpers
  utils/                       zod schemas, HTTP helpers, email template
  models/                      domain types
test/
  services/  lambdas/          unit tests
  infra/                       CDK assertion tests
scripts/                       local deploy + end-to-end smoke test
docker-compose.yml             Floci emulator
```

## Cost estimate (low traffic)

| Service | Free tier | Est. cost |
|---------|-----------|-----------|
| Lambda | 1M requests/month | $0 |
| DynamoDB (on demand) | 25 GB storage | $0 |
| API Gateway | 1M calls/month (first 12 months) | $0 |
| SES | 3K emails/month (first 12 months) | $0 |
| Cognito | 10K MAU | $0 |
| EventBridge | scheduled rules | $0 |

## License

[MIT](LICENSE.md)
