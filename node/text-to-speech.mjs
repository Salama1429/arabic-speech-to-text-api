// Node.js 20+. See README.md. Run only on your server; each NEW request uses quota.
import { readFile, writeFile } from 'node:fs/promises';
const base = 'https://api.fasihtts.com';
const apiKey = process.env.FASIHTTS_API_KEY;
const [inputFile, outputFile = 'speech.mp3'] = process.argv.slice(2);
const resumeJobId = process.env.FASIHTTS_JOB_ID;
const requestId = process.env.FASIHTTS_REQUEST_ID;
if (!apiKey || !resumeJobId && (!inputFile || !requestId?.trim() || requestId.length > 128)) {
  throw Error('Set FASIHTTS_API_KEY and a saved FASIHTTS_REQUEST_ID, then run: node node/text-to-speech.mjs script.txt speech.mp3. To resume, set FASIHTTS_JOB_ID.');
}
if (!resumeJobId) console.log('Request ID (keep for unchanged retries):', requestId);
async function post(endpoint, body, extra = {}) {
  const response = await fetch(`${base}/${endpoint}`, {
    method: 'POST', headers: {'Content-Type':'application/json','x-api-key':apiKey,...extra},
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error(`${endpoint}: HTTP ${response.status}. Keep the same request ID when retrying unchanged input.`);
  return response.json();
}
const jobId = resumeJobId || (await post('generate-tts-v2', {
  text: await readFile(inputFile, 'utf8'), voice: process.env.FASIHTTS_VOICE || 'ar-msa-formal-male-2',
  dialect: process.env.FASIHTTS_DIALECT || 'ar-msa',
}, {'Idempotency-Key':requestId})).jobId;
if (!jobId) throw Error('Response is missing jobId');
console.log('Job ID:', jobId);
let complete = false;
for (let attempt = 0; attempt < 150; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 2000));
  const {job} = await post('get-long-tts-job', {id:jobId});
  if (job.status === 'failed') throw Error('Generation failed. Review the job before submitting another generation.');
  if (['queued', 'processing'].includes(job.status)) continue;
  if (job.status !== 'completed') throw Error('Unknown job status; stop and inspect the saved job.');
  if (job.audioExpired || !job.audio_url) throw Error('Audio expired or unavailable; polling cannot restore expired content. Do not automatically create another paid job.');
  const response = await fetch(job.audio_url, {signal:AbortSignal.timeout(60000)});
  if (!response.ok) throw Error(`Audio download: HTTP ${response.status}. Poll this job again for a fresh download link.`);
  await writeFile(outputFile, Buffer.from(await response.arrayBuffer()));
  console.log('Saved:', outputFile); complete = true; break;
}
if (!complete) throw Error(`Job ${jobId} is still pending. Poll it later; do not create a new generation.`);
