---
title: "The Five-Schema Monolith: One Spring Boot App, Three Clients, Zero Microservices"
date: 2026-12-10
tags:
  - java
  - spring-boot
  - postgresql
  - architecture
summary: "How SpeakIt keeps a single Java 25 / Spring Boot 4.1.1 deployable cleanly modularized across five PostgreSQL schemas and three clients using Flyway."
draft: false
---

> **TL;DR:** You do not need five microservices to get clean domain boundaries. SpeakIt runs one Java 25 / Spring Boot `4.1.1` application backed by five PostgreSQL schemas (`speakit_user`, `speakit_tts`, `speakit_stt`, `speakit_acc`, `speakit_common`) via Flyway, serving Angular, SwiftUI, and async webhooks without distributed-systems tax.

## The Backstory: Dumping 15 Tables Into `public` vs. Five Microservices

Most greenfield backends fall into one of two traps. Either every table gets dumped into PostgreSQL's `public` schema until billing queries join directly against auth tables, or the team splits into five microservices before they have five paying users.

SpeakIt serves three distinct surfaces—an Angular web app, a native SwiftUI iOS companion, and asynchronous payment/storage webhooks—from a single JAR. Instead of splitting the process, we split PostgreSQL itself inside one Flyway migration.

## Stakes

If you are building a multi-feature SaaS—especially as a solo engineer or small team—premature microservices multiply your deployment surface, network hops, and partial-failure bugs overnight. At the same time, an unsegregated `public` schema makes future extraction, backup scoping, and compliance audits painful.

Getting modular boundaries right inside one deployable lets you ship fast today without painting yourself into a corner when one domain (like billing or speech processing) outgrows the rest.

## The Naive Approach (and Where It Breaks)

The obvious path is keeping everything in `public` with standard JPA entities and `spring.jpa.hibernate.ddl-auto=update`. That works for the first month. Then three things break:

1. **Schema drift across environments:** `ddl-auto=update` cannot safely rename columns, move tables, or enforce deterministic checksums between local dev and production. (SpeakIt hit this directly and adopted Flyway in commit `02a7e8a`, later fixing a checksum mismatch in `d0a579f`.)
2. **Accidental cross-domain coupling:** When `users`, `payments`, `tts_history`, and `system_parameters` share one namespace, nothing visually or structurally stops a developer from writing cross-cutting joins everywhere.
3. **Hard deletes vs. audit history:** Deleting rows directly destroys audit trails, while ad-hoc `deleted` booleans forget *when* a record was valid.

## The Build: Modularizing Without Microservices

**Prerequisites (verified from `backend/pom.xml`):**
- Java `25`
- Spring Boot `4.1.1` (`spring-boot-starter-parent`)
- PostgreSQL (`42.7.14` JDBC driver)
- Flyway (`V1` through `V8` in `backend/src/main/resources/db/migration/`)

```text
[Angular SPA] ----+
[SwiftUI iOS] ----+--> [Spring Boot 4.1.1 Monolith (Java 25)]
[Razorpay WH] ----+      |-- speakit_user   (auth, users, avatars, OTPs)
                         |-- speakit_tts    (tts_history)
                         |-- speakit_stt    (stt requests, live turns)
                         |-- speakit_acc    (subscriptions, payments, webhooks)
                         +-- speakit_common (system_parameters, contact, log audits)
```

### Step 1: Lock Down Schema Evolution With Flyway (`V1`–`V8`)

**Goal:** Replace Hibernate auto-DDL with versioned, checksum-verified SQL migrations.

Every schema change in SpeakIt lives under `backend/src/main/resources/db/migration/` from `V1__init_schema.sql` through `V8__drop_unused_avatar_tracking_columns.sql`. Instead of mutating `V1` after deployment, incremental changes—like adding `pending_plan_type` (`V4`) or `payment_receipt_audits` (`V5`)—append a new versioned migration.

