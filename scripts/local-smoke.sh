#!/usr/bin/env bash
# End-to-end smoke test against the stacks deployed to the local AWS emulator (Floci).
# Usage: npm run local:smoke   (after npm run local:up && npm run local:deploy)
set -euo pipefail

ENDPOINT="${AWS_ENDPOINT_URL:-http://localhost:4566}"
STAGE="${STAGE_NAME:-local}"
export AWS_ACCESS_KEY_ID="${AWS_ACCESS_KEY_ID:-test}" AWS_SECRET_ACCESS_KEY="${AWS_SECRET_ACCESS_KEY:-test}" AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"
aws_local() { aws --endpoint-url "$ENDPOINT" "$@"; }

api_url() {
  local id
  id=$(aws_local apigateway get-rest-apis --query "items[?name=='$1'].id | [0]" --output text)
  echo "$ENDPOINT/restapis/$id/$STAGE/_user_request_"
}

PASS=0; FAIL=0
check() { # check <label> <expected-status> <actual-status>
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "  ok   $1 ($3)"; else FAIL=$((FAIL+1)); echo "  FAIL $1 (expected $2, got $3)"; fi
}
call() { # call <method> <url> [json] -> prints body to $BODY_FILE, returns status
  curl -s -o "$BODY_FILE" -w '%{http_code}' -X "$1" "$2" -H 'Content-Type: application/json' ${3:+-d "$3"}
}
json() { python3 -c "import json,sys; print(json.load(open('$BODY_FILE'))$1)"; }

BODY_FILE=$(mktemp); trap 'rm -f "$BODY_FILE"' EXIT
OWNERS=$(api_url CarOwnersAPI); CARS=$(api_url CarsAPI); MAINT=$(api_url 'Maintenances API')
PLATE="SMOKE-$RANDOM"

echo "Car owners"
check "POST /owners" 201 "$(call POST "$OWNERS/owners" '{"firstName":"Ana","lastName":"Mora","email":"ana@example.com","notificationPreferences":{"emailEnabled":true,"daysBeforeReminder":[7]}}')"
OWNER_ID=$(json "['item']['id']")
check "GET /owners/{id}" 200 "$(call GET "$OWNERS/owners/$OWNER_ID")"
check "POST /owners invalid email -> 400" 400 "$(call POST "$OWNERS/owners" '{"firstName":"A","lastName":"B","email":"nope"}')"

echo "Cars"
check "POST /cars" 201 "$(call POST "$CARS/cars" "{\"vin\":\"1HGCM82633A004352\",\"make\":\"Toyota\",\"model\":\"Hilux\",\"year\":2022,\"color\":\"white\",\"licensePlate\":\"$PLATE\",\"fuel\":\"diesel\",\"transmission\":\"manual\",\"odometer\":42000,\"ownerId\":\"$OWNER_ID\"}")"
check "GET /cars/{plate}" 200 "$(call GET "$CARS/cars/$PLATE")"
check "PUT /cars/{plate}" 200 "$(call PUT "$CARS/cars/$PLATE" '{"odometer":45500}')"
check "GET /cars" 200 "$(call GET "$CARS/cars")"
check "POST /cars bad fuel -> 400" 400 "$(call POST "$CARS/cars" '{"licensePlate":"X","fuel":"steam"}')"

echo "Maintenances"
MNAME="oil-$PLATE"
check "POST /maintenance" 201 "$(call POST "$MAINT/maintenance" "{\"name\":\"$MNAME\",\"type\":\"engine\",\"product\":\"5W-30\",\"odometer\":45500,\"carId\":\"$PLATE\",\"ownerId\":\"$OWNER_ID\",\"intervalMonths\":6}")"
check "GET /maintenance/{name}" 200 "$(call GET "$MAINT/maintenance/$MNAME")"
check "GET /maintenances" 200 "$(call GET "$MAINT/maintenances")"

echo "Reminders (EventBridge -> Lambda -> SES)"
aws_local ses verify-email-identity --email-address "${SES_FROM_EMAIL:-noreply@example.com}" >/dev/null
DUE=$(python3 -c 'import datetime; print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=7)).strftime("%Y-%m-%dT12:00:00.000Z"))')
aws_local dynamodb put-item --table-name maintenances --item "{\"name\":{\"S\":\"due-$PLATE\"},\"type\":{\"S\":\"coolant\"},\"product\":{\"S\":\"G12\"},\"odometer\":{\"N\":\"45500\"},\"carId\":{\"S\":\"$PLATE\"},\"ownerId\":{\"S\":\"$OWNER_ID\"},\"intervalMonths\":{\"N\":\"6\"},\"currentMaintenance\":{\"S\":\"$DUE\"},\"nextMaintenance\":{\"S\":\"$DUE\"}}"
aws_local lambda invoke --function-name "sendReminders-$STAGE" "$BODY_FILE" >/dev/null
SENT=$(json "['sentCount']"); ERRORS=$(json "['errorCount']")
check "sendReminders sent >= 1 email" yes "$([ "$SENT" -ge 1 ] && echo yes || echo "no:$SENT")"
check "sendReminders errors" 0 "$ERRORS"

echo "Cleanup"
check "DELETE /maintenance/{name}" 200 "$(call DELETE "$MAINT/maintenance/$MNAME")"
check "DELETE /maintenance due" 200 "$(call DELETE "$MAINT/maintenance/due-$PLATE")"
check "DELETE /cars/{plate}" 200 "$(call DELETE "$CARS/cars/$PLATE")"
check "GET deleted car -> 404" 404 "$(call GET "$CARS/cars/$PLATE")"
check "DELETE /owners/{id}" 200 "$(call DELETE "$OWNERS/owners/$OWNER_ID")"

echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
