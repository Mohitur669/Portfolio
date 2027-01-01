---
title: "Proxying Live Microphone WebSockets and Idempotent Payment Webhooks"
date: 2026-12-22
tags:
  - java
  - spring-boot
  - websocket
  - payments
summary: "How SpeakIt proxies real-time microphone audio without leaking upstream keys or dropping early frames, and guards Razorpay webhooks with HMAC-before-DB idempotency."
draft: false
---

> **TL;DR:** Real-time STT and payment webhooks share one rule: never trust timing. `LiveSttWebSocketHandler` buffers early microphone frames in a `ConcurrentLinkedQueue` while the upstream Sarvam WebSocket handshake finishes, and `WebhookService` verifies Razorpay HMAC-SHA256 signatures *before* touching PostgreSQL or deduplicating via `webhook_events`.

## The Backstory: Never Drop the First Syllable—Or Trust a Webhook Twice

When a user clicks **Start Recording** in a browser, their microphone starts emitting binary audio frames the millisecond the client WebSocket opens—often **before** your backend has finished its own outbound TLS handshake to the upstream speech provider. Drop those first frames and you chop off the first syllable of every sentence.

Over in billing, asynchronous Razorpay webhooks bring the opposite timing headache: gateways retry deliveries at-least-once, and concurrent retries can hit your endpoint milliseconds apart.

## Stakes

In [Post 04](/blog/multi-provider-tts-router-and-live-flags), we saw how `SubscriptionService` gates AI engines. Both live STT and payment webhooks sit right on that money boundary: an unauthenticated WebSocket proxy leaks paid transcription minutes (or worse, your `sarvam.apiKey`), while a non-idempotent webhook handler credits a subscription twice.

## The Naive Approach (and Where It Breaks)

1. **Direct browser-to-Sarvam WebSocket:** Exposes your upstream API key in client JavaScript.
2. **Naive Spring WebSocket proxy:** Calls `upstreamSession.sendMessage(...)` unconditionally in `handleBinaryMessage`. Fails with `NullPointerException` or drops frames during the ~100–300ms outbound handshake.
3. **Naive webhook handler:** Parses JSON and inserts into `payments` before checking the HMAC signature, or skips an idempotency table and credits `PlanType` twice on retry.

## The Build: Handshake Buffering + HMAC-Before-DB Idempotency

**Prerequisites:** Java 25, Spring Boot `4.1.1` (`spring-boot-starter-websocket`), Caffeine, PostgreSQL (`speakit_stt` & `speakit_acc` schemas), Razorpay Java SDK (`com.razorpay.Utils`).

```text
Browser Mic          LiveSttWebSocketHandler            Sarvam Live STT
  |--- Connect (JWT/ticket) --->|                              |
  |    [Auth + PlanType + Quota]|                              |
  |<-- {"type":"proxy.ready"} --|                              |
  |                             |--- Handshake (async) ------->|
  |--- Binary chunk #1 -------->| [upstreamConnecting=true]    |
  |                             | [Queue in pendingAudioQueue] |
  |                             |<-- Upstream connected! ------|
  |                             |--- Drain pendingAudioQueue ->|
  |<-- Transcript segments -----|<-- Transcript segments ------|
```

### Step 1: Authenticate Live STT Handshakes and Gate Plans

**Goal:** Enforce token auth, `PRO+` entitlement, and monthly character quotas before opening any upstream socket.

In `LiveSttWebSocketHandler.afterConnectionEstablished(...)`, `WebSocketAuthHelper` validates the short-lived `WSTicketService` ticket or JWT, and `PlanType.FREE` accounts are rejected before any upstream socket opens:

```java
// backend/src/main/java/com/speakit/stt/websocket/LiveSttWebSocketHandler.java
WebSocketAuthHelper.AuthResult auth = webSocketAuthHelper.authenticate(query);
if (!auth.isAuthenticated()) {
    session.close(CloseStatus.POLICY_VIOLATION.withReason("User account inactive"));
    return;
}
User user = auth.user();
if (user.getPlanType() == null || user.getPlanType() == PlanType.FREE) {
    session.close(CloseStatus.POLICY_VIOLATION.withReason("Live Transcription requires a Pro plan or higher"));
    return;
}
```

### Step 2: Buffer Early Audio Frames in `LiveSessionContext`

**Goal:** Never drop binary microphone chunks that arrive while the outbound TLS + WebSocket handshake is still in flight.

Each client session owns a `LiveSessionContext` stored in `ConcurrentHashMap<String, LiveSessionContext>`:

