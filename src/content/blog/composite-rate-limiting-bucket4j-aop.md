---
title: "Composite Rate Limiting With Bucket4j, Caffeine, and Spring AOP"
date: 2026-12-16
tags:
  - java
  - spring-boot
  - security
  - rate-limiting
summary: "Why IP-only rate limits fail against proxy rotation and corporate NATs—and how SpeakIt layers IP, SHA-256 identity, and userId Bucket4j buckets via Spring AOP."
draft: false
---

> **TL;DR:** IP-only rate limits fail against proxy-rotated credential stuffing and punish users behind shared office NATs. SpeakIt's `@RateLimited` annotation and `RateLimitAspect` enforce layered Bucket4j token buckets keyed by client IP, SHA-256-hashed identity, and authenticated `userId`—without storing raw PII in memory.

## The Backstory: Why IP-Only Rate Limiting Breaks on Day One

IP-only rate limiting fails in two opposite ways on day one. An attacker brute-forcing a user's 6-digit OTP sends two requests per residential proxy and sails straight past your IP cap. Meanwhile, thirty coworkers behind one university or corporate Wi-Fi NAT share a single public IP—so one person's synthesis burst locks everyone else out.

## Stakes

If you expose authentication, OTP verification, password reset, or public contact routes on the internet, rate limiting is both a security boundary and a cloud-cost boundary. Every unthrottled OTP resend or contact submission triggers outbound emails, webhooks, or database writes.

## The Naive Approach (and Where It Breaks)

1. **Global IP filter:** One bucket per `HttpServletRequest.getRemoteAddr()`. Breaks under proxy rotation (credential stuffing / OTP guessing) and breaks under NAT sharing (false positives).
2. **Raw email keys in memory:** Keying a Caffeine map by `"OTP_" + email` leaks plaintext PII into heap dumps and warning logs whenever a limit trips.

## The Build: Action-Scoped Composite Buckets

**Prerequisites:** Spring Boot `4.1.1`, `spring-boot-starter-aop`, `bucket4j-core`, and Caffeine (`Cache<String, Bucket>`). *(Note: exact production thresholds are intentionally omitted; placeholder capacities are used below.)*

```text
Incoming HTTP Request
  |
  v
RateLimitAspect (@Around @RateLimited)
  |---> Layer 1: Client IP Bucket
  |---> Layer 2 (AUTH / OTP / PUBLIC): SHA-256(email / username / phone) Bucket
  |---> Layer 2 (TTS / STT): Authenticated userId Bucket (from JWT filter)
  |
  v
Bucket4j tryConsumeAndReturnRemaining(1)
  |-- consumed  --> Proceed to Controller
  +-- exhausted --> Throw RateLimitExceededException -> HTTP 429
```

### Step 1: Declare Traffic Profiles With `@RateLimited`

**Goal:** Keep rate-limit policy declarative on controller methods rather than duplicating bucket code inside business services.

Controllers annotate each endpoint with its traffic profile using `@RateLimited`:

```java
// backend/src/main/java/com/speakit/shared/aspect/RateLimited.java
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimited {
    RateLimitAction action() default RateLimitAction.PUBLIC;
}
```

**Why it works:** The aspect runs *before* `@Transactional` service methods or validation-heavy bodies, rejecting floods at the edge of the controller layer.

### Step 2: Layer Signals by Threat Model in `RateLimitAspect`

**Goal:** Match bucket keys to how each endpoint is abused.

`RateLimitAspect` resolves the client IP (`IpUtil.getClientIp(req)`) and switches on `RateLimitAction`:

```java
// backend/src/main/java/com/speakit/shared/aspect/RateLimitAspect.java
switch (action) {
    case AUTH -> {
        checkBucket("AUTH_IP_" + clientIp, RateLimitAction.AUTH);
        for (Object arg : joinPoint.getArgs()) {
            if (arg instanceof AuthRequest authReq) {
                // ... resolve email, username, or phoneNumber into identifier
                if (identifier != null) {
                    checkBucket("AUTH_USER_" + hashString(identifier), RateLimitAction.AUTH);
                }
            }
        }
    }
    case TTS -> {
        Long userId = (Long) req.getAttribute("userId");
        if (userId != null) {
            checkBucket("TTS_USER_" + userId, RateLimitAction.TTS);
        } else {
            checkBucket("TTS_IP_" + clientIp, RateLimitAction.TTS);
        }
    }
    // ... PUBLIC, OTP_VERIFY, OTP_RESEND, PASSWORD_RESET, STT, PING, LIVE_PARAM
}
```

Notice how `TTS` and `STT` reuse the `userId` attribute attached earlier by the [Redis-free JWT filter](/blog/redis-free-jwt-revocation-and-staged-signup), isolating authenticated users behind shared office NATs from one another.

### Step 3: Hash PII Keys With SHA-256 Before Caching

**Goal:** Prevent plaintext emails, usernames, or phone numbers from sitting in memory or appearing in rate-limit logs.

`RateLimitAspect` normalizes identifiers (`toLowerCase().trim()`) and hashes them via `MessageDigest.getInstance("SHA-256")` + URL-safe Base64 before building keys like `AUTH_USER_<hash>` and `PUB_EMAIL_<hash>`:

