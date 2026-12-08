#!/usr/bin/env bash
# Arabic text to speech (MP3) with the FasihTTS API, using only curl and jq.
# Usage: FASIHTTS_API_KEY=... ./curl/text-to-speech.sh "السلام عليكم" ar-eg-cairo-male-2 ar-eg-cairo out.mp3
# Paid API: each new request uses audio minutes from your FasihTTS balance.
set -euo pipefail
: "${FASIHTTS_API_KEY:?Set FASIHTTS_API_KEY (from https://www.fasihtts.com/en/dashboard)}"
TEXT="${1:?Usage: text-to-speech.sh TEXT [VOICE] [DIALECT] [OUT.mp3]}"
VOICE="${2:-ar-msa-formal-male-2}"
DIALECT="${3:-ar-msa}"
OUT="${4:-speech.mp3}"
BASE="https://api.fasihtts.com"
REQUEST_ID="${FASIHTTS_REQUEST_ID:-$(python3 -c 'import uuid; print(uuid.uuid4())')}"
echo "Request ID: $REQUEST_ID" >&2

# 1. Submit the job (HTTP 202 = queued, not finished).
JOB_ID=$(jq -nc --arg t "$TEXT" --arg v "$VOICE" --arg d "$DIALECT" '{text:$t, voice:$v, dialect:$d}' |
  curl -sS --fail-with-body "$BASE/generate-tts-v2" \
    -H "x-api-key: $FASIHTTS_API_KEY" \
    -H "Idempotency-Key: $REQUEST_ID" \
    -H "Content-Type: application/json" \
    --data @- | jq -r .jobId)
echo "Job ID: $JOB_ID" >&2

# 2. Poll the job, then download the MP3 (without sending your API key).
while true; do
  JOB=$(curl -sS --fail-with-body "$BASE/get-long-tts-job" \
    -H "x-api-key: $FASIHTTS_API_KEY" -H "Content-Type: application/json" \
    --data "{\"id\":\"$JOB_ID\"}" | jq .job)
  STATUS=$(echo "$JOB" | jq -r .status)
  case "$STATUS" in
    completed) curl -sS --fail -o "$OUT" "$(echo "$JOB" | jq -r .audio_url)"; echo "Saved $OUT" >&2; exit 0 ;;
    queued|processing) sleep 3 ;;
    *) echo "Job ended with status: $STATUS" >&2; echo "$JOB" >&2; exit 1 ;;
  esac
done
