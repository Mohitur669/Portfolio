---
title: "Speech-to-Text Orchestration and Live WebSocket Proxying in Spring Boot"
date: 2026-09-18
tags:
  - java
  - spring-boot
  - websocket
  - stt
summary: "Why browsers cannot talk directly to paid STT APIs—and how SpeakIT's stt module deduplicates audio uploads, enforces fail-closed provider fallback, and buffers live microphone WebSockets."
draft: false
---

## The Backstory: Two Very Different Speech-to-Text Failure Modes

Adding Speech-to-Text (STT) to SpeakIT looked straightforward until we moved from single-file demos to real browser and mobile traffic. Almost immediately, two architectural constraints forced us to split STT into two distinct pipelines:

1. **Batch upload retries & quota leaks:** Users on flaky mobile connections often tap **Transcribe** twice or retry an upload that already reached the backend. Without request deduplication, every accidental retry burns paid Sarvam or ElevenLabs transcription quota. Worse, if a `FREE` or `PRO` user somehow passed `preferredProvider=ELEVEN_LABS` or triggered a fallback, a naive router could accidentally bill us for `PRO_PLUS`-only ElevenLabs minutes.
2. **Live microphone race conditions:** For real-time dictation, the browser cannot connect directly to Sarvam's WebSocket endpoint because that would expose our `sarvam.apiKey` in client JavaScript. Proxying through Spring Boot solves credential secrecy, but introduces a timing race: browsers often start streaming binary microphone frames the instant the client WebSocket opens—*before* our backend finishes the outbound TLS + WebSocket handshake to Sarvam.

In the `stt` module, `SttService.java` handles the batch pipeline with bounded SHA-256 deduplication and fail-closed failover, while `LiveSttWebSocketHandler.java` solves the live proxy race with per-session buffering.

## Step 1: Isolate Uploaded Audio and Deduplicate Bursts in `SttService.java`

When `SttService.transcribeInternal(...)` receives a `MultipartFile`, it streams the upload into a UUID-scoped temporary file via `Files.createTempFile("stt_", "_" + UUID.randomUUID())` and computes a SHA-256 fingerprint from the `userId` and the first 1 MB of audio bytes (`generateFileFingerprint`).

To block rapid duplicate submissions without risking unbounded heap growth, `SttService` stores fingerprints in a bounded Caffeine cache (`messageFingerprints`) with a 5-minute TTL and a 50,000-entry cap, checked against the runtime-configurable `STT_DEDUPE_WINDOW_MS` parameter:

```java
private final Cache<String, Long> messageFingerprints = Caffeine.newBuilder()
        .expireAfterWrite(java.time.Duration.ofMinutes(5))
        .maximumSize(50_000)
        .build();

long dedupeWindow = systemParameterService.getLongParameter("STT_DEDUPE_WINDOW_MS", 60000L);
Long previousTime = messageFingerprints.getIfPresent(fingerprint);

if (previousTime != null && (now - previousTime < dedupeWindow)) {
    log.warn("Duplicate STT request detected from user {}. Blocking.", userId);
    throw new SttException("Duplicate request. Please wait before transcribing the same file again.");
}
messageFingerprints.put(fingerprint, now);
```

Because Caffeine evicts expired entries automatically, steady-state memory stays flat even under sustained upload traffic.

## Step 2: Enforce Fail-Closed Provider Selection and Cleanup

`SttService` supports both `SarvamSpeechToTextProvider` and `ElevenLabsSpeechToTextProvider`, but ElevenLabs access is **fail-closed**: `isElevenLabsAllowed(userId, explicitElevenLabsAllowance)` verifies an active `PRO_PLUS` or `ENTERPRISE` subscription before allowing ElevenLabs as either primary choice or failover target:

