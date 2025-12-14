#!/usr/bin/env bash
# Usage: ./resend-email.sh https://<project>.functions.supabase.co <log-id>
BASE_URL=${1:-}
LOG_ID=${2:-}
if [ -z "$BASE_URL" ] || [ -z "$LOG_ID" ]; then
  echo "Usage: $0 <FUNCTION_BASE_URL> <LOG_ID>"
  exit 1
fi

curl -X POST "$BASE_URL/resend-email" \
  -H "Content-Type: application/json" \
  -d "{\"id\":\"$LOG_ID\"}"
