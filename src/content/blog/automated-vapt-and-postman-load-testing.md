---
title: "Automating VAPT, 528-Voice Audits, and Cloudflare Edge Forensics With Python"
date: 2026-12-28
tags:
  - python
  - devsecops
  - testing
  - cloudflare
summary: "How SpeakIt turns Dependabot/CodeQL exports, its Postman collection, and Cloudflare edge logs into self-rolling-back Python automation suites."
draft: false
---

> **TL;DR:** Solo engineering scales when your verification scripts encode your production constraints. SpeakIt's `scripts/` directory turns Dependabot exports into test-gated `npm` overrides with `git checkout` rollbacks, drives concurrent `httpx` load tests straight from `speakit-postman-collection.json`, paces 528-voice audits with `SarvamRateLimiter`, and audits Cloudflare WAF rules against real edge logs.

## The Backstory: Unit Tests Never Catch Pool Exhaustion or `429` Bursts

Unit tests never catch HikariCP pool exhaustion. Naive parallel voice tests crash immediately against upstream `60 req/min` rate limits. And clicking through dozens of transitive Dependabot alerts across Maven and Angular steals entire weekends.

## Stakes

When one engineer maintains a Spring Boot `4.1.1` backend, Angular SPA, SwiftUI iOS app, and Cloudflare edge perimeter, manual QA and manual CVE triage simply don't scale. You need repeatable scripts that catch regressions *before* users do—and roll themselves back cleanly when an automated dependency bump breaks the build.

## The Naive Approach (and Where It Breaks)

1. **`npm audit fix --force`:** Upgrades major versions blindly and breaks Angular compilation.
2. **Hand-maintained k6/JMeter scripts:** Drift out of sync the moment you add or rename a REST endpoint.
3. **Unthrottled voice test loops:** Fire 50 requests at once and trigger HTTP `429 rate_limit_exceeded_error` on providers with concurrency=1 limits.
4. **Trusting WAF dashboard toggles:** Assuming `X-Forwarded-For` is stripped or scrapers are blocked without probing the live edge.

## The Build: Four Automation Harnesses Under `scripts/`

**Prerequisites:** Python 3, `gh` CLI (for Dependabot/CodeQL/Sonar PR exports), and `scripts/*/requirements.txt` (`httpx`, `faker`, `openpyxl`, `requests`, `pandas`).

### Step 1: Turn Dependabot & CodeQL Into Test-Gated Fixes (`scripts/dependabot-vapt/`)

**Goal:** Automate deterministic `npm` overrides with zero-risk rollbacks while isolating breaking Maven/CodeQL fixes for AI-assisted review.

`.github/scripts/dependabot_report.py` exports open alerts into `alerts.json` and a severity-ordered `agent-queue.json`. Locally, `scripts/dependabot-vapt/auto-fix-npm.py` patches `frontend/package.json` `overrides` (or direct `dependencies`), runs `npm install`, and gates every single package bump on the frontend build and test suite:

```python
# scripts/dependabot-vapt/auto-fix-npm.py
update_package_json(pkg, target)

if not run_cmd("npm install", cwd="frontend"):
    run_cmd("git checkout package.json", cwd="frontend")
    return False

if not run_cmd("npm run build && npm test -- --watch=false", cwd="frontend"):
    run_cmd("git checkout package.json package-lock.json", cwd="frontend")
    return False
```

**Why it works:** Any incompatible transitive bump rolls back automatically via `git checkout`, while remaining Maven/CodeQL briefs flow through `fix-alerts.py` gated on `mvn test`.

### Step 2: Drive Concurrent Load Tests From Postman (`api-load-tester.py`)

**Goal:** Keep load tests 100% synced with the API surface without spending metered TTS/STT credits on infrastructure load runs.

`scripts/speakit-application/api-load-tester.py` parses `speakit-postman-collection.json` directly, spawns concurrent virtual users via `ThreadPoolExecutor` (one `httpx.Client` per thread), and skips only metered synthesis `POST` routes:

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

In commit `24af18a`, we also added `_safe_project_path()` canonicalization (resolving SonarCloud `S8707` path-traversal alerts) and `redact_query_values()` so telemetry CSV/Excel rows and logs never leak emails or query secrets (resolving CodeQL `py/clear-text-logging-sensitive-data`).

### Step 3: Pace 528-Voice Audits With `SarvamRateLimiter` (`voice-module-tester.py`)

**Goal:** Verify every voice across AWS Polly, ElevenLabs, and Sarvam AI end-to-end without tripping Sarvam's Pay-As-You-Go `60 req/min` / `1 concurrent call` contract.

