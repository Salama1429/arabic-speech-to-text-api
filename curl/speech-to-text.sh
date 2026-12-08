#!/usr/bin/env bash
# Arabic speech to text with the FasihTTS API, using only curl and jq.
# Usage: FASIHTTS_API_KEY=... ./curl/speech-to-text.sh recording.mp3
# Paid API: each new upload uses audio minutes from your FasihTTS balance.
set -euo pipefail
: "${FASIHTTS_API_KEY:?Set FASIHTTS_API_KEY (from https://www.fasihtts.com/en/dashboard)}"
FILE="${1:?Usage: speech-to-text.sh recording.mp3}"
BASE="https://api.fasihtts.com/v1/stt/account"
# Save this ID; reuse it only to retry the SAME upload.
REQUEST_ID="${FASIHTTS_REQUEST_ID:-$(python3 -c 'import uuid; print(uuid.uuid4())')}"
echo "Request ID: $REQUEST_ID" >&2

# 1. Upload raw MP3 bytes (not multipart) and get a minute quote.
UPLOAD=$(curl -sS --fail-with-body "$BASE/source" \
  -H "x-api-key: $FASIHTTS_API_KEY" \
  -H "Idempotency-Key: $REQUEST_ID" \
  -H "Content-Type: audio/mpeg" \
  --data-binary @"$FILE")

# 2. Accept the quote and start the job.
START_BODY=$(echo "$UPLOAD" | jq -c '{jobId, requestKey, quoteFingerprint: .creditQuote.fingerprint}')
JOB_ID=$(echo "$UPLOAD" | jq -r .jobId)
curl -sS --fail-with-body "$BASE/start" \
  -H "x-api-key: $FASIHTTS_API_KEY" \
  -H "Content-Type: application/json" \
  --data "$START_BODY" > /dev/null
echo "Job ID: $JOB_ID" >&2

# 3. Poll until the transcript is ready.
while true; do
  RESULT=$(curl -sS --fail-with-body "$BASE/jobs/$JOB_ID/result" -H "x-api-key: $FASIHTTS_API_KEY")
  STATUS=$(echo "$RESULT" | jq -r .status)
  case "$STATUS" in
    ready) echo "$RESULT" | jq -r '.reviewedTranscript // .rawTranscript'; exit 0 ;;
    queued|processing) sleep 4 ;;
    *) echo "Job ended with status: $STATUS" >&2; echo "$RESULT" >&2; exit 1 ;;
  esac
done
