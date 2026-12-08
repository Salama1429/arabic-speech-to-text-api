// Node.js 20+. Arabic speech to text with your FasihTTS API key. Run only on your server.
// Each NEW upload holds paid audio minutes; see README.md.
//   FASIHTTS_API_KEY=... FASIHTTS_REQUEST_ID=$(node -e "console.log(crypto.randomUUID())") \
//     node node/speech-to-text.mjs recording.mp3 transcript.txt
// To resume polling after /start was accepted: FASIHTTS_JOB_ID=... node node/speech-to-text.mjs - transcript.txt
import { readFile, writeFile } from 'node:fs/promises';

const base = 'https://api.fasihtts.com/v1/stt/account';
const apiKey = process.env.FASIHTTS_API_KEY;
const requestId = process.env.FASIHTTS_REQUEST_ID;
const resumeJobId = process.env.FASIHTTS_JOB_ID;
const [inputFile, outputFile = 'transcript.txt'] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (!apiKey || !resumeJobId && (!inputFile || !uuid.test(requestId ?? ''))) {
  throw Error('Set FASIHTTS_API_KEY and a saved UUID in FASIHTTS_REQUEST_ID, then run: node node/speech-to-text.mjs recording.mp3 transcript.txt. To resume, set FASIHTTS_JOB_ID.');
}

async function call(path, init = {}, timeoutMs = 30000) {
  const response = await fetch(`${base}${path}`, {
    ...init, headers: { 'x-api-key': apiKey, ...init.headers }, signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(`${path}: HTTP ${response.status} ${body.error ?? ''}`.trim()
    + '. Keep the same request ID and job ID; do not upload again with a new ID.');
  return body;
}

let jobId = resumeJobId;
if (!jobId) {
  console.log('Request ID (keep for unchanged retries):', requestId);
  // 1. Upload raw MP3 bytes. Retrying the same bytes with the same request ID returns the same job.
  const upload = await call('/source', {
    method: 'POST', body: await readFile(inputFile),
    headers: { 'Content-Type': 'audio/mpeg', 'Idempotency-Key': requestId },
  }, 90000);
  jobId = upload.jobId;
  // 2. Accept the quote. A job ID from /source does not mean /start was accepted.
  const startBody = JSON.stringify({ jobId, requestKey: upload.requestKey, quoteFingerprint: upload.creditQuote.fingerprint });
  try {
    await call('/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: startBody,
    });
  } catch (error) {
    console.error('If /start was interrupted, retry POST /start with this exact JSON before quote expiry:', startBody);
    console.error('Do not switch to polling-only mode until /start is accepted.');
    throw error;
  }
  console.log('Job ID (safe to resume polling):', jobId, '· reserved seconds:', upload.creditQuote?.reservedUnits);
}

// 3. Poll the same job every 3 seconds for up to 5 minutes.
for (let attempt = 0; attempt < 100; attempt++) {
  const result = await call(`/jobs/${jobId}/result`);
  if (['queued', 'processing'].includes(result.status)) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    continue;
  }
  if (result.status === 'ready') {
    await writeFile(outputFile, result.reviewedTranscript || result.rawTranscript, 'utf8');
    console.log(`Saved ${outputFile}. Charged ${result.credit.chargedUnits} seconds.`);
    process.exit(0);
  }
  // failed, no_speech and outcome_uncertain are final and release the held minutes.
  throw Error(`Job ${jobId} ended as ${result.status}${result.errorCode ? ` (${result.errorCode})` : ''}. Your minutes were released.`);
}
throw Error(`Job ${jobId} is still pending. Poll it later with FASIHTTS_JOB_ID; do not upload again.`);
