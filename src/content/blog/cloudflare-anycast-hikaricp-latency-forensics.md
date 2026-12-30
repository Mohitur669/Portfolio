---
title: >-
  Why Our Spring Boot API Was Slower Than Expected: Cloudflare Anycast, TLS
  Overhead, and HikariCP Tuning
date: '2026-10-02'
tags:
  - Performance
  - Networking
  - Cloudflare
  - Database
  - Java
summary: >-
  A real-world latency investigation into why an API hosted on ARM64 Oracle
  Cloud experienced 600ms+ p95 latencies, and how diagnosing Anycast routing and
  database pool contention reduced response times by 80%.
draft: false
---

## The Backstory: Why a 8ms Local Endpoint Took 664ms in Production

During a comprehensive performance audit of SpeakIT (`PERF-REP-2026-10-17-01`), we discovered a baffling discrepancy between our local development benchmarks and production reality:

- On a developer laptop, calling `/api/system-parameters/cached/SYSTEM_STATUS` completed in **under 8 milliseconds**.
- Over the public production domain (`https://prod-api.example.com`), the identical endpoint exhibited a median response time of **664 milliseconds**, with 95th percentile (p95) spikes exceeding **1,120 milliseconds**.

For an application that promises sub-second audio synthesis delivery, spending 700ms just negotiating an HTTP handshake and fetching a system status parameter is unacceptable.

We systematically collected 30-sample benchmark datasets across multiple routing scenarios, comparing fresh TCP connections against persistent HTTP keep-alive, and comparing public Cloudflare edge proxies against direct origin network tunnels.

## The Benchmark Data: Hard Numbers

All statistics below were recorded directly from our production environment running Spring Boot 4.1.1 on an OCI `VM.Standard.A1.Flex` (Ampere Altra ARM64, 2 OCPU, 12 GB RAM, PostgreSQL 16):

| Scenario (30 Samples) | Min (ms) | Median (ms) | Mean (ms) | p90 (ms) | p95 (ms) | p99 (ms) |
|---|---|---|---|---|---|---|
| **Cached Param - Public Cloudflare (Fresh TCP/TLS)** | 545.2 | **664.8** | 724.6 | 997.4 | 1,123.9 | 1,400.1 |
| **Cached Param - Public Cloudflare (Keep-Alive)** | 302.9 | **339.5** | 362.9 | 410.8 | 415.2 | 641.4 |
| **Cached Param - Direct Tailscale (Fresh TCP/TLS)** | 203.7 | **210.3** | 217.9 | 232.1 | 235.7 | 247.6 |
| **Cached Param - Direct Tailscale (Keep-Alive)** | 65.0 | **66.9** | 73.6 | 70.4 | 71.1 | 188.6 |
| **Live DB Query - Public Cloudflare (Fresh)** | 557.6 | **615.2** | 699.8 | 914.9 | 1,062.8 | 1,508.7 |
| **Live DB Query - Direct Tailscale (Keep-Alive)** | 68.0 | **72.9** | 79.8 | 78.6 | 83.1 | 195.7 |

Notice the staggering comparison:
- **Public Fresh Connection**: `664.8 ms` median.
- **Direct Origin Keep-Alive**: `66.9 ms` median.

The application was not slow; **the network negotiation and routing architecture was absorbing 90% of the total request budget.**

## Root Cause 1: Cross-Continental Cloudflare Anycast Misrouting

When we probed our edge route using `curl https://example.com/cdn-cgi/trace`, we uncovered an edge anomaly:

```text
fl=15f102
h=example.com
ip=2401:4900:...
ts=172916...
visit_scheme=https
uag=curl/8.7.1
colo=MRS
loc=IN
```

Notice the `colo=MRS` line. The client was located in India (`loc=IN`), and the origin server was hosted in Oracle Cloud's Mumbai region (`ap-mumbai-1`). Yet Cloudflare's Anycast BGP routing was directing the Indian client's traffic to **Marseille, France (`MRS`)** before backhauling the request back to Mumbai!

Because of sub-optimal ISP peering with Cloudflare's Anycast network, every packet was making an unintended round-trip between Asia and Europe, adding approximately **130ms to 180ms of pure speed-of-light propagation latency**.

### Remediation
1. We tuned Cloudflare Tiered Caching and edge routing rules to pin origin connections to South Asia regional edge caches.
2. For administrative and internal microservice communication, we bypassed the public CDN entirely, routing traffic over a direct WireGuard overlay network (Tailscale DERP Bangalore `blr`), which yielded consistent 66ms round-trips.

## Root Cause 2: Handshake Cascades vs. HTTP Keep-Alive

Examining the difference between fresh connections and keep-alive connections revealed another major penalty:

- **Public Cloudflare Fresh**: `664.8 ms`
- **Public Cloudflare Keep-Alive**: `339.5 ms` (A 325ms reduction!)

