---
title: "Instant JWT Revocation Without Redis (and Staged Signups Before users)"
date: 2026-12-13
tags:
  - java
  - spring-boot
  - security
  - jwt
summary: "How SpeakIt stops username squatting with pending_registrations and revokes JWTs immediately without Redis using session_version, Caffeine, and a stale-cache DB double-check."
draft: false
---

> **TL;DR:** Unverified signups stay out of `users` in `pending_registrations` with hashed OTPs and a 5-attempt cap. Verified sessions carry a `sessionVersion` claim checked against a 60-second Caffeine projection—with a fresh DB double-check on mismatch so logouts and multi-login evictions take effect immediately without Redis.

## The Backstory: Why Clicking "Log Out" Doesn't Actually Revoke a JWT

Standard stateless JWTs have an embarrassing secret: clicking **Log out** doesn't actually invalidate the token. Until its expiration timestamp arrives, anyone holding that signed string can keep calling your API.

Right alongside that sits a quieter signup bug: if you insert unverified users straight into `users`, anyone who abandons an OTP screen permanently squats on that username.

## Stakes

If your app handles paid quotas, private audio history, or password resets, "wait for the JWT to expire" is not a security model. And if you are running on a lean single-node VM, standing up and securing a Redis cluster *just* for a token denylist adds operational weight you probably do not want.

At the same time, keeping `users` strictly for verified accounts eliminates an entire class of `WHERE email_verified = true` bugs across billing, quotas, and [account deletion](/blog/dpdp-account-deletion-and-post-commit-r2-purge).

## The Naive Approach (and Where It Breaks)

1. **Naive signup:** `INSERT INTO users (..., email_verified = false)` on `/register`. Result: typo'd or abandoned signups lock real users out of usernames, and plaintext OTP columns expose codes on any read-only SQL leak.
2. **Naive JWT auth:** Trust the JWT signature alone, or query the full `User` entity from PostgreSQL on every single request. Result: trusting signature alone prevents logout/password-reset revocation, while querying PostgreSQL on every request hammers HikariCP.

## The Build: Staged Signups + Redis-Free Revocation

**Prerequisites:** Spring Boot `4.1.1`, Spring Security, JJWT, Caffeine, and PostgreSQL (`speakit_user` schema from [Post 01](/blog/speakit-five-schema-monolith)).

```text
Client (Web/iOS)         JwtAuthenticationFilter     UserSessionCache (60s)      PostgreSQL
  |--- JWT (ver=2) ------------->|                        |                         |
  |                              |--- getUserSession ---->|                         |
  |                              |<-- cached ver=2 -------|                         |
  |  [if tokenVer == cachedVer]  |                        |                         |
  |<-- Authenticated ------------|                        |                         |
  |  [if mismatch]               |--- evictSession ------>|                         |
  |                              |--- findSessionAndPlanByUsername ---------------->|
  |                              |<-- db ver=3 -------------------------------------|
  |<-- 401 X-Logout-Reason: MULTI_LOGIN                                             |
```

### Step 1: Stage Unverified Signups in `pending_registrations`

**Goal:** Keep `users` 100% verified and prevent abandoned signups from squatting on usernames.

In `AuthService.register(AuthRequest)`, SpeakIt checks `UserRepository` for existing email/username/phone, then checks `PendingRegistrationRepository` only for *active, non-expired* `PENDING` rows belonging to a different email:

```java
// backend/src/main/java/com/speakit/auth/service/AuthService.java
var pendingByUsername = pendingRegistrationRepository
        .findFirstByUsernameIgnoreCaseAndStatusOrderByCreatedAtDesc(sanitizedUsername, "PENDING");
if (pendingByUsername.isPresent()
        && !pendingByUsername.get().getEmail().equalsIgnoreCase(sanitizedEmail)) {
    if (pendingByUsername.get().getExpiresAt().isAfter(LocalDateTime.now())) {
        throw new BusinessException("Username already taken");
    }
}

pendingRegistrationRepository.expireActiveRegistrationsForEmail(sanitizedEmail);
```

