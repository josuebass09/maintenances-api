#!/usr/bin/env bash
# Bootstrap and deploy every stack to the local AWS emulator started with `npm run local:up`.
set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_ENDPOINT_URL="${AWS_ENDPOINT_URL:-http://localhost:4566}"
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test
export AWS_DEFAULT_REGION=us-east-1 AWS_REGION=us-east-1
export CDK_DEFAULT_ACCOUNT=000000000000 CDK_DEFAULT_REGION=us-east-1
export STAGE_NAME="${STAGE_NAME:-local}" SES_FROM_EMAIL="${SES_FROM_EMAIL:-noreply@example.com}"

curl -sf "$AWS_ENDPOINT_URL/_localstack/health" >/dev/null || { echo "Emulator not reachable at $AWS_ENDPOINT_URL. Run: npm run local:up"; exit 1; }

npx cdk bootstrap "aws://$CDK_DEFAULT_ACCOUNT/$CDK_DEFAULT_REGION"
npx cdk deploy --all --require-approval never
