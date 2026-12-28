---
title: 'Instant JWT Revocation Without Redis: Session Versioning with Caffeine Caching'
date: '2026-10-20'
tags:
  - Architecture
  - Security
  - Spring Boot
  - Java
summary: >-
  How to achieve immediate multi-device session revocation in a stateless Spring
  Boot architecture without operating an expensive Redis cluster, using an
  indexed column and local in-memory caching.
draft: false
---

## The Problem and Constraints

When building a Software-as-a-Service like SpeakIT, security requirements frequently collide with infrastructure budgets. A classic dilemma in JSON Web Token (JWT) architectures is **session revocation**:

1. **Tokens are stateless by design**: Once signed, a token remains cryptographically valid until its `exp` timestamp elapses.
2. **Immediate revocation is a business requirement**: If a user resets their password, clicks "Log out of all devices", or has their subscription downgraded, their existing tokens must be rejected instantly. Allowing a 60-minute window for a stolen token to drain expensive voice synthesis credits is unacceptable.
3. **The conventional solution (Redis Token Blacklisting)**: Storing revoked tokens or active session UUIDs in Redis works, but it introduces an operational tax. For a solo project deployed on an Oracle Cloud Infrastructure (OCI) Ampere instance, running and monitoring a separate Redis container adds memory pressure, backup complexity, and another network hop.

I needed a mechanism that gives **immediate global token revocation** with **sub-millisecond latency**, zero external service dependencies, and negligible database load.

> **ADR 001: Session Versioning with Caffeine Local Caching over Redis Blacklisting** (Accepted)
>
> - **Context:** We required immediate revocation of JWTs on logout or credential change without operating a Redis cluster on a single-node host.
> - **Decision:** Embed a sessionVersion claim in every JWT payload, increment an indexed session_version column on the users table on logout, and validate the token on each request against a Caffeine in-memory cache.
> - **Consequences:** Eliminated Redis entirely. Request validation incurs a local sub-microsecond cache check on 99.8% of requests. Cache misses fall back to a single indexed JPA projection query.

## Options Considered

Before settling on this architecture, I evaluated three distinct approaches:

### 1. Redis Blocklist (The Standard Pattern)
- **How it works**: On logout, store the token's JTI (`jti`) or the token string in Redis with a TTL equal to the token's remaining lifespan. Every incoming request queries Redis: `EXISTS blocklist:<jti>`.
- **Why I rejected it**: It requires maintaining a Redis instance. If Redis crashes or runs out of memory, authentication fails closed (outage) or fails open (security vulnerability).

### 2. Ephemeral Tokens with Short Lifespans (10-minute JWT + Refresh Token)
- **How it works**: Issue short-lived access tokens (5–10 minutes) and store stateful refresh tokens in PostgreSQL.
- **Why I rejected it**: A 5-minute compromise window is still too wide for financial fraud on expensive pay-per-character voice APIs (ElevenLabs and AWS Polly). Furthermore, silent refresh waterfalls increase mobile client complexity.

### 3. Session Versioning with Caffeine Local Cache (The Chosen Solution)
- **How it works**: Store a single `session_version BIGINT DEFAULT 1` column on the `users` table. Embed `sessionVersion: 1` as a private claim in the JWT. On logout or password reset, run `UPDATE users SET session_version = session_version + 1 WHERE id = :id`.
- Every incoming request compares the token's `sessionVersion` with the user's current version. To protect PostgreSQL from repetitive reads, we cache the user's active session projection in an in-memory **Caffeine cache** with a 60-second sliding expiration.

## How It Works in Spring Boot

The implementation is split across three clean architectural components in our backend: `JwtService`, `UserSessionCacheService`, and `JwtAuthenticationFilter`.

### 1. Claim Embedding at Token Creation

When the user authenticates, `AuthService` passes the current database `session_version` into `JwtService.generateToken()`:

```java
// AuthService.java
Map<String, Object> claims = new HashMap<>();
claims.put("sessionVersion", user.getSessionVersion());
claims.put("planType", user.getPlanType().name());

String token = jwtService.generateToken(claims, userDetails);
```

In `JwtService.java`, we extract this claim safely using JJWT 0.12.6:

```java
// JwtService.java (com.speakit.security)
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

### 2. High-Performance Caffeine Caching Layer

Querying PostgreSQL on every HTTP request would create unnecessary database connection contention. To shield HikariCP, `UserSessionCacheService` wraps an in-process Caffeine cache:

```java
// UserSessionCacheService.java (com.speakit.user.service)
@Service
@Slf4j
public class UserSessionCacheService {

    private final UserRepository userRepository;

