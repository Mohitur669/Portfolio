---
title: "Postman-Driven Multithreaded Load Testing and 528-Voice Engine Verification"
date: 2026-11-12
tags:
  - Python
  - Testing
  - Performance
  - Automation
summary: "Why unit tests miss HikariCP contention and upstream rate-limit crashes—and how SpeakIT's scripts/speakit-application/ suite drives concurrent Postman load tests and 528-voice verification."
draft: false
---

## The Backstory: What Unit Tests Never Catch

Unit tests prove individual Spring services behave correctly, and `MockMvc` validates controller serialization. Neither one catches what actually breaks in production: HikariCP connection pool exhaustion when 25 users hit endpoints simultaneously, `ConcurrentModificationException` in shared caches, or upstream AI voice providers returning `429 rate_limit_exceeded_error` halfway through a batch job.

At the same time, maintaining a separate k6 or JMeter script for 40+ REST endpoints meant our load tests fell out of date every time we added a route. And testing 528 voices across Amazon Polly, ElevenLabs, and Sarvam AI by hand in a browser was completely impractical. Under `scripts/speakit-application/`, we built three Python tools that turn our Postman collection and live database into an automated verification harness.

## Step 1: Turn the Postman Collection Into a Concurrent Load Test (`api-load-tester.py`)

`scripts/speakit-application/api-load-tester.py` uses `speakit-postman-collection.json` as its single source of truth for endpoints, pairing it with `postman-runner-iteration-data.json` and `Faker` to spin up concurrent virtual users via `ThreadPoolExecutor` (giving each worker thread its own `httpx.Client`).

To avoid burning paid TTS/STT synthesis credits during pure infrastructure load runs, `api-load-tester.py` excludes metered synthesis `POST` endpoints while keeping every `GET` endpoint active:

```python
# scripts/speakit-application/api-load-tester.py
EXCLUDED_SYNTHESIS_ENDPOINTS = {
    ("POST", "/api/tts/synthesize"),
    ("POST", "/api/tts/synthesize-stream"),
    ("POST", "/api/stt/transcribe"),
    ("POST", "/api/stt/transcribe-live"),
    ("POST", "/api/stt/translate"),
}
```

Each virtual user runs realistic multi-step flows—random registration, OTP/password checks, profile and `PNG_1X1_BYTES` avatar uploads, history/audio `GET`s, billing/receipts, system parameters, contact, and admin routes—recording per-request latencies under `_results_lock` and exporting styled multi-sheet `.xlsx` + CSV reports under `reports/speakit-application/api-load-tester/`.

## Step 2: Verify All 528 Voices Within Upstream Rate Limits (`voice-module-tester.py`)

Validating every voice across Amazon Polly, ElevenLabs, and Sarvam AI requires submitting long-form PDF document jobs (`POST /api/tts/jobs/document`), polling each async job until `COMPLETED`, and verifying the resulting Cloudflare R2 CDN audio URL.

Early naive parallel runs crashed immediately against Sarvam AI's Pay-As-You-Go limits (60 requests per minute, strict concurrency of 1). `voice-module-tester.py` solves this with a thread-safe `SarvamRateLimiter` context manager:

```python
# scripts/speakit-application/voice-module-tester.py
class SarvamRateLimiter:
    def __init__(self, min_interval_seconds: float = 1.15):
        self.min_interval = min_interval_seconds
        self.last_end_time = 0.0
        self.lock = threading.Lock()

    def __enter__(self):
        self.lock.acquire()
        now = time.time()
        elapsed = now - self.last_end_time
        if elapsed < self.min_interval:
            time.sleep(self.min_interval - elapsed)
        return self
```

Holding the lock with a `1.15s` minimum interval (~52 req/min) across submission and polling eliminates `429` bursts while Polly and ElevenLabs voices execute concurrently, writing a multi-sheet workbook to `reports/speakit-application/voice-module-tester/voice-module-test.xlsx`.

## Step 3: Seed and Clean Up Test Users Without `psql` (`manage-users.py`)

Both suites require disposable or role-scoped test accounts. `scripts/speakit-application/manage-users.py` parses `SPRING_DATASOURCE_URL` from `backend/.env`, hashes passwords with `bcrypt`, and manages test users directly via `psycopg` without requiring a local `psql` binary:

```python
# scripts/speakit-application/manage-users.py
def parse_jdbc_url(jdbc_url):
    match = re.match(r'jdbc:postgresql://([^/:]+)(?::(\d+))?/([^?]+)', jdbc_url)
    if not match:
        sys.exit(1)
    host = match.group(1)
    port = match.group(2) or '5432'
    dbname = match.group(3).split('?')[0]
    return host, port, dbname
```

## Lessons & Trade-offs

- **One source of truth:** Driving `api-load-tester.py` from `speakit-postman-collection.json` guarantees new endpoints enter load testing automatically.
- **Model upstream limits explicitly:** Encoding Sarvam's concurrency=1 / 60 rpm contract directly into `SarvamRateLimiter` turns flaky 429 failures into deterministic overnight voice audits.