```java
// backend/src/main/java/com/speakit/stt/websocket/LiveSttWebSocketHandler.java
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

While `upstreamConnecting` is `true`, incoming binary chunks queue into `pendingAudioQueue` (`ConcurrentLinkedQueue<byte[]>`). The moment `StandardWebSocketClient` completes the upstream connection, queued chunks drain in FIFO order before live forwarding resumes.

### Step 3: Deduplicate Batch Audio Uploads Fail-Closed (`SttService`)

**Goal:** Block accidental retry bursts on `POST /api/stt/transcribe` and prevent unauthorized ElevenLabs fallback.

For uploaded audio files, `SttService` writes to a UUID-scoped temp file, hashes `userId` + the first 1 MB of audio into a 5-minute Caffeine `messageFingerprints` cache (`maximumSize(50_000)`), and checks `isElevenLabsAllowed(...)` before allowing ElevenLabs as primary or fallback provider:

```java
// backend/src/main/java/com/speakit/stt/service/SttService.java
String fingerprint = generateFileFingerprint(audioFile, userId);
Long previousTime = messageFingerprints.getIfPresent(fingerprint);
if (previousTime != null && (now - previousTime < dedupeWindow)) {
    throw new SttException("Duplicate request. Please wait before transcribing the same file again.");
}
messageFingerprints.put(fingerprint, now);
```

### Step 4: Verify Webhook HMAC Signatures *Before* Touching PostgreSQL

**Goal:** Reject forged webhooks before parsing JSON or writing `webhook_events`.

In `WebhookService.processWebhook(...)`, signature verification is the very first gate:

```java
// backend/src/main/java/com/speakit/billing/service/WebhookService.java
if (webhookSecret == null || webhookSecret.isBlank()) {
    throw new IllegalStateException("Razorpay Webhook Secret is not configured. Webhook processing aborted.");
}
if (signature == null || signature.isBlank()) {
    throw new SecurityException("Missing Webhook Signature");
}
boolean isValid = Utils.verifyWebhookSignature(payload, signature, webhookSecret.trim());
if (!isValid) {
    throw new SecurityException("Invalid Signature");
}
```

**Why it works:** Unauthenticated callers cannot flood your `webhook_events` table with garbage payloads—an invalid signature aborts before any `INSERT` runs.

### Step 5: Deduplicate Verified Events via `webhook_events`

**Goal:** Guarantee at-least-once Razorpay retries and concurrent deliveries execute business logic at most once.

After signature verification, `WebhookService` derives a deterministic `eventId` and checks `WebhookEventRepository.findByEventId(eventId)`:

```java
// backend/src/main/java/com/speakit/billing/service/WebhookService.java
WebhookEvent event = webhookEventRepository.findByEventId(eventId).orElse(null);
if (event != null && event.getStatus() == WebhookEventStatus.PROCESSED) {
    log.info("Duplicate Webhook event {} received, skipping", eventId);
    return;
}
```

If `status == WebhookEventStatus.PROCESSED`, it logs and returns `200 OK` immediately so the gateway stops retrying. Paired with commit `c58d505`, verified payments can also generate branded Apache PDFBox receipts (`PaymentReceiptPdfService`) emailed via Resend attachments.

## The Twist

Notice two subtle failure modes:
- **Unbounded queue risk on WebSockets:** Buffering early audio in `pendingAudioQueue` assumes the upstream handshake either succeeds quickly or fails and closes the session; without bounding or timeout cleanup, a stalled upstream handshake would accumulate audio bytes in heap.
- **Concurrent webhook race:** Two identical webhooks arriving simultaneously can both miss `findByEventId(eventId)` before either commits—which is why `WebhookService` wraps the initial `WebhookEvent` insert in a `try/catch` around `DataIntegrityViolationException` backed by a unique DB constraint on `event_id`.

## Payoff

| Feature | Outcome | Cost |
|---|---|---|
| **Live STT WebSocket proxy** | Zero API keys in browser; zero dropped opening frames | Extra backend hop (~10–20ms) + per-session heap state |
| **Batch STT dedupe** | Blocks double-submit quota burn; fails closed on ElevenLabs | 50,000-entry Caffeine cap + temp file I/O |
| **Webhook idempotency** | Replay-proof billing; HMAC checked before DB writes | Extra `webhook_events` audit table |

## Try It Yourself

Test the FIFO handshake-buffer pattern in plain Java `25` (illustrative, not from SpeakIt):

```java
// Illustrative, not from SpeakIt
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;

public class HandshakeBufferDemo {
    static volatile boolean upstreamReady = false;
    static final Queue<String> pending = new ConcurrentLinkedQueue<>();

    static void onClientFrame(String frame) {
        if (!upstreamReady) {
            pending.offer(frame);
            System.out.println("Buffered: " + frame);
            return;
        }
        System.out.println("Forwarded live: " + frame);
    }

    static void onUpstreamConnected() {
        upstreamReady = true;
        String chunk;
        while ((chunk = pending.poll()) != null) {
            System.out.println("Drained buffered: " + chunk);
        }
    }

    public static void main(String[] args) {
        onClientFrame("chunk-1");
        onClientFrame("chunk-2");
        onUpstreamConnected();
        onClientFrame("chunk-3");
    }
}
```

Expect `chunk-1` and `chunk-2` to drain in exact order when `onUpstreamConnected()` fires, followed by `chunk-3` live.

## Cliffhanger

We have spent five posts storing user profiles, avatars, TTS audio, STT transcripts, live session turns, and payment receipts across five PostgreSQL schemas and Cloudflare R2. Now a user clicks **Delete Account**—and under India's DPDP Act 2023 and Apple Guideline 5.1.1(v), you must erase their personal data permanently *without* destroying financial payment records or deleting R2 files if the database transaction rolls back. How? That is [Post 06](/blog/dpdp-account-deletion-and-post-commit-r2-purge).

*Question for the comments:* How do you handle concurrent duplicate webhooks in your stack—unique DB constraints, Redis locks, or serialized queues?