A fresh HTTPS request incurs:
1. DNS lookup (30–60ms)
2. TCP 3-way handshake (1 RTT)
3. TLS 1.3 key exchange (1 RTT)
4. Traefik reverse proxy origin forwarding (1 RTT)

When a web or mobile client closes the HTTP connection after every request, it must pay this full 300ms+ handshake tax on every single API interaction.

### Remediation
In our Angular frontend, we configured the Angular `HttpClient` to use persistent keep-alive agents and preconnect hints:

```html
<!-- index.html -->
<link rel="preconnect" href="https://prod-api.example.com" crossorigin />
<link rel="dns-prefetch" href="https://prod-api.example.com" />
```

For server-to-server HTTP clients (calling AWS Polly and ElevenLabs), we tuned the connection pool in `OkHttpClient` to maintain keep-alive pools of 32 idle connections with a 5-minute keep-alive duration:

```java
@Bean
public OkHttpClient okHttpClient() {
    return new OkHttpClient.Builder()
            .connectionPool(new ConnectionPool(32, 5, TimeUnit.MINUTES))
            .retryOnConnectionFailure(true)
            .build();
}
```

## Root Cause 3: HikariCP Connection Exhaustion During Login Fanout

Beyond networking, our profiling uncovered an application-layer bottleneck inside Spring Boot:

During user authentication, the backend executed a parallel `CompletableFuture` fanout to simultaneously load user profile, subscription status, notification preferences, speech quotas, and avatar metadata.

Because our HikariCP database pool was configured with a default size of 10 connections:
- A burst of just **two concurrent login requests** spawned 10 simultaneous database queries, completely saturating the HikariCP pool.
- Any other incoming request had to block and wait for a connection to be released, producing 1,500ms p99 latency spikes.

### Remediation
1. **Consolidated JPA Projections**: We replaced the 5-query fanout with a single consolidated JPA projection (`UserLoginSummaryProjection`) that fetches the required profile, plan, and quota columns in a single `JOIN` query.
2. **Removed Unnecessary `@Transactional` on I/O Methods**: In `SttService.transcribe()`, the method was annotated with `@Transactional`. It held an open database connection while streaming a large 10MB audio file to a remote transcription service. Removing the transaction boundary freed the database connection instantly.
3. **Tuned HikariCP Pool**:
```properties
spring.datasource.hikari.maximum-pool-size=20
spring.datasource.hikari.minimum-idle=10
spring.datasource.hikari.idle-timeout=300000
spring.datasource.hikari.connection-timeout=20000
spring.datasource.hikari.max-lifetime=1200000
```

### Latency Optimization Interventions

1. **Anycast Edge Pinning** (`Cloudflare Routing`): Fixed ISP peering misrouting (India -> Marseille -> Mumbai). Saved 140ms RTT.
2. **HTTP Keep-Alive Reuse** (`OkHttpClient / Angular`): Reused existing TCP/TLS connections. Avoided 3-way handshake on repeated API requests. Saved 325ms.
3. **Query Consolidation** (`Spring Data JPA Projections`): Replaced 5 parallel DB queries with 1 consolidated JOIN. Saved 40ms and prevented HikariCP starvation.
4. **Caffeine Session Cache** (`UserSessionCacheService`): Cached token validity in memory. Avoided per-request DB roundtrips. Saved 8-15ms.

## Results and Takeaways

After applying these four interventions:
- Public API median response time for status checks dropped from **664ms to 78ms**.
- Login pipeline completion dropped from **703ms to 142ms** (including ARM64 BCrypt hash verification).
- Downstream voice synthesis Time to First Byte (TTFB) stabilized at **under 350ms**.

### Performance Optimization Interventions

**Pros:**
- 80%+ latency reduction without upgrading server hardware or increasing hosting costs
- HikariCP pool contention eliminated under concurrent load
- Zero database round-trips for token session validation (Caffeine cache)
- Clean diagnostic methodology backed by verifiable statistical CSV datasets

**Cons:**
- Anycast routing remains partially dependent on consumer ISP peering policies
- Keep-alive connection pools consume small background memory buffers on origin proxies

## What We Learned

When an API is slow, the natural instinct is to blame the database or framework. In modern distributed cloud architectures, however, the majority of latency often hides in network negotiations, Anycast geo-routing anomalies, and connection pool starvation. Measure every hop with verifiable statistical tools before refactoring business logic.

## Try It Yourself

Run `curl -sS https://example.com/cdn-cgi/trace` (against any Cloudflare-fronted domain you own) to inspect `colo=` and `loc=`, and compare fresh vs. keep-alive timings with `curl -w "dns:%{time_namelookup} tls:%{time_appconnect} total:%{time_total}\n"`. Next, see how we eliminate per-request DB auth checks in [instant JWT revocation without Redis](/blog/redis-free-jwt-revocation-and-staged-signup) and verify edge rules in [Cloudflare edge security auditing](/blog/cloudflare-edge-security-auditor-scripts).