**Why it works:** Flyway tracks a SHA checksum of every applied script in `flyway_schema_history`. If an already-applied migration changes unexpectedly, startup fails fast rather than running on a half-migrated database.

**How to check it worked:** Start the Spring Boot app against PostgreSQL (untested here; run from `backend/`):

```bash
./mvnw spring-boot:run
```

Expect Flyway log lines confirming migrations `V1` through `V8` are validated with zero checksum mismatches.

### Step 2: Segregate Tables and Sequences Into Five Domain Schemas (`V3`)

**Goal:** Separate user identity, TTS, STT, accounting/billing, and shared config into dedicated PostgreSQL schemas without breaking existing data.

In `V3__schema_segregation_and_soft_delete.sql`, SpeakIt creates five schemas and moves existing sequences and tables out of `public`:

```sql
-- backend/src/main/resources/db/migration/V3__schema_segregation_and_soft_delete.sql
CREATE SCHEMA IF NOT EXISTS speakit_user;
CREATE SCHEMA IF NOT EXISTS speakit_tts;
CREATE SCHEMA IF NOT EXISTS speakit_stt;
CREATE SCHEMA IF NOT EXISTS speakit_acc;
CREATE SCHEMA IF NOT EXISTS speakit_common;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relname = 'users_seq') THEN
        ALTER SEQUENCE public.users_seq SET SCHEMA speakit_user;
    END IF;
    -- ... remaining sequences moved to speakit_tts, speakit_stt, speakit_acc, speakit_common
END $$;
```

**Why it works:** `ALTER SEQUENCE ... SET SCHEMA` and `ALTER TABLE ... SET SCHEMA` are metadata operations in PostgreSQL—existing primary keys, sequence counters, and foreign keys stay intact without dumping and reloading rows.

**How to check it worked:** Inspect table placement in `psql` (untested):

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_schema LIKE 'speakit_%'
ORDER BY table_schema, table_name;
```

Expect tables grouped cleanly under `speakit_user`, `speakit_tts`, `speakit_stt`, `speakit_acc`, and `speakit_common`.

### Step 3: Add Bitemporal Soft-Delete Columns Across All 13 Tables

**Goal:** Track record validity windows (`effective_start_date`, `effective_end_date`) consistently across domains.

Alongside schema segregation, `V3` adds bitemporal validity columns across all 13 tables without editing `V1` or `V2`:

```sql
-- backend/src/main/resources/db/migration/V3__schema_segregation_and_soft_delete.sql
ALTER TABLE speakit_tts.t_tts_history
    ADD COLUMN IF NOT EXISTS effective_start_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS effective_end_date   TIMESTAMPTZ;
UPDATE speakit_tts.t_tts_history
    SET effective_start_date = COALESCE(created_at, CURRENT_TIMESTAMP)
    WHERE effective_start_date IS NULL;
ALTER TABLE speakit_tts.t_tts_history
    ALTER COLUMN effective_start_date SET DEFAULT CURRENT_TIMESTAMP,
    ALTER COLUMN effective_start_date SET NOT NULL;