```java
boolean allowElevenLabs = isElevenLabsAllowed(userId, explicitElevenLabsAllowance);
String firstChoice = (preferredProvider != null
        && preferredProvider.equalsIgnoreCase("ELEVEN_LABS")
        && allowElevenLabs)
        ? "ELEVEN_LABS"
        : "SARVAM";

SpeechToTextResult result = null;
try {
    result = attemptTranscription(firstChoice, audioFile, language, mode);
} catch (Exception e) {
    String fallback = firstChoice.equals("SARVAM") ? "ELEVEN_LABS" : "SARVAM";
    if ("ELEVEN_LABS".equals(fallback) && !allowElevenLabs) {
        log.warn("{} failed and user {} is not entitled to ElevenLabs STT fallback", firstChoice, userId);
        throw e;
    }
    result = attemptTranscription(fallback, audioFile, language, mode);
}
```

Once transcription completes, `SttService` archives the audio via `AudioStorageService` (if configured), records `SUCCESS` or `FAILED` metadata in `SpeechToTextRequestRepository`, and deletes the temp file unconditionally inside a `finally` block using `Files.deleteIfExists(tempFilePath)` so disk space never leaks on failed requests.

## Step 3: Authenticate Live WebSocket Handshakes and Gate Plans

For real-time microphone streaming, `LiveSttWebSocketHandler` extends `AbstractWebSocketHandler` and tracks active sessions in a `ConcurrentHashMap<String, LiveSessionContext>`.

On `afterConnectionEstablished(WebSocketSession session)`, the handler enforces four gates before opening any upstream provider connection:
1. `webSocketAuthHelper.authenticate(query)` validates the short-lived `WSTicketService` ticket or JWT.
2. Free-tier accounts (`PlanType.FREE`) are rejected immediately with `CloseStatus.POLICY_VIOLATION` (`"Live Transcription requires a Pro plan or higher"`).
3. `subscriptionService.hasSpeechToText(...)` and `validateMonthlyCharacterQuota(...)` verify active subscription status and remaining monthly character budget.
4. If the client requests `"translate"` mode, `effectivePlan.getRank() < PlanType.PRO_PLUS.getRank()` rejects the request with a structured `PLAN_UPGRADE_REQUIRED` JSON error.

## Step 4: Buffer Early Microphone Frames During the Upstream Handshake

Only after authentication passes does `LiveSttWebSocketHandler` emit `{"type": "proxy.ready", "message": "SpeakIT Live STT ready"}` and open the outbound WebSocket via `StandardWebSocketClient` to `sarvam.stt.live.url`.

To eliminate dropped syllables while the outbound TLS handshake completes, `LiveSessionContext` holds a `ConcurrentLinkedQueue<byte[]> pendingAudioQueue` guarded by `volatile boolean upstreamConnecting`:

```java
private static class LiveSessionContext {
    User user;
    PlanType effectivePlan = PlanType.FREE;
    WebSocketSession clientSession;
    WebSocketSession upstreamSession;
    volatile boolean upstreamConnecting = false;
    String language = "auto";
    String mode = "transcribe";
    long totalAudioBytes = 0;
    int unbilledFinalChars = 0;
    final StringBuilder finalTranscripts = new StringBuilder();
    final Queue<byte[]> pendingAudioQueue = new ConcurrentLinkedQueue<>();
}
```

Any binary audio chunks arriving while `upstreamConnecting` is `true` wait safely in `pendingAudioQueue` and drain in strict FIFO order the moment `upstreamSession` opens. Final transcript segments accumulate in `finalTranscripts`, while `unbilledFinalChars` tracks character usage for billing reconciliation.

## Lessons & Trade-offs

- **Security without client key exposure:** Keeping `sarvam.apiKey` strictly on the backend proxy adds one extra hop (~10–20ms), which is imperceptible for live dictation and eliminates credential theft.
- **Deterministic temp cleanup:** Always wrapping `Files.deleteIfExists` in `finally` is essential when handling multipart audio uploads on small cloud VMs with tight `/tmp` volumes.