`scripts/speakit-application/voice-module-tester.py` encodes Sarvam's rate limit directly in a thread-safe context manager:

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

*(Warning: running `voice-module-tester.py` against all 528 voices incurs real cloud TTS API costs on Polly, ElevenLabs, and Sarvam. Test against a single voice or mock first, and clean up test users with `manage-users.py`.)*

### Step 4: Audit Cloudflare WAF, IP Spoofing, and Edge Logs (`scripts/cloudflare-scan/`)

**Goal:** Verify that [composite rate limiting](/blog/composite-rate-limiting-bucket4j-aop) and R2 CDN hotlink rules hold up at the edge.

Three focused scripts cover the perimeter:
- `bucket-protection.py`: Probes CDN URLs with scraper `User-Agent`s (`python-requests`, `curl`, `Wget`, `Scrapy`) vs. iOS/browser controls.
- `ip-header-spoof-protection.py`: Sends forged `X-Forwarded-For`, `X-Real-IP`, `CF-Connecting-IP`, and `True-Client-IP` headers to confirm edge sanitization.
- `log-security-auditor.py`: Streams Cloudflare HTTP CSVs for `.env`/`.git`/`actuator` probes, excludes reverse-DNS-verified search bots, and outputs dry-run `waf_rules.txt` and `cloudflare_list_import.csv` (requiring `--apply` to push via API):

```python
# scripts/cloudflare-scan/log-security-auditor.py
HIGH_RISK_PATH_PATTERNS = [
    r"(^|/)\.env(?:[.\-_]|\b|$)",
    r"(^|/)\.git(?:/|$)",
    r"(^|/)\.aws(?:/|$)",
    r"(^|/)\.ssh(?:/|$)",
    r"(^|/)actuator/(?:env|heapdump|threaddump|configprops)",
    r"(^|/)(?:database|dump|backup)[^/]*\.(?:sql|tar|gz|zip|bak)",
]
```

## The Twist

Automation scripts themselves become an attack surface or CI blocker if they log sensitive URLs or use unvalidated file paths—which is exactly why commit `24af18a` hardened `api-load-tester.py` against CodeQL clear-text logging and Sonar `S8707` path traversal, and enhanced `scripts/sonarqube/sonar-issues-export.py` to export open PR issues alongside main-branch findings.

## Payoff

| Suite | What It Catches | Cost / Guardrail |
|---|---|---|
| `dependabot-vapt/` | Transitive CVEs & CodeQL alerts | Automatic `git checkout` on test failure |
| `api-load-tester.py` | Concurrency & pool bottlenecks | Excludes metered TTS/STT `POST` routes |
| `voice-module-tester.py` | Broken voices / R2 delivery | Incurs TTS API spend; gated by `SarvamRateLimiter` |
| `cloudflare-scan/` | Edge WAF & header-spoof gaps | `--push-list` is dry-run unless `--apply` |

## Try It Yourself

Test the `SarvamRateLimiter` pacing pattern locally with a 3-call simulation in Python 3 (illustrative, not from SpeakIt; zero API calls):

```python
# Illustrative, not from SpeakIt
import threading, time

class PaceLimiter:
    def __init__(self, interval=0.5):
        self.interval, self.last, self.lock = interval, 0.0, threading.Lock()
    def __enter__(self):
        self.lock.acquire()
        wait = self.interval - (time.time() - self.last)
        if wait > 0: time.sleep(wait)
        return self
    def __exit__(self, *args):
        self.last = time.time()
        self.lock.release()

limiter = PaceLimiter(0.5)
for i in range(1, 4):
    with limiter:
        print(f"Call {i} at {time.strftime('%H:%M:%S')}")
```

Expect each call to execute at least `0.5s` apart with strictly 1 call inside the `with` block at a time.

## Series Wrap-Up

We started in [Post 01](/blog/speakit-five-schema-monolith) with one Spring Boot JAR and five PostgreSQL schemas, walked through [auth & JWTs](/blog/redis-free-jwt-revocation-and-staged-signup), [composite rate limits](/blog/composite-rate-limiting-bucket4j-aop), [TTS routing & live flags](/blog/multi-provider-tts-router-and-live-flags), [WebSocket STT & webhooks](/blog/streaming-stt-websocket-proxy-and-webhooks), [DPDP account deletion](/blog/dpdp-account-deletion-and-post-commit-r2-purge), and finished with the Python harnesses that test and guard the whole stack.

*Question for the comments:* Which operational task in your own codebase—CVE patching, load testing, or log forensics—would save you the most weekend hours if automated?
