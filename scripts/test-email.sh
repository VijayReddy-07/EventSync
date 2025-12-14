#!/usr/bin/env bash
# Usage: ./test-email.sh https://<project>.functions.supabase.co
BASE_URL=${1:-}
if [ -z "$BASE_URL" ]; then
  echo "Usage: $0 <FUNCTION_BASE_URL>"
  exit 1
fi

curl -X POST "$BASE_URL/send-registration-email" \
  -H "Content-Type: application/json" \
  -d '{"studentEmail":"you@example.com","studentName":"You","eventTitle":"Test Event","eventDate":"2025-12-14","eventLocation":"Online","referenceCode":"TEST-REF-123"}'

curl -X POST "$BASE_URL/send-certificate-email" \
  -H "Content-Type: application/json" \
  -d '{"studentEmail":"you@example.com","studentName":"You","eventTitle":"Test Event","eventDate":"2025-12-14","eventLocation":"Online","certificateCode":"CERT-TEST-123","certificateUrl":"https://example.com/cert.pdf"}'
