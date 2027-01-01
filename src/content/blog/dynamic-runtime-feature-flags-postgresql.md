---
title: "Dynamic Runtime Feature Flags and Tiered Plan Limits in PostgreSQL"
date: 2026-09-22
tags:
  - java
  - spring-boot
  - caffeine
  - postgresql
summary: "Why hardcoded YAML limits and uncached DB flags both fail in production—and how SpeakIT's SystemParameterService balances zero-latency caching with a live override switch."
draft: false
---

## The Backstory: The Deploy-Loop Trap vs. Database Thrashing

Early in SpeakIT's development, feature toggles and plan limits (`FREE_PLAN_SYNTHESIZE_LIMIT`, `STT_DEDUPE_WINDOW_MS`, `ELEVENLABS_ENABLED`) lived in `application.yml`. That worked fine until we needed to adjust a quota or disable an upstream provider during an incident: changing a single integer meant committing, rebuilding the Docker image, and waiting through a full deployment cycle.

Moving those flags into PostgreSQL solved the redeploy problem—but introduced the opposite bottleneck. Nearly every request in SpeakIT checks multiple feature flags and plan limits. Querying `system_parameters` on every hot-path call added unnecessary HikariCP round-trips under load. Conversely, slapping a static 5-minute cache on *everything* meant pricing or quota updates during a live rollout took up to 5 minutes to propagate.

In the `parameter` module, `SystemParameterService.java` resolves this tension by splitting runtime configuration into cached operational flags and dynamically governed plan parameters controlled by a single meta-flag: `DYNAMIC_PLAN_FEATURES_LIVE`.

## Step 1: Bound the In-Memory Cache With Deterministic Time

`SystemParameterService` persists key/value pairs in the `SystemParameter` entity via `SystemParameterRepository`, backed by a local Caffeine cache with a 300-second write TTL and a 500-entry ceiling:

```java
@Autowired
public SystemParameterService(SystemParameterRepository repository) {
    this(repository, Ticker.systemTicker());
}

SystemParameterService(SystemParameterRepository repository, Ticker ticker) {
    this.repository = repository;
    this.parameterCache = Caffeine.newBuilder()
            .ticker(ticker != null ? ticker : Ticker.systemTicker())
            .expireAfterWrite(300, TimeUnit.SECONDS)
            .maximumSize(500)
            .build();
}
```

Injecting Caffeine's `Ticker` through a package-private constructor is a small design choice that pays off heavily in testing: unit tests can advance virtual time past 300 seconds in milliseconds without flaky `Thread.sleep` calls.

## Step 2: Route Operational Toggles Through `getCachedParameter`

Standard operational flags (`STT_ENABLED`, `VOICE_BRIDGE_FLAG`, `STT_DEDUPE_WINDOW_MS`) call `getParameter(name, defaultValue)`, which always reads from `getCachedParameter(...)`:

```java
public String getCachedParameter(String name, String defaultValue) {
    if (name == null) {
        return defaultValue;
    }
    String cached = parameterCache.getIfPresent(name);
    if (cached != null) {
        return cached;
    }
    log.debug("Cache-enabled fetch for: {}", name);
    String val = repository.findById(name)
            .map(SystemParameter::getParameterValue)
            .filter(v -> v != null && !v.trim().isEmpty())
            .orElse(null);
    if (val != null) {
        parameterCache.put(name, val);
        return val;
    }
    return defaultValue;
}
```

Notice the `.filter(v -> v != null && !v.trim().isEmpty())` guard: if an admin accidentally saves a blank value in PostgreSQL, `SystemParameterService` refuses to cache the empty string and falls back cleanly to the caller's safe `defaultValue`.

## Step 3: Govern Plan Limits and Pricing With `DYNAMIC_PLAN_FEATURES_LIVE`

Plan quotas, provider entitlements, and pricing (`FREE_PLAN_SYNTHESIZE_LIMIT`, `MAX_PRO_CHARACTERS`, `ELEVENLABS_ENABLED`) route through `getPlanFeatureParameter(name, defaultValue)` instead. That method checks a single cached meta-flag, `DYNAMIC_PLAN_FEATURES_LIVE`:

```java
public String getPlanFeatureParameter(String name, String defaultValue) {
    String dynamicLiveFlag = getCachedParameter("DYNAMIC_PLAN_FEATURES_LIVE", "N");
    if ("Y".equalsIgnoreCase(dynamicLiveFlag)) {
        return getLiveParameter(name, defaultValue);
    } else {
        return getCachedParameter(name, defaultValue);
    }
}
```

The same toggle governs `getBulkParameters(List<String> names)`, which the Angular frontend calls to hydrate feature flags in a single HTTP request:
- **Steady state (`DYNAMIC_PLAN_FEATURES_LIVE = N`):** Plan checks hit Caffeine in nanoseconds with zero database latency.
- **Live rollout (`DYNAMIC_PLAN_FEATURES_LIVE = Y`):** Plan lookups bypass the cache via `getLiveParameter` and `repository.findByParameterNameIn(names)`, so pricing or quota adjustments take effect immediately across every active user session.

## Step 4: Parse Booleans, Numbers, and Prices Defensively

A bad string in a configuration table should never crash a live API endpoint with `NumberFormatException`. `SystemParameterService` wraps typed helpers in `try/catch` fallbacks and normalizes `"Y"`, `"YES"`, `"TRUE"`, and `"1"` to `true` (and `"N"`, `"NO"`, `"FALSE"`, `"0"` to `false`):

```java
// SystemParameterService.java
public boolean getBooleanParameter(String name, boolean defaultValue) {
    String val = getParameter(name, String.valueOf(defaultValue));
    if (val == null) return defaultValue;
    String trimmed = val.trim();
    if ("Y".equalsIgnoreCase(trimmed) || "YES".equalsIgnoreCase(trimmed)
            || "TRUE".equalsIgnoreCase(trimmed) || "1".equals(trimmed)) return true;
    if ("N".equalsIgnoreCase(trimmed) || "NO".equalsIgnoreCase(trimmed)
            || "FALSE".equalsIgnoreCase(trimmed) || "0".equals(trimmed)) return false;
    return Boolean.parseBoolean(trimmed);
}
```

## Step 5: Evict Both Caffeine and Spring Cache on Writes

When an operator updates a value through `updateParameter(String name, String value, String updatedBy)` inside a `@Transactional` boundary, the service invalidates both `parameterCache` and Spring's `@CacheEvict`:

```java
// SystemParameterService.java
@Transactional
@CacheEvict(value = CACHE_NAME, key = "#name")
public void updateParameter(String name, String value, String updatedBy) {
    if (name != null) parameterCache.invalidate(name);
    SystemParameter param = repository.findById(name)
            .orElse(SystemParameter.builder().parameterName(name).build());
    param.setParameterValue(value);
    param.setUpdatedBy(updatedBy);
    repository.save(param);
}
```

## Lessons & Trade-offs

- **Best of both worlds:** You get sub-microsecond cached reads 99% of the time, plus an instant live-DB escape hatch whenever you are actively tuning pricing or plan limits.
- **Multi-node caveat:** If running multiple backend replicas, `updateParameter` only evicts the local JVM's Caffeine cache—which is why `DYNAMIC_PLAN_FEATURES_LIVE = Y` is so useful when coordinating live changes across nodes.
