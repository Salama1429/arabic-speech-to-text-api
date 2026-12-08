"""Python 3, standard library only. See README.md; new requests use paid quota."""
import json
import os
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

BASE = 'https://api.fasihtts.com'
api_key = os.environ.get('FASIHTTS_API_KEY')
resume_job_id = os.environ.get('FASIHTTS_JOB_ID')
request_id = os.environ.get('FASIHTTS_REQUEST_ID', '')
if not api_key or not resume_job_id and (len(sys.argv) < 2 or not request_id.strip() or len(request_id) > 128):
    raise SystemExit('Set FASIHTTS_API_KEY and a saved FASIHTTS_REQUEST_ID, then run: python3 python/text_to_speech.py script.txt speech.mp3. To resume, set FASIHTTS_JOB_ID.')
if not resume_job_id:
    print('Request ID (keep for unchanged retries):', request_id)

def post(endpoint, body, extra=None):
    headers = {'Content-Type': 'application/json', 'x-api-key': api_key}
    headers.update(extra or {})
    req = Request(BASE + '/' + endpoint, data=json.dumps(body).encode('utf-8'), headers=headers, method='POST')
    try:
        with urlopen(req, timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        raise RuntimeError('{}: HTTP {}. Keep the request ID for retries of unchanged input.'.format(endpoint, error.code)) from None

job_id = resume_job_id or post('generate-tts-v2', {
    'text': Path(sys.argv[1]).read_text(encoding='utf-8'),
    'voice': os.environ.get('FASIHTTS_VOICE', 'ar-msa-formal-male-2'),
    'dialect': os.environ.get('FASIHTTS_DIALECT', 'ar-msa'),
}, {'Idempotency-Key': request_id})['jobId']
print('Job ID:', job_id)
for attempt in range(150):
    time.sleep(2)
    job = post('get-long-tts-job', {'id': job_id})['job']
    if job['status'] == 'failed':
        raise RuntimeError('Generation failed. Review the job before submitting another generation.')
    if job['status'] in ('queued', 'processing'):
        continue
    if job['status'] != 'completed':
        raise RuntimeError('Unknown job status; stop and inspect the saved job.')
    if job.get('audioExpired') or not job.get('audio_url'):
        raise RuntimeError('Audio expired or unavailable; polling cannot restore expired content. Do not automatically create another paid job.')
    # Signed downloads carry no API key. Fetch a fresh link only while audio is retained.
    try:
        with urlopen(job['audio_url'], timeout=60) as response:
            Path(sys.argv[2] if len(sys.argv) > 2 else 'speech.mp3').write_bytes(response.read())
    except HTTPError as error:
        raise RuntimeError('Audio download: HTTP {}. Poll the same job for availability; do not create a new generation.'.format(error.code)) from None
    print('Audio saved.')
    break
else:
    raise RuntimeError('Job {} still pending. Poll it later; do not create a new generation.'.format(job_id))
