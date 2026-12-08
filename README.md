# Arabic Speech to Text API and Arabic Text to Speech API with dialect support (FasihTTS)

Working code examples for the [FasihTTS](https://www.fasihtts.com/en/developers) Arabic speech API, in **Python, Node.js and cURL**:

- **Arabic speech to text (STT / transcription)**: upload an MP3 and get back the transcript. It handles Modern Standard Arabic (Fusha) and spoken dialects such as Egyptian, Saudi, Gulf, Levantine, Iraqi and Moroccan Darija, and writes them verbatim, as spoken, without translating them into MSA.
- **Arabic text to speech (TTS)**: send Arabic text and get an MP3. You can choose from 24 HD voices (12 male, 12 female), and every voice speaks all 16 Arabic dialects.

One API key and one balance of audio minutes covers both.

[API docs](https://www.fasihtts.com/en/api-docs) · [OpenAPI spec](https://www.fasihtts.com/openapi.json) · [Pricing](https://www.fasihtts.com/en/pricing) · [Try it free in the browser](https://www.fasihtts.com/en/text-to-speech) · [العربية](#بالعربية)

---

## Quick start: Arabic speech to text

```bash
export FASIHTTS_API_KEY="your key from https://www.fasihtts.com/en/dashboard"
export FASIHTTS_REQUEST_ID=$(python3 -c "import uuid; print(uuid.uuid4())")

python3 python/speech_to_text.py recording.mp3 transcript.txt   # Python 3, standard library only
node node/speech-to-text.mjs recording.mp3 transcript.txt       # Node.js 20+
./curl/speech-to-text.sh recording.mp3                          # curl + jq
```

The API takes three calls:

```bash
# 1. Upload raw MP3 bytes and get a quote in audio minutes
curl https://api.fasihtts.com/v1/stt/account/source \
  -H "x-api-key: $FASIHTTS_API_KEY" \
  -H "Idempotency-Key: $FASIHTTS_REQUEST_ID" \
  -H "Content-Type: audio/mpeg" \
  --data-binary @recording.mp3
# -> {"jobId":"...","requestKey":"...","creditQuote":{"fingerprint":"..."}}

# 2. Accept the quote and start the job
curl https://api.fasihtts.com/v1/stt/account/start \
  -H "x-api-key: $FASIHTTS_API_KEY" -H "Content-Type: application/json" \
  -d '{"jobId":"JOB_ID","requestKey":"REQUEST_KEY","quoteFingerprint":"FINGERPRINT"}'

# 3. Poll every 3 to 5 seconds until status is "ready"
curl https://api.fasihtts.com/v1/stt/account/jobs/JOB_ID/result -H "x-api-key: $FASIHTTS_API_KEY"
# -> {"status":"ready","reviewedTranscript":"...","rawTranscript":"..."}
```

| | Speech to text |
|---|---|
| Input | MP3, uploaded as raw bytes (`Content-Type: audio/mpeg`) |
| Max length | 2 minutes and 5 MiB per job (split longer recordings) |
| Dialects | MSA and spoken dialects. There is no dialect parameter: speech is written as it was said |
| Billing | The length of your recording, rounded up once to a whole second. Failed jobs are not charged |
| Status values | `queued`, `processing`, `ready`, `no_speech`, `failed`, `outcome_uncertain` |
| Free test | 5 free samples of up to 30 seconds in the [web app](https://www.fasihtts.com/en/transcribe), with a free verified account and no card |

## Quick start: Arabic text to speech

```bash
echo "مرحبًا بكم في فصيح" > script.txt
python3 python/text_to_speech.py script.txt speech.mp3
node node/text-to-speech.mjs script.txt speech.mp3
./curl/text-to-speech.sh "السعر ١٢٥٠ جنيهًا" ar-eg-cairo-male-2 ar-eg-cairo price.mp3
```

```bash
# 1. Submit (HTTP 202 means the job is queued, not finished)
curl https://api.fasihtts.com/generate-tts-v2 \
  -H "x-api-key: $FASIHTTS_API_KEY" \
  -H "Idempotency-Key: $FASIHTTS_REQUEST_ID" \
  -H "Content-Type: application/json" \
  -d '{"text":"أهلًا، طلبك جاهز للاستلام.","voice":"ar-eg-cairo-female-2","dialect":"ar-eg-cairo"}'
# -> {"jobId":"...","status":"queued"}

# 2. Poll, then download job.audio_url (a signed MP3 link; do not send your API key to it)
curl https://api.fasihtts.com/get-long-tts-job \
  -H "x-api-key: $FASIHTTS_API_KEY" -H "Content-Type: application/json" \
  -d '{"id":"JOB_ID"}'
```

Use `GET https://api.fasihtts.com/v1/voices` (no key needed) to list voice IDs, and `GET /v1/dialects` to list dialect IDs.

### Supported Arabic dialects

| Dialect ID | Dialect | بالعربية |
|---|---|---|
| `ar-msa` | Modern Standard Arabic (Fusha) | العربية الفصحى |
| `ar-sa-najdi` | Saudi Najdi (Riyadh, Qassim) | سعودي نجدي |
| `ar-sa-hijazi` | Saudi Hijazi (Jeddah, Mecca) | سعودي حجازي |
| `ar-gulf` | General Gulf Arabic | خليجي عام |
| `ar-ae` | Emirati | إماراتي |
| `ar-kw` | Kuwaiti | كويتي |
| `ar-qa` | Qatari | قطري |
| `ar-bh` | Bahraini | بحريني |
| `ar-om` | Omani | عماني |
| `ar-iq` | Iraqi | عراقي |
| `ar-eg-cairo` | Egyptian (Cairene) | مصري قاهري |
| `ar-sd` | Sudanese | سوداني |
| `ar-levant` | Levantine (Syrian, Lebanese, Jordanian, Palestinian) | شامي |
| `ar-ma` | Moroccan Darija | الدارجة المغربية |
| `ar-dz` | Algerian | جزائري |
| `ar-tn` | Tunisian | تونسي |

TTS reads the text you send and does not translate it, so write the script in the dialect you want to hear.

## Pricing

The API is included with every paid FasihTTS option. The same audio minutes pay for both speech to text and text to speech.

| Option | Price | Audio minutes |
|---|---|---|
| Basic | $9.99 / month | 60 per month |
| Pro | $29.99 / month | 200 per month |
| Project Pack | $19 one time, no subscription | 100, valid 12 months |

See the current prices at [fasihtts.com/en/pricing](https://www.fasihtts.com/en/pricing).

## Safe retries (important)

Every new request uses paid minutes, so the examples are written so that a retry never pays twice:

- Generate a UUID **before** the first attempt and send it as `Idempotency-Key`. To retry the same request, reuse the same key with the same payload.
- After a timeout where you already have a job ID, set `FASIHTTS_JOB_ID` and run the same command again. It resumes polling instead of submitting again.
- `409 idempotency_conflict` means you reused a key with a different payload. `403 quota_exceeded` and `402` mean your balance is too low.
- Keep your API key on the server. Never put it in browser or mobile app code.

## FAQ

**Which Arabic speech to text API supports dialects?**
FasihTTS speech to text accepts Modern Standard Arabic and spoken dialects (Egyptian, Saudi, Gulf, Levantine, Iraqi, Moroccan and more) without a dialect setting. It writes the words verbatim as spoken. Accuracy depends on audio quality and accent, so test a recording in your dialect first.

**Is there a free Arabic speech to text API?**
API calls need a paid option, starting with the $19 one-time Project Pack. To test quality for free, use the 5 free samples in the [web app](https://www.fasihtts.com/en/transcribe).

**Can I use it from n8n, Make or Zapier?**
Yes. Use generic HTTP request steps with the same three calls. [The recipe is in the API docs](https://www.fasihtts.com/en/api-docs).

**How does it compare with ElevenLabs, Lahajati, Darijat or SpeechGen?**
See the [Arabic TTS and STT API comparison](https://www.fasihtts.com/en/compare/arabic-speech-api-comparison).

---

## بالعربية

أمثلة جاهزة لواجهة **فصيح** البرمجية لتحويل الصوت العربي إلى نص وتحويل النص العربي إلى صوت، بلغات Python وNode.js وcURL.

- **تحويل الصوت إلى نص (تفريغ)**: ارفع ملف MP3 لتحصل على النص. يدعم الفصحى واللهجات المحكية مثل المصرية والسعودية والخليجية والشامية والعراقية والدارجة المغربية، ويكتبها كما قيلت دون ترجمتها إلى الفصحى.
- **تحويل النص إلى صوت**: ٢٤ صوتًا بجودة HD (١٢ رجل و١٢ امرأة)، وكل صوت يتكلم اللهجات العربية الـ١٦ كلها، والناتج ملف MP3.
- مفتاح API واحد ورصيد دقائق واحد للخدمتين. الأسعار من ٩٫٩٩ دولار شهريًا، أو باقة المشروع بـ١٩ دولارًا مرة واحدة دون اشتراك.

[التوثيق](https://www.fasihtts.com/ar/api-docs) · [الأسعار](https://www.fasihtts.com/ar/pricing) · [جرّب مجانًا](https://www.fasihtts.com/ar/text-to-speech) · [تحويل الصوت إلى نص](https://www.fasihtts.com/ar/transcribe)

---

## License

The example code is MIT licensed. Use of the API is subject to the [FasihTTS terms](https://www.fasihtts.com/en/terms).
