---
title: >-
  Defense-in-Depth Rate Limiting: Composite Identity, Bucket4j, and AOP in
  Spring Boot
date: '2026-10-18'
tags:
  - Security
  - Spring Boot
  - Architecture
  - FinOps
summary: >-
  Why single-signal IP rate limiting fails against modern credential stuffing
  and bot rotation, and how we built a three-layer token-bucket defense using
  Bucket4j and AspectJ in Spring Boot.
draft: false
---

## The Problem and Constraints

In any web application that interfaces with pay-as-you-go third-party APIs—like text-to-speech engines (AWS Polly, ElevenLabs, Sarvam AI)—uncontrolled traffic velocity is not merely a denial-of-service annoyance; it is an immediate financial liability.

Most tutorials advise implementing IP-based rate limiting via a standard servlet filter. In production, this naive approach fails against three common vectors:

1. **Carrier-Grade NAT (CGNAT) and Office Networks**: Hundreds of legitimate mobile users or enterprise employees share a single public IPv4 address. An aggressive per-IP limit blocks innocent users during peak hours.
2. **IP Rotation and Distributed Proxies**: Automated botnets rotate residential proxies or mobile VPNs for every HTTP request. If your rate limiter keys solely on `request.getRemoteAddr()`, a distributed attack never consumes more than 1 token per IP while draining thousands of synthesis credits from your downstream AI account.
3. **Credential Stuffing on Known Accounts**: Attackers rotate IPs to brute-force a single user's password without ever tripping a single-IP threshold.

We needed a defense-in-depth rate limiting system that evaluates **multiple concurrent signals** (IP, device fingerprint, and identity hashes) declaratively at the method boundary.

## Options Considered

### 1. Reverse Proxy / Cloudflare Edge Rate Limiting
- **Pros**: Drops abusive traffic before it reaches origin servers.
- **Cons**: Cloudflare's free and lower-tier plans limit rules to simple path + IP combinations. They cannot inspect encrypted request payloads (e.g., matching the specific `email` field inside an encrypted JSON body during password reset) and cannot dynamically enforce different quotas for Free vs. Pro tier subscribers.

### 2. Spring Cloud Gateway with Redis Token Buckets
- **Pros**: Scalable across distributed services.
- **Cons**: Requires running a dedicated gateway service and Redis instance. In a modular monolith, introducing a gateway layer adds operational complexity and unnecessary latency hops.

### 3. Declarative AOP with Bucket4j & Composite Identity (The Chosen Architecture)
- **How it works**: Annotate sensitive controller endpoints with `@RateLimited(action = RateLimitAction.AUTH)` and enforce limits using an AspectJ `@Around` aspect.
- The aspect inspects three distinct signal layers in order:
  1. **Layer 1: IP Bucket**: Shields against basic script-kiddie volumetric floods.
  2. **Layer 1.5: Device Fingerprint Bucket**: Hashes client headers (`User-Agent`, `Accept-Language`, `Sec-CH-UA`, `Sec-CH-UA-Platform`) using SHA-256 to track clients across IP rotations.
  3. **Layer 2: Identity Bucket**: Hashes the target user email or username extracted directly from the request DTO argument.

> **ADR 002: Multi-Layer Rate Limiting via Spring AOP and Bucket4j** (Accepted)
>
> - **Context:** IP-only rate limiting failed to prevent distributed credential stuffing and proxy-rotated API exhaustion.
> - **Decision:** Implement a custom @RateLimited annotation and AspectJ aspect that evaluates IP, client device fingerprint, and payload identity hashes against Caffeine-backed Bucket4j token buckets.
> - **Consequences:** Full visibility into authentication, OTP, and TTS endpoints. Memory usage is bounded by Caffeine eviction policies (CWE-770 defense), preventing memory leaks from random IP spoofing.

## Implementation Details

### 1. Custom Annotation & Actions

We define an enum of rate-limited actions, each mapped to specific burst capacities and refill rates:

```java
// RateLimitAction.java (com.speakit.shared.aspect)
public enum RateLimitAction {
    AUTH,           // Login & registration
    TTS,            // Speech synthesis (expensive downstream API)
    STT,            // Speech-to-text audio upload
    OTP_VERIFY,     // One-time passcode check (anti-brute-force)
    OTP_RESEND,     // SMS / email resend cooldown
    PASSWORD_RESET, // Mail-bombing prevention
    PING,           // Health checks
    PUBLIC          // Contact forms
}
```

Endpoints declare their rate limit requirement cleanly:

```java
@PostMapping("/login")
@RateLimited(action = RateLimitAction.AUTH)
public ResponseEntity<AuthResponse> login(@Valid @RequestBody AuthRequest request) {
    return ResponseEntity.ok(authService.login(request));
}
```

### 2. Multi-Signal Aspect Enforcement

In `RateLimitAspect.java`, the aspect intercepts the method execution, extracts all three signals, and verifies them sequentially:

