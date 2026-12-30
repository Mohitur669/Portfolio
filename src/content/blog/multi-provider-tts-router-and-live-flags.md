---
title: "Routing Three AI Voice Engines Under Dynamic Plan Gating and Live Flags"
date: 2026-12-19
tags:
  - java
  - spring-boot
  - ai
  - finops
summary: "How SpeakIt routes AWS Polly, Sarvam AI, and ElevenLabs behind fail-closed entitlements, an atomic write-forward usage ledger, and a zero-redeploy PostgreSQL/Caffeine switch."
draft: false
---

> **TL;DR:** Never compute SaaS billing quotas by counting `tts_history` rows—users can delete history. SpeakIt separates user-facing history from an atomic write-forward usage ledger on `users`, enforces fail-closed provider gates in `TtsService` + `SubscriptionService`, and exposes a live-DB escape hatch (`DYNAMIC_PLAN_FEATURES_LIVE`) in `SystemParameterService`.

## The Backstory: The Infinite Free-Tier Exploit Hidden in `tts_history`

What happens when a user synthesizes 50,000 characters of paid AI audio and then clicks **Delete** on their history items?

If your backend calculates monthly quota usage with `SELECT SUM(character_count) FROM tts_history`, that user just discovered an infinite free-tier exploit.

## Stakes

Integrating one TTS engine is an HTTP call. Integrating three—AWS Polly (Standard & Neural), Sarvam AI (`bulbul:v3` for regional Indian languages), and ElevenLabs (`eleven_flash_v2_5` for studio voices)—means juggling wildly different per-character costs, plan entitlements, and outage risks. One missing entitlement check or a hardcoded YAML quota that takes 10 minutes to redeploy during an incident turns straight into cloud spend.

## The Naive Approach (and Where It Breaks)

1. **Counting history rows for quotas:** Breaks the moment users delete history (or forces you to lie to users by keeping hidden rows while breaking DPDP expectations).
2. **Hardcoding plan limits in `application.yml`:** Every quota tweak requires a commit, build, and container restart.
3. **Querying PostgreSQL on every flag check:** Adds unnecessary HikariCP round-trips to every request.

## The Build: Strategy Routing, Write-Forward Ledgers, and Live Flags

**Prerequisites:** Java 25, Spring Boot `4.1.1`, Caffeine, PostgreSQL (`speakit_tts`, `speakit_user`, `speakit_common` schemas from [Post 01](/blog/speakit-five-schema-monolith)).

```text
TTS Request (userId, planType, voiceId)
  |
  v
TtsService.validatePlanAccess() ---> SubscriptionService (PlanType + Monthly Quota)
  |                                       |
  |                                       v
  |                                  SystemParameterService
  |                                    |-- DYNAMIC_PLAN_FEATURES_LIVE=N -> Caffeine (300s)
  |                                    +-- DYNAMIC_PLAN_FEATURES_LIVE=Y -> Live PostgreSQL
  v
SpeechProvider Strategy (AWS Polly | Sarvam AI | ElevenLabs)
  |
  v
Atomic incrementTtsCharsUsed() on users ledger
```

### Step 1: Gate Provider Access Fail-Closed in `TtsService` & `SubscriptionService`

**Goal:** Guarantee free or lower-tier users can never reach premium voice engines even if they craft raw API payloads.

Before any upstream HTTP client runs, `TtsService.validatePlanAccess(...)` checks `SubscriptionService`:

```java
// backend/src/main/java/com/speakit/tts/service/TtsService.java
public void validatePlanAccess(PlanType planType, SubscriptionStatus status, LocalDateTime expiry, TtsRequest request, Long userId) {
    if (request.isElevenLabs() && !subscriptionService.canUseElevenLabs(planType, status, expiry)) {
        throw new BusinessException("International AI voices require a Pro Plus subscription.");
    }
    // ... check Sarvam / Polly Neural entitlement and monthly synthesis limit
}
```

**Why it works:** `SubscriptionService` evaluates `getEffectivePlan(planType, status, expiry)` so an expired or cancelled subscription automatically drops back to `FREE` entitlements at check time, rather than waiting for a nightly cron job.

### Step 2: Decouple History From the Atomic Write-Forward Usage Ledger

**Goal:** Let users delete `tts_history` freely without ever reducing their monthly billed character count.

When `TtsService.recordHistory(...)` persists a `TtsHistory` row, it also atomically increments the user's monthly counter on `users` (unless already reserved at pre-flight):

```java
// backend/src/main/java/com/speakit/tts/service/TtsService.java
if (incrementLedger && charCount > 0) {
    userRepository.incrementTtsCharsUsed(userId, charCount, LocalDate.now().withDayOfMonth(1));
}
```

And when checking remaining quota, `UsageLedgerProjection` reads just three columns (`getTtsChars()`, `getSttChars()`, `getUsageMonth()`) instead of hydrating the full `User` entity graph. *(Note: commit `cb7f25a` specifically hardened stale-month ledger carryover so a new billing month resets cleanly.)*

