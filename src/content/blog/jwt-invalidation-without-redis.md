---
title: "Instant JWT Revocation Without Redis: Session Versioning with Caffeine Caching"
date: 2026-10-20
tags:
  - Architecture
  - Security
  - Spring Boot
  - Java
summary: "Why stateless JWTs fail the moment you need instant logout—and how SpeakIT revokes tokens immediately without Redis using sessionVersion, Caffeine, and stale-cache double-checking."
draft: false
---

## The Backstory: The Stateless JWT Trap

When we first shipped authentication in SpeakIT, we used standard stateless JWTs. On paper, stateless tokens look ideal: no session store, no extra infrastructure, and trivial horizontal scaling. Then reality hit in three places:

1. **Logout didn't actually log users out:** Clearing the cookie on the frontend left the JWT cryptographically valid until its expiration timestamp. Anyone who copied the token—or another tab still holding it—could keep calling the API.
2. **Password resets left old sessions alive:** Changing a password didn't revoke compromised tokens issued five minutes earlier.
3. **Single-session / multi-login enforcement:** We wanted a new login to evict older sessions cleanly, returning an explicit `X-Logout-Reason: MULTI_LOGIN` header so the UI could explain *why* the old tab was signed out.

The textbook answer is "spin up Redis and maintain a token denylist." On a lean ARM64 server, operating, securing, and monitoring an extra Redis cluster just for session revocation felt like unnecessary operational weight. Instead, we built instant JWT revocation using a `session_version` column on `users`, an in-memory Caffeine cache (`UserSessionCacheService.java`), and a stale-cache double-check inside `JwtAuthenticationFilter.java`.

## Step 1: Embed and Extract `sessionVersion` in `JwtService.java`

When issuing a token during login, `AuthService.java` stamps the user's current `sessionVersion` into the JWT claims. `JwtService.java` signs the payload with HS256 and extracts the numeric claim safely:

```java
// JwtService.java
public String generateToken(Map<String, Object> extraClaims, UserDetails userDetails) {
    return Jwts.builder()
            .claims(extraClaims)
            .subject(userDetails.getUsername())
            .issuedAt(Date.from(Instant.now()))
            .expiration(Date.from(Instant.now().plusMillis(jwtExpiration)))
            .signWith(getSignInKey(), Jwts.SIG.HS256)
            .compact();
}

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

## Step 2: Cache a Narrow `UserSessionProjection` in `UserSessionCacheService.java`

Querying PostgreSQL on every single API request to check `session_version` would bottleneck HikariCP under load. `UserSessionCacheService.java` wraps `UserRepository.findSessionAndPlanByUsername` in a Caffeine cache with a 60-second TTL and a 10,000-entry cap:

```java
// UserSessionCacheService.java
private final Cache<String, Optional<UserSessionProjection>> sessionCache = Caffeine.newBuilder()
        .maximumSize(10_000)
        .expireAfterWrite(60, TimeUnit.SECONDS)
        .build();

public Optional<UserSessionProjection> getUserSession(String username) {
    if (username == null) {
        return Optional.empty();
    }
    return sessionCache.get(username.toLowerCase(), key -> userRepository.findSessionAndPlanByUsername(key));
}

public void evictSession(String username) {
    if (username != null) {
        sessionCache.invalidate(username.toLowerCase());
    }
}
```

## Step 3: Extract Tokens From `Authorization` Headers or `HttpOnly` Cookies

SpeakIT serves both an Angular SPA (which prefers `HttpOnly` cookies to avoid `localStorage` XSS exposure) and a native iOS client (which sends `Authorization: Bearer <token>`). In `JwtAuthenticationFilter.java`, `extractToken(HttpServletRequest)` checks the `Authorization` header first and falls back to the `speakit_auth` cookie (`AUTH_COOKIE_NAME`):

```java
// JwtAuthenticationFilter.java
private static String extractToken(HttpServletRequest request) {
    String authHeader = request.getHeader("Authorization");
    if (authHeader != null && authHeader.startsWith("Bearer ")) {
        return authHeader.substring(7);
    }
    Cookie[] cookies = request.getCookies();
    if (cookies != null) {
        for (Cookie cookie : cookies) {
            if (AUTH_COOKIE_NAME.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return cookie.getValue();
            }
        }
    }
    return null;
}
```

## Step 4: Verify `sessionVersion` With a Stale-Cache Fallback

On authenticated requests, `JwtAuthenticationFilter` rejects tokens missing `sessionVersion` and compares the token's claim against `userProj.getSessionVersion()`. If they mismatch, it doesn't guess—it evicts the cache entry and queries PostgreSQL once to confirm whether the user genuinely logged out or logged in elsewhere:

```java
// JwtAuthenticationFilter.java
Long cachedVersion = userProj.getSessionVersion();
if (tokenSessionVersion.longValue() != cachedVersion.longValue()) {
    userSessionCacheService.evictSession(username);
    UserSessionProjection freshProj = userRepository.findSessionAndPlanByUsername(username).orElse(null);
    Long dbVersion = (freshProj != null) ? freshProj.getSessionVersion() : null;
    if (freshProj != null && dbVersion != null && tokenSessionVersion.longValue() != dbVersion.longValue()) {
        log.warn("Multi-login session eviction for user {}: tokenVer={}, dbVer={}",
                username, tokenSessionVersion, dbVersion);
        response.setHeader("X-Logout-Reason", "MULTI_LOGIN");
        response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Multiple logins detected");
        return;
    }
    userProj = freshProj;
}
```

Before passing control down the filter chain, `JwtAuthenticationFilter` also blocks deactivated accounts (`!userProj.getIsActive()`) and attaches `planType`, `subscriptionStatus`, `planExpiry`, and `userId` as request attributes so downstream controllers never repeat the user lookup.

## Step 5: Increment and Evict on Logout or Password Reset

When a user logs out or resets their password, `userRepository.incrementSessionVersion(username)` bumps `users.session_version` atomically in SQL, and `userSessionCacheService.evictSession(username)` drops the Caffeine entry immediately:

```java
// AuthService.java
public void logout(String username) {
    userRepository.incrementSessionVersion(username);
    if (userSessionCacheService != null) {
        userSessionCacheService.evictSession(username);
    }
    webSocketConfig.notifyLogout(username);
}
```

## Lessons & Trade-offs

- **Pros:** Zero external Redis cluster to operate, sub-microsecond cache hits for valid traffic, and instant global revocation with a single integer increment.
- **Cons:** If scaled horizontally across multiple JVM nodes, sibling nodes can serve a stale projection for up to the 60-second TTL unless paired with a PostgreSQL `LISTEN/NOTIFY` invalidation broadcast.