```java
// RateLimitAspect.java (com.speakit.shared.aspect)
@Aspect
@Component
@Slf4j
public class RateLimitAspect {

    private final Cache<String, Bucket> rateLimitBuckets;
    private final RateLimitConfig rateLimitConfig;

    @Around("@annotation(com.speakit.shared.aspect.RateLimited)")
    public Object enforceRateLimit(ProceedingJoinPoint joinPoint) throws Throwable {
        HttpServletRequest req = ((ServletRequestAttributes) RequestContextHolder
                .currentRequestAttributes()).getRequest();

        MethodSignature signature = (MethodSignature) joinPoint.getSignature();
        RateLimited annotation = signature.getMethod().getAnnotation(RateLimited.class);
        RateLimitAction action = annotation.action();

        String clientIp = extractRealIp(req);
        String deviceFp = extractDeviceFingerprint(req);

        switch (action) {
            case AUTH -> {
                // Layer 1: Per-IP burst protection
                checkBucket("AUTH_IP_" + clientIp, RateLimitAction.AUTH);

                // Layer 1.5: Device fingerprint (detects bot IP rotation)
                checkBucket("AUTH_DEV_" + deviceFp, RateLimitAction.AUTH);

                // Layer 2: Per-user target protection (detects credential stuffing)
                for (Object arg : joinPoint.getArgs()) {
                    if (arg instanceof AuthRequest authReq) {
                        String identifier = authReq.getEmail() != null 
                            ? authReq.getEmail().toLowerCase().trim() 
                            : authReq.getUsername();
                        if (identifier != null) {
                            String idHash = hashString(identifier);
                            checkBucket("AUTH_USER_" + idHash, RateLimitAction.AUTH);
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
            // ... OTP, Password Reset, etc.
        }

        return joinPoint.proceed();
    }
}
```

### 3. Preventing Unbounded Memory Growth (CWE-770)

A subtle vulnerability in many in-memory rate limiters is **state exhaustion**: an attacker sends millions of requests with random, spoofed IP headers, generating millions of entries in a `ConcurrentHashMap` until the JVM runs out of heap space.

We prevent this by wrapping all Bucket4j token buckets in an in-memory **Caffeine cache** configured with maximum entry limits and time-to-idle eviction:

```java
// RateLimitConfig.java (com.speakit.config)
@Bean
public Cache<String, Bucket> rateLimitBuckets() {
    return Caffeine.newBuilder()
            .maximumSize(100_000)
            .expireAfterAccess(30, TimeUnit.MINUTES)
            .build();
}
```

When a bucket is evaluated, `rateLimitBuckets.get(key, k -> createBucketForAction(action))` creates the bucket on first access and reuses it until eviction.

> **Downstream Proxy Header Spoofing**
>
> Never trust raw `X-Forwarded-For` headers without validating the upstream proxy. If your application runs behind Cloudflare or Traefik, configure Tomcat with `server.forward-headers-strategy=FRAMEWORK` so that only verified proxy IPs can set `request.getRemoteAddr()`.

### 4. Device Fingerprint Generation

To track automated scripts across IP rotations, we compute a SHA-256 hash across browser signature headers:

```java
private String extractDeviceFingerprint(HttpServletRequest request) {
    StringBuilder fp = new StringBuilder();
    fp.append(request.getHeader("User-Agent")).append("|");
    fp.append(request.getHeader("Accept-Language")).append("|");
    fp.append(request.getHeader("Accept-Encoding")).append("|");
    fp.append(request.getHeader("Sec-CH-UA")).append("|");
    fp.append(request.getHeader("Sec-CH-UA-Platform"));
    return hashString(fp.toString());
}
```

If an attacker uses a headless cURL or Python script with default headers and rotates through 10,000 proxies, every single request generates the identical `AUTH_DEV_<hash>` fingerprint. The limiter exhausts the device bucket on the 3rd attempt, terminating the attack regardless of IP rotation.

### Rate Limit Evaluation Cascade

1. **Layer 1: IP Check** (`Network Shield`): Extracts trusted client IP from proxy headers. Checks AUTH_IP bucket (3 requests per minute capacity).
2. **Layer 1.5: Fingerprint Check** (`Device Shield`): Calculates SHA-256 of User-Agent and Client Hints. Neutralizes botnets that cycle proxies but keep the same client headers.
3. **Layer 2: Identity Check** (`Credential Shield`): Hashes target email address. Prevents distributed brute-force attacks against a single user account across 1,000 different IPs.

## Edge Cases and Failure Modes

1. **Shared Headless User Agents**: If multiple legitimate users both use identical default settings (e.g., standard Chrome on Windows without extensions), their device fingerprint will match. However, the fingerprint bucket has a generous capacity and refills rapidly; it is calibrated to block script velocity, not concurrent humans.
2. **Bucket Refill Synchronization**: Bucket4j uses atomic memory primitives (CAS operations) rather than locks, ensuring zero lock contention even under high thread concurrency with Java 21 Virtual Threads.

## Trade-offs and Lessons

### Multi-Layer AOP Limiting vs. Simple Gateway Filter

**Pros:**
- Declarative: Adding rate protection requires only an @RateLimited annotation
- Granular context: Inspects body arguments (DTO fields) directly, impossible at gateway proxies
- Zero infrastructure cost: In-process token buckets avoid external Redis round-trips
- Resilient to proxy rotation: Device and identity layers catch attacks that bypass IP limits

**Cons:**
- Process memory bound: Resets on application restart (unless backed by remote store)
- Small CPU overhead for SHA-256 hashing on incoming authentication requests

## What We Learned

Security rate limiting must reflect the actual abuse vectors of modern web applications. Relying exclusively on IP addresses gives false comfort while leaving credential endpoints vulnerable to low-and-slow proxy attacks. By combining IP, device signatures, and payload identity hashes at the aspect layer, we built an unbypassable shield around our cloud bill.