**How to check it worked:** Synthesize a sample clip, delete the `tts_history` row, and inspect the user's quota summary—`tts_chars_used` remains unchanged.

### Step 3: Cache Runtime Flags With a `Ticker`-Testable Caffeine Cache

**Goal:** Serve operational flags (`STT_ENABLED`, `VOICE_BRIDGE_FLAG`) with zero DB latency while keeping cache expiry unit-testable.

`SystemParameterService` backs PostgreSQL's `system_parameters` table with a 300-second, 500-entry Caffeine cache, and accepts a package-private `Ticker` for deterministic testing:

```java
// backend/src/main/java/com/speakit/parameter/service/SystemParameterService.java
SystemParameterService(SystemParameterRepository repository, Ticker ticker) {
    this.repository = repository;
    this.parameterCache = Caffeine.newBuilder()
            .ticker(ticker != null ? ticker : Ticker.systemTicker())
            .expireAfterWrite(300, TimeUnit.SECONDS)
            .maximumSize(500)
            .build();
}
```

`getCachedParameter` also filters out blank/whitespace DB rows (`.filter(v -> v != null && !v.trim().isEmpty())`) so an accidentally cleared row falls back safely to `defaultValue`.

### Step 4: Add a Live-DB Escape Hatch (`DYNAMIC_PLAN_FEATURES_LIVE`)

**Goal:** Let operators propagate pricing or quota changes immediately without waiting 300 seconds for cache expiry.

Plan limits and pricing call `getPlanFeatureParameter(name, defaultValue)` instead of `getParameter(...)`:

```java
// backend/src/main/java/com/speakit/parameter/service/SystemParameterService.java
public String getPlanFeatureParameter(String name, String defaultValue) {
    String dynamicLiveFlag = getCachedParameter("DYNAMIC_PLAN_FEATURES_LIVE", "N");
    if ("Y".equalsIgnoreCase(dynamicLiveFlag)) {
        return getLiveParameter(name, defaultValue);
    } else {
        return getCachedParameter(name, defaultValue);
    }
}
```

Flipping `DYNAMIC_PLAN_FEATURES_LIVE` to `"Y"` switches both single-key plan lookups and `getBulkParameters(List<String> names)` to live PostgreSQL reads immediately; flipping it back to `"N"` restores zero-latency Caffeine reads.

## The Twist

Two subtle pitfalls lurk here:
1. **Local cache eviction across nodes:** Calling `SystemParameterService.updateParameter(...)` annotates `@CacheEvict` and invalidates the local `parameterCache`—which works instantly on one JVM, but sibling nodes keep cached values up to 300s unless `DYNAMIC_PLAN_FEATURES_LIVE` is `"Y"`.
2. **Upstream provider rate limits:** Even if your own backend allows a burst, upstream engines like Sarvam AI have strict per-account limits—a constraint we had to model explicitly in our [528-voice verification script](/blog/automated-vapt-and-postman-load-testing).

## Payoff

| Mechanism | Benefit | Cost |
|---|---|---|
| **Write-forward ledger** | Tamper-proof quotas even after history deletion | Month-rollover logic must reset cleanly (`cb7f25a`) |
| **Narrow `UsageLedgerProjection`** | Minimal `SELECT` on hot quota paths | Separate interface per projection |
| **`DYNAMIC_PLAN_FEATURES_LIVE`** | Instant quota/pricing rollout without redeploy | Extra DB reads while flag is `"Y"` |

## Try It Yourself

Test deterministic Caffeine cache expiry with a fake `Ticker` in Java (illustrative, not from SpeakIt) or verify boolean normalization (`Y`/`YES`/`TRUE`/`1` -> `true`) in your own config helper:

```java
// Illustrative, not from SpeakIt
public class FlagParserDemo {
    static boolean parseFlag(String val, boolean def) {
        if (val == null) return def;
        String t = val.trim();
        if ("Y".equalsIgnoreCase(t) || "YES".equalsIgnoreCase(t) || "TRUE".equalsIgnoreCase(t) || "1".equals(t)) return true;
        if ("N".equalsIgnoreCase(t) || "NO".equalsIgnoreCase(t) || "FALSE".equalsIgnoreCase(t) || "0".equals(t)) return false;
        return Boolean.parseBoolean(t);
    }

    public static void main(String[] args) {
        System.out.println(parseFlag("Y", false) + " / " + parseFlag("0", true)); // true / false
    }
}
```

## Cliffhanger

TTS synthesis is request-response HTTP, and plan gating happens once up front. What happens when you add **real-time microphone Speech-to-Text** over WebSockets—where the browser starts streaming binary audio *before* your backend finishes connecting to the upstream provider—and **asynchronous Razorpay webhooks** that retry at-least-once? That is [Post 05](/blog/streaming-stt-websocket-proxy-and-webhooks).

*Question for the comments:* Do you store feature flags in PostgreSQL, a dedicated config service, or environment variables—and how do you handle emergency kill-switches?
