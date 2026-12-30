---
title: "Hardening a Public Contact Endpoint Against Bots, Spam, and PII Leaks"
date: 2026-09-26
tags:
  - java
  - spring-boot
  - security
  - caffeine
summary: "Why unauthenticated contact forms become spam magnets—and how SpeakIT's contact module layers rate limiting, atomic X-Request-ID replay protection, honeypots, deduplication, and hashed IP storage."
draft: false
---

## The Backstory: Why Public Forms Need Defense in Depth

`POST /api/contact` is one of the very few endpoints on SpeakIT that cannot require a JWT—prospective customers and locked-out users need to reach support without logging in. That also makes it the first endpoint automated scanners and spam bots probe.

Without layered defenses, a single public form creates four distinct risks:
1. **Notification & DB flooding:** Bots submit hundreds of junk payloads per minute, filling PostgreSQL and spamming our Telegram/Discord support channels.
2. **Network-retry duplicates:** Mobile browsers on flaky connections re-send the same form POST, creating duplicate support tickets.
3. **Stored XSS in admin notifications:** Unsanitized `<script>` or markdown payloads pass straight into support dashboards or chat alerts.
4. **Raw IP retention:** Storing plaintext client IP addresses in `contact_submissions` creates unnecessary GDPR/PII exposure if database rows are ever exported.

In the `contact` module, `ContactController.java` and `ContactService.java` treat `/api/contact` as a write-only sink protected by six sequential guards.

## Step 1: Rate-Limit and Block Replays in `ContactController.java`

`ContactController.submitContact(...)` is annotated with `@RateLimited(action = RateLimitAction.PUBLIC)`, which triggers `RateLimitAspect` to check two independent Bucket4j buckets before the controller runs: one for the client IP (`PUB_IP_<ip>`) and one for the SHA-256 hash of the submitted email (`PUB_EMAIL_<hash>`).

Inside the controller, `ContactController` reads the `X-Request-ID` header (or generates a UUID) and checks a 5-minute Caffeine replay cache (`REPLAY_WINDOW_MS = 300000`, `maximumSize(5_000)`) atomically:

```java
@RateLimited(action = RateLimitAction.PUBLIC)
@PostMapping
public ResponseEntity<Map<String, String>> submitContact(
        @Valid @RequestBody ContactRequest request,
        @RequestHeader(value = "X-Request-ID", required = false) String headerRequestId,
        HttpServletRequest httpRequest) {
    String requestId = (headerRequestId != null && !headerRequestId.isEmpty())
            ? headerRequestId
            : UUID.randomUUID().toString();

    // 1. Replay Protection (Atomic, bounded Caffeine cache)
    if (requestIds.asMap().putIfAbsent(requestId, Boolean.TRUE) != null) {
        log.warn("Replay detected for RequestId: {}. Blocking duplicate execution.", requestId);
        return ResponseEntity.ok(Map.of("message", "Your message has been received."));
    }

    String ipAddress = com.speakit.shared.util.IpUtil.getClientIp(httpRequest);
    contactService.handleSubmission(request, ipAddress, requestId);

    return ResponseEntity.ok(Map.of("message", "Your message has been received."));
}
```

Returning `200 OK` on a detected replay keeps the endpoint idempotent for legitimate client retries while blocking duplicate database inserts and webhook alerts.

## Step 2: Reject Bots Silently With a Honeypot Field

Inside `@Transactional ContactService.handleSubmission(...)`, the very first check inspects `request.getWebsite()`—a hidden form field that real users never see or fill, while automated form fillers populate every input:

```java
if (request.getWebsite() != null && !request.getWebsite().isEmpty()) {
    log.warn("Bot submission detected from IP: {} (Honeypot filled)", ipAddress);
    return; // Silently reject
}
```

Returning silently instead of throwing `400 Bad Request` denies bot operators feedback that their script tripped a honeypot.

## Step 3: Sanitize Inputs and Deduplicate Bursts Atomically

Next, `ContactService` strips unsafe markup from `firstName`, `lastName`, `email`, `topic`, and `message` with `Sanitizer.sanitize(...)`, normalizing the email via `toLowerCase().trim()`. It then hashes `email + "|" + message` with SHA-256 and checks a 60-second Caffeine deduplication cache (`maximumSize(5_000)`):

```java
String fingerprint = generateFingerprint(cleanEmail, cleanMessage);
long now = System.currentTimeMillis();
Long previousTime = messageFingerprints.asMap().putIfAbsent(fingerprint, now);

if (previousTime != null && (now - previousTime < DEDUPLICATION_WINDOW_MS)) {
    log.warn("Duplicate message detected from {}. Blocking to prevent spam.", cleanEmail);
    return;
}

messageFingerprints.put(fingerprint, now);
```

Using `asMap().putIfAbsent(...)` ensures concurrent identical submissions within 60 seconds collapse atomically into a single saved ticket.

## Step 4: Hash Client IPs Before Persistence and Fan Out Alerts

Before saving to PostgreSQL, `ContactService` computes a truncated SHA-256 Base64 URL digest of the IP (`hashString(ip).substring(0, 16)`) so abuse patterns can still be correlated without storing raw visitor IP addresses in `ContactSubmission`:

```java
ContactSubmission submission = ContactSubmission.builder()
        .firstName(cleanFirstName)
        .lastName(cleanLastName)
        .email(cleanEmail)
        .topic(getTopicLabel(cleanTopic))
        .message(cleanMessage)
        .ipAddress(hashIp(ipAddress)) // Security: Store hashed IP only
        .build();

contactRepository.save(submission);
```

Finally, `ContactService` maps short topic codes (`support`, `billing`, `enterprise`, `feedback`) to readable labels and dispatches async notifications to `TelegramService.sendNotification(...)` and `DiscordService.sendNotification(...)` tagged with `requestId`.

## Lessons & Trade-offs

- **Zero-CAPTCHA UX:** Layering honeypots, `X-Request-ID` idempotency, content fingerprinting, and dual IP+email rate limits blocks automated spam without forcing real users through frustrating CAPTCHAs.
- **Bounded memory:** Capping both Caffeine caches at `5_000` entries with short TTLs (`5m` and `60s`) guarantees spam floods cannot trigger an `OutOfMemoryError`.