Next, `AuthService` generates an OTP via `UserService.generateSecureOtp()`, hashes it with `UserService.hashOtp(rawOtp)`, encodes the password, sets `attemptsRemaining(5)`, and saves a `PendingRegistration` row before emailing the code asynchronously.

**Why it works:** Same-email retries immediately expire older OTPs, expired abandoned signups stop blocking usernames, and plaintext OTPs never touch PostgreSQL.

**How to check it worked:** Register twice with the same email; the first OTP fails verification while the second succeeds and promotes one row into `users` inside `@Transactional AuthService.verifyEmail()`.

### Step 2: Support Multi-Identifier Login Safely

**Goal:** Let users sign in with username, email, or phone number without duplicating auth logic.

`AuthService.login(AuthRequest)` chains `Optional.or(...)` across `UserRepository` lookups (including normalized 7–15 digit phone variants), then enforces `user.isActive()`, `emailVerified`, and `passwordEncoder.matches(...)`:

```java
// backend/src/main/java/com/speakit/auth/service/AuthService.java
var user = userRepository.findByUsername(sanitizedIdentifier)
        .or(() -> userRepository.findByEmail(sanitizedIdentifier))
        .or(() -> userRepository.findByPhoneNumber(rawIdentifier))
        .or(() -> {
            if (digitsOnly.length() >= 7 && digitsOnly.length() <= 15) {
                return userRepository.findByPhoneNumber("+" + digitsOnly)
                        .or(() -> userRepository.findByPhoneNumber(digitsOnly))
                        .or(() -> userRepository.findByPhoneNumberSuffix(digitsOnly));
            }
            return Optional.empty();
        })
        .orElseThrow(() -> new BadCredentialsException("Bad credentials"));
```

### Step 3: Stamp `sessionVersion` Into Every JWT

**Goal:** Bind every issued token to a monotonically increasing integer on `User`.

When `AuthService` issues a token, `JwtService` embeds `sessionVersion` in the claims and reads it back safely as a `Long`:

```java
// backend/src/main/java/com/speakit/security/JwtService.java
@Nullable
public Long extractSessionVersion(String token) {
    return extractClaim(token, claims -> {
        Object version = claims.get("sessionVersion");
        if (version instanceof Number) {
            return ((Number) version).longValue();
        }
        return null;
    });
}
```

**Why it works:** Any token missing `sessionVersion` or carrying an older number can be rejected deterministically without storing individual token IDs.

### Step 4: Cache a Narrow Projection in `UserSessionCacheService`

**Goal:** Avoid hitting PostgreSQL on every API call while keeping cache memory bounded.

`UserSessionCacheService` caches `Optional<UserSessionProjection>` (just ID, role, active flag, `sessionVersion`, and plan fields) in Caffeine for 60 seconds, capped at 10,000 entries:

```java
// backend/src/main/java/com/speakit/user/service/UserSessionCacheService.java
private final Cache<String, Optional<UserSessionProjection>> sessionCache = Caffeine.newBuilder()
        .maximumSize(10_000)
        .expireAfterWrite(60, TimeUnit.SECONDS)
        .build();

public Optional<UserSessionProjection> getUserSession(String username) {
    if (username == null) {
        return Optional.empty();
    }
    return sessionCache.get(username.toLowerCase(),
            key -> userRepository.findSessionAndPlanByUsername(key));
}
```

### Step 5: Handle the Stale-Cache Race in `JwtAuthenticationFilter`

**Goal:** Never trust a stale 60-second cache mismatch blindly, and surface clear multi-login eviction signals.

`JwtAuthenticationFilter` extracts the token from `Authorization: Bearer ...` (iOS) or the `speakit_auth` `HttpOnly` cookie (web). When `tokenSessionVersion` differs from the cached projection, it evicts the cache and re-reads PostgreSQL once before rejecting:

