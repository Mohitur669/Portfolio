---
title: "Defense-in-Depth Rate Limiting: Composite Identity, Bucket4j, and AOP in Spring Boot"
date: 2026-10-18
tags:
  - Security
  - Spring Boot
  - Architecture
  - FinOps
summary: "Why single-IP rate limiting fails against proxy rotation and corporate NATs—and how SpeakIT enforces composite IP, hashed-identity, and userId token buckets with Bucket4j and Spring AOP."
draft: false
---

## The Backstory: Why IP-Only Rate Limiting Breaks

When we first added rate limiting to SpeakIT, we started with the simplest pattern: one Bucket4j token bucket per client IP address. That lasted right until we tested two real-world scenarios:

1. **Proxy-rotated brute forcing:** An attacker trying to guess a user's 6-digit OTP or brute-force a password doesn't send 1,000 requests from one IP. They rotate through residential proxies—sending 2 requests per IP—and sail straight past an IP-only limit.
2. **Corporate & campus NAT collisions:** Conversely, 30 legitimate users sharing one university or office Wi-Fi gateway all appear under the same public IP. If one user triggers heavy TTS synthesis, an IP-only limit throttles everyone else in the building.

To defend against both abuse and collateral damage, we built `RateLimitAspect.java`: a Spring AOP aspect backed by Caffeine and Bucket4j that layers IP buckets, SHA-256-hashed identity buckets, and authenticated `userId` buckets depending on the endpoint's traffic profile.

## Step 1: Declare Traffic Profiles With `@RateLimited`

Rather than scattering Bucket4j boilerplate across controllers, endpoints declare their policy with a single annotation (`AUTH`, `PUBLIC`, `OTP_VERIFY`, `OTP_RESEND`, `PASSWORD_RESET`, `TTS`, `STT`, `PING`, `LIVE_PARAM`):

```java
// RateLimited.java
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimited {
    RateLimitAction action() default RateLimitAction.PUBLIC;
}
```

## Step 2: Extract Multiple Signals per Action in `RateLimitAspect.java`

`RateLimitAspect.java` intercepts every `@RateLimited` method with `@Around`, extracts the real client IP via `IpUtil.getClientIp(req)`, and switches on `RateLimitAction` to enforce action-specific bucket layers:

```java
// RateLimitAspect.java
@Around("@annotation(com.speakit.shared.aspect.RateLimited)")
public Object enforceRateLimit(ProceedingJoinPoint joinPoint) throws Throwable {
    HttpServletRequest req = ((ServletRequestAttributes) RequestContextHolder.currentRequestAttributes()).getRequest();
    MethodSignature signature = (MethodSignature) joinPoint.getSignature();
    RateLimited rateLimited = signature.getMethod().getAnnotation(RateLimited.class);
    RateLimitAction action = rateLimited.action();

    String clientIp = extractRealIp(req);

    switch (action) {
        case PUBLIC -> {
            checkBucket("PUB_IP_" + clientIp, RateLimitAction.PUBLIC);
            for (Object arg : joinPoint.getArgs()) {
                if (arg instanceof ContactRequest contactReq && contactReq.getEmail() != null && !contactReq.getEmail().isEmpty()) {
                    checkBucket("PUB_EMAIL_" + hashString(contactReq.getEmail().toLowerCase().trim()), RateLimitAction.PUBLIC);
                }
            }
        }
        case AUTH -> {
            checkBucket("AUTH_IP_" + clientIp, RateLimitAction.AUTH);
            for (Object arg : joinPoint.getArgs()) {
                if (arg instanceof AuthRequest authReq) {
                    String identifier = resolveIdentifier(authReq);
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
        // OTP_VERIFY, OTP_RESEND, PASSWORD_RESET, STT, PING, LIVE_PARAM...
    }
    return joinPoint.proceed();
}
```

Notice how each action adapts to its threat model:
- `AUTH` checks whichever login identifier the caller supplied (`email`, `username`, or `phoneNumber`) *in addition* to the client IP.
- `OTP_VERIFY`, `OTP_RESEND`, and `PASSWORD_RESET` pair IP buckets with hashed email/principal buckets so rotating IPs cannot mail-bomb a victim's inbox or brute-force their OTP.
- `TTS` and `STT` key off the `userId` request attribute set by `JwtAuthenticationFilter`, isolating authenticated users behind shared office NATs from each other.

## Step 3: Hash PII Keys Before Storing Buckets in Caffeine

Storing plaintext emails or phone numbers as cache keys creates unnecessary PII exposure in heap dumps and warning logs. `RateLimitAspect.java` normalizes identifiers (`toLowerCase().trim()`) and hashes them with SHA-256 (`Base64.getUrlEncoder().withoutPadding()`) before building keys like `AUTH_USER_<hash>`:

```java
// RateLimitAspect.java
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

## Step 4: Probe Token Buckets Atomically and Return Wait Times

`checkBucket(String key, RateLimitAction action)` retrieves or lazily constructs a `Bucket` inside the Caffeine `Cache<String, Bucket>` and consumes one token via `tryConsumeAndReturnRemaining(1)`:

```java
// RateLimitAspect.java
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

Each `RateLimitAction` maps to its own capacity and refill policy in `RateLimitConfig`. When exhausted, `RateLimitAspect` calculates `wait` seconds from `getNanosToWaitForRefill()` and throws `RateLimitExceededException`, which the global exception handler translates into `429 Too Many Requests` with retry timing.

## Lessons & Trade-offs

- **Composite keys close blind spots:** IP-only limits fail against proxy rotation; identity-only limits fail against credential stuffing across many accounts. Checking both stops both attack patterns.
- **Single-node vs. distributed:** Caffeine + Bucket4j gives zero-latency in-memory enforcement on a single backend instance; scaling horizontally across multiple nodes would simply swap the Caffeine backend for Bucket4j's PostgreSQL or Redis proxy.