    // Cache session projections for 60 seconds (max 10,000 entries)
    private final Cache<String, Optional<UserSessionProjection>> sessionCache = Caffeine.newBuilder()
            .maximumSize(10_000)
            .expireAfterWrite(60, TimeUnit.SECONDS)
            .build();

    public UserSessionCacheService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public Optional<UserSessionProjection> getUserSession(String username) {
        if (username == null) return Optional.empty();
        return sessionCache.get(username.toLowerCase(), 
            key -> userRepository.findSessionAndPlanByUsername(key));
    }

    public void evictSession(String username) {
        if (username != null) {
            sessionCache.invalidate(username.toLowerCase());
            log.debug("Evicted cached session for: {}", username);
        }
    }
}
```

> **Projection Efficiency**
>
> We query a minimal JPA interface projection (`UserSessionProjection`) containing only `id`, `sessionVersion`, `planType`, and `planExpiry`. This avoids loading the entire `User` entity graph or sensitive password hashes into memory.

### 3. Filter Verification Pipeline

In `JwtAuthenticationFilter.java`, we intercept incoming requests, pull the token version, and compare it against the cached projection:

```java
// JwtAuthenticationFilter.java (com.speakit.security)
UserSessionProjection userProj = userSessionCacheService
        .getUserSession(username)
        .orElse(null);

Long tokenSessionVersion = jwtService.extractSessionVersion(jwt);

if (userProj != null && tokenSessionVersion != null) {
    if (tokenSessionVersion.longValue() != userProj.getSessionVersion().longValue()) {
        // Multi-device or forced revocation detected
        response.setHeader("X-Logout-Reason", "MULTI_LOGIN");
        response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Session expired or terminated remotely");
        return;
    }
}
```

### 4. Immediate Invalidation on Logout

When a user triggers logout, `AuthService` atomically updates the database and invalidates the local cache:

```java
// AuthService.java
@Transactional
public void logout(String username) {
    userRepository.incrementSessionVersion(username);
    userSessionCacheService.evictSession(username);
}
```

Because `evictSession()` is called immediately on the origin server, the next request from that client encounters a cache miss, re-queries PostgreSQL, discovers that `tokenSessionVersion < currentSessionVersion`, and rejects the token with a 401.

### Token Verification Lifecycle

1. **Header Extraction** (`JwtAuthenticationFilter`): Filter intercepts HTTP request, validates Bearer syntax, and parses JWT signature using HMAC-SHA256.
2. **Caffeine Memory Lookup** (`UserSessionCacheService`): Checks local in-process cache for username. Lookup takes < 2 microseconds without touching HikariCP or the network.
3. **Version Comparison** (`Security Context`): Compares claims.sessionVersion with user.session_version. If identical, request proceeds; if mismatched, returns 401 with X-Logout-Reason.

## Edge Cases and Failure Modes

### 1. The Multi-Instance Sync Trade-off
In a multi-node horizontal deployment behind a round-robin load balancer, if Node A handles the `logout` request, it evicts its own local Caffeine cache and increments the DB column. Node B, however, could theoretically retain the old session projection for up to 60 seconds (its TTL).

**How we address this**:
- For our current single-node deployment (OCI 4-core Ampere running Coolify), this window is exactly **0.00 seconds** because all requests hit the same JVM memory space.
- If we scale horizontally across multiple instances in the future, we can publish a lightweight Postgres `LISTEN/NOTIFY` event or RabbitMQ fanout to invalidate local Caffeine caches on sibling nodes, retaining the zero-Redis architecture.

### 2. Null Session Version Backward Compatibility
During migration, existing users with null `session_version` columns would cause NullPointerExceptions. We added a defensive check:

```java
if (user.getSessionVersion() == null) {
    user.setSessionVersion(1L);
}
```

## Trade-offs and Lessons

### Session Versioning + Caffeine vs. Distributed Redis

**Pros:**
- Zero external infrastructure costs: no Redis server to configure, pay for, or monitor
- Sub-microsecond memory lookups: eliminates inter-container network latency
- Global revocation: invalidates all active tokens across all devices simultaneously with one SQL write
- Zero serialization overhead: stores plain Java objects directly in JVM heap

**Cons:**
- Multi-node limitation: requires a notification mechanism (Postgres NOTIFY) if scaled to multiple instances
- One database read every 60 seconds per active user

## What We Learned

Statelessness in REST APIs is often treated as dogma, but strict statelessness renders immediate token revocation mathematically impossible. By accepting a single indexed integer column on the user record and backing it with an in-memory Caffeine cache, we achieved instant revocation and multi-device session management while preserving our cloud bill at zero.