```java
// backend/src/main/java/com/speakit/security/JwtAuthenticationFilter.java
if (tokenSessionVersion.longValue() != cachedVersion.longValue()) {
    userSessionCacheService.evictSession(username);
    UserSessionProjection freshProj = userRepository.findSessionAndPlanByUsername(username).orElse(null);
    Long dbVersion = (freshProj != null) ? freshProj.getSessionVersion() : null;
    if (freshProj != null && dbVersion != null
            && tokenSessionVersion.longValue() != dbVersion.longValue()) {
        response.setHeader("X-Logout-Reason", "MULTI_LOGIN");
        response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Multiple logins detected");
        return;
    }
    userProj = freshProj;
}
```

Notice what else happens on success: `JwtAuthenticationFilter` sets `userId`, `planType`, `subscriptionStatus`, and `planExpiry` as `HttpServletRequest` attributes, which downstream [rate limiting](/blog/composite-rate-limiting-bucket4j-aop) and [TTS entitlement checks](/blog/multi-provider-tts-router-and-live-flags) reuse without re-querying `users`.

**How to check it worked:** Log in on Client A, log in again or call `POST /api/auth/logout` on Client B (`userRepository.incrementSessionVersion(username)` + `evictSession`), then replay Client A's token. Expect `401` with `X-Logout-Reason: MULTI_LOGIN`.

## The Twist

Here is the subtle trade-off with a local Caffeine cache: **on a single JVM instance, revocation is instantaneous**, because `logout()` and `login()` call `evictSession(username)` in the same process. **If you scale horizontally to 2+ backend replicas**, Node B's Caffeine cache won't know Node A incremented `session_version` until Node B's 60-second TTL expires—unless you broadcast evictions via PostgreSQL `LISTEN/NOTIFY` or move the session version cache to Redis.

> **Gotcha:** Don't forget WebSockets! `AuthService.logout()` also calls `webSocketConfig.notifyLogout(username)` so active real-time connections close immediately instead of staying open after HTTP tokens are revoked.

## Payoff

| Metric | Outcome | Cost |
|---|---|---|
| **Infrastructure** | Zero Redis cluster to run or secure | Single-node instant eviction; 60s window if multi-node |
| **DB pressure** | Steady-state auth checks hit Caffeine (`0` SQL queries) | 1 extra projection query on version mismatch |
| **`users` hygiene** | 100% verified accounts in `users` | Extra `pending_registrations` table + periodic purge |

## Try It Yourself

Test the stale-cache double-check pattern in a plain Java `25` scratch class (illustrative, not from SpeakIt):

```java
// Illustrative, not from SpeakIt
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class SessionVersionDemo {
    static final Map<String, Long> db = new ConcurrentHashMap<>(Map.of("alex", 1L));
    static final Map<String, Long> cache = new ConcurrentHashMap<>(Map.of("alex", 1L));

    static boolean isValid(String user, long tokenVer) {
        long cached = cache.getOrDefault(user, -1L);
        if (tokenVer == cached) return true;
        cache.remove(user);
        long fresh = db.getOrDefault(user, -1L);
        cache.put(user, fresh);
        return tokenVer == fresh;
    }

    public static void main(String[] args) {
        System.out.println("Before logout: " + isValid("alex", 1L)); // true
        db.put("alex", 2L);
        cache.remove("alex"); // single-node logout/login evicts local cache
        System.out.println("After logout (tokenVer=1): " + isValid("alex", 1L)); // false
        System.out.println("New token (tokenVer=2): " + isValid("alex", 2L)); // true
    }
}
```

## Cliffhanger

Now every authenticated request carries a verified `userId` and `planType`, and unauthenticated routes like `/login`, `/verify-email`, and `/contact` sit exposed on the public internet. How do you stop an attacker from rotating 50 proxy IPs to brute-force a user's 6-digit OTP—without locking out 30 coworkers sharing one office NAT? That is [Post 03](/blog/composite-rate-limiting-bucket4j-aop).

*Question for the comments:* At what scale or replica count would you switch from local Caffeine + `session_version` to Redis?