```java
// backend/src/main/java/com/speakit/shared/aspect/RateLimitAspect.java
private String hashString(String input) {
    try {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
    } catch (NoSuchAlgorithmException e) {
        return String.valueOf(input.hashCode()); // Fallback
    }
}
```

> **Gotcha:** Always normalize (`toLowerCase().trim()`) *before* hashing. Otherwise `Alice@example.com` and `alice@example.com` land in two separate buckets.

### Step 4: Probe Bucket4j Atomically and Return Wait Seconds

**Goal:** Enforce token consumption atomically and tell callers how long to wait.

```java
// backend/src/main/java/com/speakit/shared/aspect/RateLimitAspect.java
private void checkBucket(String key, RateLimitAction action) {
    Bucket bucket = rateLimitBuckets.get(key, k -> createBucketForAction(action));
    ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);

    if (!probe.isConsumed()) {
        long wait = probe.getNanosToWaitForRefill() / 1_000_000_000;
        log.warn("Rate limit hit for key: {} (Action: {})", key, action);
        throw new RateLimitExceededException("Too many requests. Please try again later.", wait);
    }
}
```

**Why it works:** `Cache.get(key, mappingFunction)` is Caffeine's atomic `computeIfAbsent` equivalent, so two concurrent threads never create competing buckets for the same key.

**How to check it worked:** On a local dev instance (untested here), send `N+1` rapid `POST /api/contact` requests with different `X-Request-ID` headers; the `(N+1)`th request should return `429 Too Many Requests` without inserting a row into `contact_submissions`.

### Step 5: Pair Rate Limits With Honeypots and Replay Caches on Public Forms

**Goal:** Stop automated spam that stays *below* rate-limit thresholds.

On `POST /api/contact`, `ContactController` layers an atomic 5-minute `X-Request-ID` replay cache (`Caffeine`), while `ContactService` silently drops filled honeypot fields (`request.getWebsite()`), deduplicates `SHA-256(email|message)` bursts, and hashes visitor IPs before persistence:

```java
// backend/src/main/java/com/speakit/contact/controller/ContactController.java
if (requestIds.asMap().putIfAbsent(requestId, Boolean.TRUE) != null) {
    log.warn("Replay detected for RequestId: {}. Blocking duplicate execution.", requestId);
    return ResponseEntity.ok(Map.of("message", "Your message has been received."));
}
```

## The Twist

Two caveats matter in production:
1. **Trusted proxy headers:** `IpUtil.getClientIp(req)` is only as trustworthy as your edge proxy. If your origin accepts direct traffic bypassing Cloudflare, an attacker can spoof `X-Forwarded-For`—which is why SpeakIt tests header sanitization with `ip-header-spoof-protection.py` (covered in [Post 07](/blog/automated-vapt-and-postman-load-testing)).
2. **Single-JVM memory:** In-memory Caffeine buckets enforce per-node limits; multi-node clusters need Bucket4j's distributed backend (PostgreSQL or Redis).

## Payoff

| Threat Vector | Defense Layer | Cost |
|---|---|---|
| **Proxy-rotated OTP / login brute force** | `AUTH_USER_<hash>` / `OTP_VERIFY_EMAIL_<hash>` | One SHA-256 hash per auth request |
| **Shared NAT false positives on TTS/STT** | `TTS_USER_<userId>` / `STT_USER_<userId>` | Relies on upstream JWT filter attribute |
| **Heap/log PII exposure** | Normalized SHA-256 keys | Slightly less human-readable warning logs |

## Try It Yourself

Compile and run a minimal Bucket4j-style token-bucket simulation in plain Java `25` using a placeholder limit of `3 requests / 2 seconds` (illustrative, not from SpeakIt):

```java
// Illustrative, not from SpeakIt
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class CompositeKeyDemo {
    static final Map<String, Integer> tokens = new ConcurrentHashMap<>();

    static String sha256(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(s.trim().toLowerCase().getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(d);
    }

    static boolean allow(String ip, String email) throws Exception {
        String ipKey = "IP_" + ip;
        String idKey = "EMAIL_" + sha256(email);
        int ipLeft = tokens.merge(ipKey, 3, (cur, def) -> cur) - 1;
        int idLeft = tokens.merge(idKey, 3, (cur, def) -> cur) - 1;
        if (ipLeft < 0 || idLeft < 0) return false;
        tokens.put(ipKey, ipLeft);
        tokens.put(idKey, idLeft);
        return true;
    }

    public static void main(String[] args) throws Exception {
        for (int i = 1; i <= 4; i++) {
            System.out.println("Attempt " + i + " (rotating IP): " + allow("198.51.100." + i, "Alice@example.com"));
        }
    }
}
```

Expect attempts 1–3 to print `true` and attempt 4 to print `false` even though the IP changed every time.

## Cliffhanger

Rate limits stop request floods, yet one legitimate `PRO_PLUS` user sending huge scripts to ElevenLabs can still burn real money if quotas or provider kill-switches fail. How do you route three voice providers, keep quotas tamper-proof when users delete history, and flip limits live without redeploying? Next up: [Post 04](/blog/multi-provider-tts-router-and-live-flags).

*Question for the comments:* How do you balance strictness on `/login` and `/otp` against false positives for teams behind corporate VPNs?
