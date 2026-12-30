---
title: >-
  The Speech Provider Strategy Router: Managing Polly, ElevenLabs, and Sarvam
  Under Dynamic Plan Gating
date: '2026-10-14'
tags:
  - Architecture
  - Design Patterns
  - AI
  - Spring Boot
  - Java
summary: >-
  How to design an extensible strategy pattern in Spring Boot 4 to route
  synthesis requests across diverse AI voice engines with runtime plan
  entitlement checks, live feature toggles, and atomic billing ledgers.
draft: false
---

## The Backstory: Why Deleting History Broke Our First Quota Model

In SpeakIT, text-to-speech synthesis is not powered by a single vendor. Different use cases require fundamentally different AI audio engines:

- **AWS Polly Standard**: Extremely cheap, sub-200ms latency, ideal for free-tier users.
- **AWS Polly Neural**: Higher conversational realism, moderate cost.
- **Sarvam AI (`bulbul:v3`)**: Highly expressive regional Indian language synthesis (Hindi, Tamil, Telugu, etc.).
- **ElevenLabs (`eleven_flash_v2_5`)**: Hyper-realistic conversational studio voices with custom emotion direction tags.

Each provider has distinct request schemas, authentication headers, error envelopes, and pricing structures. Furthermore, our business rules impose strict constraints:

1. **Plan-Gated Entitlement**: Free users must never access ElevenLabs or Sarvam voices; Pro users get Polly Neural and Sarvam; Pro Plus/Enterprise users unlock ElevenLabs studio voices.
2. **Instant Kill-Switches**: If a third-party provider experiences an outage or a billing surge, we must be able to disable that engine globally via database parameter without redeploying code.
3. **Decoupled Billing Ledger**: Users can delete synthesis history records from their dashboard at any time. The usage counter tracking monthly consumed characters must **never decrement** when history rows are deleted.

Hardcoding `if/else` ladders across controllers leads to tight coupling and unmaintainable routing. We adopted an extensible **Strategy Pattern** backed by an atomic write-forward usage ledger.

> **ADR 003: Speech Provider Strategy Router with Write-Forward Usage Ledger** (Accepted)
>
> - **Context:** Need to integrate multiple speech AI providers with diverse APIs and strict plan-based gating.
> - **Decision:** Create a unified SpeechProvider interface, route requests dynamically based on voice attributes and plan tier, and decouple billing quota tracking into atomic users table ledger columns.
> - **Consequences:** New voice providers can be onboarded by implementing a single interface without altering controller logic. Billing quotas remain tamper-proof against history deletion.

## Implementation Architecture

### 1. The Common Provider Contract

Every TTS integration implements a minimal, decoupled interface:

```java
// SpeechProvider.java (com.speakit.tts.service)
public interface SpeechProvider {
    InputStream synthesizeSpeech(
        String text, 
        String voiceId, 
        String format, 
        Map<String, Object> additionalParams
    );
    
    List<Map<String, Object>> getAvailableVoices();
    
    boolean supports(String engineName);
}
```

By returning a raw `InputStream` rather than in-memory byte arrays, providers stream audio chunks directly toward client responses where supported, avoiding memory pressure on the JVM heap.

### 2. Plan Entitlement Verification

Before any external provider API is invoked, `TtsService.validatePlanAccess()` validates the user's active plan and quotas:

```java
// TtsService.java (com.speakit.tts.service)
public void validatePlanAccess(
        PlanType planType, 
        SubscriptionStatus status, 
        LocalDateTime expiry, 
        TtsRequest request, 
        Long userId) {

    if (request.isElevenLabs() && !subscriptionService.canUseElevenLabs(planType, status, expiry)) {
        throw new AccessDeniedException("International studio voices require a Pro Plus subscription.");
    }

    if (request.isSarvam() && !subscriptionService.canUseSarvam(planType, status, expiry)) {
        throw new AccessDeniedException("Regional Indian AI voices require a Pro subscription.");
    }

    // Verify monthly character quota has not been exceeded
    subscriptionService.validateSynthesisLimit(userId, planType, status, expiry);
}
```

The entitlement rules are defined cleanly in `SubscriptionService.java`:

| Plan Tier | AWS Polly Standard | AWS Polly Neural | Sarvam AI | ElevenLabs Flash |
|---|---|---|---|---|
| **FREE** | Yes | No | No | No |
| **PRO** | Yes | Yes | Yes | No |
| **PRO_PLUS** | Yes | Yes | Yes | Yes |
| **ENTERPRISE** | Yes | Yes | Yes | Yes |

### 3. Dynamic Strategy Dispatch

In `TtsController.java`, the router examines the sanitized request and delegates synthesis to the appropriate provider service:

```java
// TtsController.java (com.speakit.tts.controller)
if (request.isElevenLabs()) {
    audioStream = elevenLabsService.synthesizeSpeech(
        sanitizedText, 
        sanitizedVoiceId, 
        request.getVoiceStyle()
    );
    effectiveVoiceType = "NATURAL";
} else if (request.isSarvam()) {
    String speaker = sanitizedVoiceId;
    String langCode = request.getLanguageCode();
    if (sanitizedVoiceId.contains(":")) {
        String[] parts = sanitizedVoiceId.split(":");
        speaker = parts[0]; 
        langCode = parts[1];
    }
    audioStream = sarvamService.synthesizeSpeech(sanitizedText, speaker, langCode, ...);
    effectiveVoiceType = "INDIAN";
} else {
    // AWS Polly: negotiate Neural vs Standard engine based on plan
    Engine engine = pollyService.getBestEngineForVoice(sanitizedVoiceId, planType);
    audioStream = pollyService.synthesizeSpeech(
        sanitizedText, 
        sanitizedVoiceId, 
        sanitizedOutputFormat, 
        Map.of("engine", engine)
    );
    effectiveVoiceType = engine.toString();
}
```

> **Path Traversal Guard**
>
> Notice the sanitizedVoiceId handling: In `ElevenLabsService.java`, before concatenating the voice ID into the REST URL path, we assert `voiceId.matches("^[a-zA-Z0-9_-]+$")` to eliminate any SSRF or path traversal vectors.

### 4. The Write-Forward Usage Ledger

A common bug in SaaS products is computing monthly usage with `SELECT SUM(character_count) FROM tts_history WHERE user_id = :id`. If a user deletes their history rows to clean up their dashboard, their monthly usage drops to zero, granting them infinite free synthesis.

To solve this, we decoupled **display history** from **billing quotas**:

```java
// TtsService.java (com.speakit.tts.service)
@Transactional
public @Nullable TtsHistory recordHistory(
        Long userId, String voiceId, String voiceName, String voiceType, 
        String format, int charCount, String text, String audioUrl, String storageKey) {

    // 1. Create display history record (deletable by user)
    TtsHistory history = ttsHistoryRepository.save(...);

    // 2. Atomically increment write-forward usage ledger on users table
    if (charCount > 0) {
        userRepository.incrementTtsCharsUsed(
            userId, 
            charCount, 
            LocalDate.now().withDayOfMonth(1)
        );
    }
    return history;
}
```

The native query on `UserRepository` ensures atomic, race-condition-free increments directly in the database:

```sql
UPDATE users 
SET monthly_tts_chars_used = monthly_tts_chars_used + :chars,
    usage_month = :currentMonth
WHERE id = :userId;
```

When a new calendar month begins, `sumCharactersUsed()` detects that `usage_month < currentMonth` and auto-resets the reporting window to zero without requiring a scheduled cron job.

### TTS Routing and Quota Lifecycle

1. **Plan Gating** (`TtsService.validatePlanAccess`): Verifies subscription tier against requested engine. Pro Plus required for ElevenLabs; Pro required for Sarvam.
2. **Quota Ledger Check** (`UserRepository.findUsageLedgerById`): Inspects monthly consumed characters. Fails fast with 403 before spending third-party API dollars.
3. **Engine Strategy Dispatch** (`SpeechProvider Implementation`): Dispatches request to AWS Polly, ElevenLabs, or Sarvam. Streams audio InputStream back to client.
4. **Atomic Ledger Increment** (`UserRepository.incrementTtsCharsUsed`): Increments user billing balance atomically. History rows are display-only and can be deleted safely.

## Trade-offs and Lessons

### Strategy Router Architecture

**Pros:**
- Extensible: Adding a new voice provider (e.g. OpenAI TTS) requires zero edits to existing provider classes
- Fail-safe billing: The write-forward usage ledger prevents quota tampering via history deletion
- Dynamic engine downgrade: Free users requesting neural voices are smoothly fallback-routed to standard engines
- Zero-downtime provider toggles: Live database flags allow shutting off expensive engines during anomalies

**Cons:**
- Interface abstraction limits vendor-specific features (e.g., custom SSML vs plain text parameters)
- Audio streaming varies by vendor: Polly supports true chunked streaming; ElevenLabs/Sarvam require buffered responses

## What We Learned

Decoupling display data from financial accounting is the single most important rule in SaaS architecture. By treating user-visible history rows as ephemeral logs while maintaining an append-only atomic ledger on the account record, we made our usage limits resilient to user tampering while keeping the voice integration codebase clean and modular.

## Try It Yourself

Audit any `COUNT(*)` or `SUM()` quota query in your own app: if users can delete the underlying rows, move the counter to an atomic write-forward column. For the full picture, see [dynamic runtime feature flags](/blog/multi-provider-tts-router-and-live-flags) and [528-voice rate-limited verification](/blog/automated-vapt-and-postman-load-testing).