```

That lets [permanent DPDP account deletion](/blog/dpdp-account-deletion-and-post-commit-r2-purge) distinguish soft-deleted records from active ones via `effective_end_date`, while still allowing hard-purge queries to target deleted rows too (`findAllStorageObjectsIncludingDeletedByUserId`).

### Step 4: Anchor Cross-Domain Calls Around Thin Interfaces

**Goal:** Keep the monolith navigable by letting each domain own its repositories and expose narrow service contracts.

Our codebase dependency graph (6,835 nodes / 18,374 edges) shows `User` (143 edges), `UserRepository` (116 edges), `PlanType` (112 edges), and `SubscriptionService` (82 edges) acting as the central bridges across communities—with **zero import cycles** detected. Hot paths like [monthly usage quota checks](/blog/multi-provider-tts-router-and-live-flags) read narrow Spring Data interface projections instead of hydrating full entities:

```java
// backend/src/main/java/com/speakit/user/repository/UsageLedgerProjection.java
public interface UsageLedgerProjection {
    long getTtsChars();
    long getSttChars();
    LocalDate getUsageMonth();
}
```

## The Twist

Segregating schemas inside one database still leaves one sharp edge: **never edit an applied Flyway migration**. Commit `d0a579f` (`fix(flyway): restore V1 schema checksum and resolve production deployment failure`) is a direct reminder from the git history—changing an already-applied `V1` file breaks production startup until the checksum is restored. Similarly, cross-schema foreign keys still bind schemas at the database level, so schema segregation is a logical and operational boundary, not physical isolation. *(Note: why these exact five schema names were chosen over other groupings is logged as an open question in our open architecture notes.)*

## Payoff

| Dimension | Outcome | Cost |
|---|---|---|
| **Deployment** | One Spring Boot `4.1.1` JAR; zero service-mesh or RPC latency | All modules share JVM memory and HikariCP pool |
| **Database clarity** | 5 domain schemas (`speakit_*`) + Flyway `V1`–`V8` auditability | JPA `@Table(schema = ...)` annotations must match migrations |
| **Coupling** | Zero package import cycles; narrow projections on hot paths | Discipline required to keep cross-schema joins minimal |

## Try It Yourself

Run this minimal PostgreSQL check locally using Docker to practice moving a table and sequence between schemas without losing sequence state (illustrative, not from SpeakIt):

```bash
docker run --rm -e POSTGRES_PASSWORD=postgres -d --name pg-schema-demo postgres:16
sleep 3
docker exec -i pg-schema-demo psql -U postgres <<'SQL'
CREATE TABLE public.items (id SERIAL PRIMARY KEY, name TEXT NOT NULL);
INSERT INTO public.items (name) VALUES ('first');
CREATE SCHEMA IF NOT EXISTS app_core;
ALTER SEQUENCE public.items_id_seq SET SCHEMA app_core;
ALTER TABLE public.items SET SCHEMA app_core;
INSERT INTO app_core.items (name) VALUES ('second');
SELECT * FROM app_core.items;
SQL
docker stop pg-schema-demo
```

Expect two rows (`1 | first`, `2 | second`) proving sequence continuity across schema moves.

## Where to Go Next in the Series

This overview is the map. From here, follow the request lifecycle through the system:

- **Identity & Sessions:** [Instant JWT Revocation Without Redis (and Staged Signups Before `users`)](/blog/redis-free-jwt-revocation-and-staged-signup)
- **Perimeter & Abuse Defense:** [Composite Rate Limiting With Bucket4j, Caffeine, and Spring AOP](/blog/composite-rate-limiting-bucket4j-aop)
- **AI Routing & FinOps:** [Routing Three AI Voice Engines Under Dynamic Plan Gating and Live Flags](/blog/multi-provider-tts-router-and-live-flags)
- **Real-Time Audio & Payments:** [Proxying Live Microphone WebSockets and Idempotent Payment Webhooks](/blog/streaming-stt-websocket-proxy-and-webhooks)
- **Privacy & Erasure:** [DPDP Act Permanent Account Deletion: Anonymize Ledgers, Hard-Delete PII, Purge R2 Post-Commit](/blog/dpdp-account-deletion-and-post-commit-r2-purge)
- **Testing & Security Automation:** [Automating VAPT, 528-Voice Audits, and Cloudflare Edge Forensics With Python](/blog/automated-vapt-and-postman-load-testing)

**Cliffhanger:** Our `speakit_user` schema holds `users`—so why does it *also* have a separate `pending_registrations` table, and how does SpeakIt revoke a JWT the millisecond a user clicks "Log out" without running Redis? That is next in [Post 02](/blog/redis-free-jwt-revocation-and-staged-signup).

*Question for the comments:* When you start a new backend, do you keep everything in `public` until pain forces a split, or do you separate schemas from day one?
