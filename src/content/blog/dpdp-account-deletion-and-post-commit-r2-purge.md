---
title: "DPDP Act Permanent Account Deletion: Anonymize Ledgers, Hard-Delete PII, Purge R2 Post-Commit"
date: 2026-12-25
tags:
  - java
  - spring-boot
  - privacy
  - cloudflare-r2
summary: "How SpeakIt implements DPDP Act 2023 and Apple Guideline 5.1.1(v) account deletion—anonymizing financial records, hard-deleting PII, and running 16-way R2 cleanup after DB commit."
draft: false
---

> **TL;DR:** Permanent account deletion is not `DELETE FROM users`. SpeakIt's `AccountMaintenanceService` re-authenticates the password, anonymizes `payments` and `subscriptions` for tax/audit integrity, hard-deletes all user PII and media rows inside `@Transactional`, and defers 16-way concurrent Cloudflare R2 deletion until `TransactionSynchronizationManager.afterCommit()`.

## The Backstory: Why `DELETE FROM users` Fails Under DPDP and Cloudflare R2

Deleting a user account sounds like a single SQL statement—`DELETE FROM users WHERE id = ?`—until three real-world constraints collide:

1. **Financial records cannot just vanish:** Invoices and Razorpay `payments` tied to [webhook idempotency](/blog/streaming-stt-websocket-proxy-and-webhooks) must remain intact for accounting, even after the human's personal identity is erased.
2. **Object storage isn't transactional:** Cloudflare R2 holds the user's avatars (`AvatarStorageService`) and synthesized TTS/STT audio files. If you delete R2 objects *inside* `@Transactional` and PostgreSQL rolls back on a constraint error, you just permanently destroyed a live user's files.
3. **Sequential R2 HTTP deletes timeout:** Deleting 200+ R2 objects one by one on an HTTP request thread stalls the response.

## Stakes

Both India's **Digital Personal Data Protection (DPDP) Act 2023** and **Apple App Store Review Guideline 5.1.1(v)** require in-app permanent account deletion. Getting the transaction boundary wrong either leaks orphaned PII in object storage or corrupts financial ledgers.

## The Naive Approach (and Where It Breaks)

1. **Soft-delete flag only (`is_active = false`):** Fails erasure requirements when all PII (`email`, `phone_number`, avatars, transcripts) remains intact indefinitely.
2. **Delete R2 objects before `COMMIT`:** Leaves orphaned broken audio links if the database transaction rolls back.
3. **Run `s3Client.deleteObject` sequentially in the request thread:** Risky latency and HTTP gateway timeouts for power users with hundreds of clips.

## The Build: Transactional Anonymization + Post-Commit R2 Purge

**Prerequisites:** Java 25, Spring Boot `4.1.1`, PostgreSQL (5 schemas from [Post 01](/blog/speakit-five-schema-monolith)), AWS SDK `S3Client` (Cloudflare R2).

```text
DELETE /api/user/account + Password
  |
  v
Verify PasswordEncoder.matches()
  |
  v
Collect all R2 keys (including soft-deleted rows)
  |
  v
Anonymize payments, subscriptions, log_backup_audits
  |
  v
Hard-delete avatars, TTS, STT, live turns, OTPs, pending_reg, user
  |
  v
PostgreSQL COMMIT?
  |-- Rollback ----> R2 objects untouched!
  +-- afterCommit -> 16-way concurrent R2 purge + notifications
```

### Step 1: Re-Authenticate Before Destructive Erasure

**Goal:** Ensure a stolen or left-open browser session cannot wipe an account silently.

`AccountMaintenanceService.deleteAccount(String username, DeleteAccountRequest request)` requires a non-blank password and verifies it against the stored hash before touching any table:

```java
// backend/src/main/java/com/speakit/user/service/AccountMaintenanceService.java
if (request == null || request.getPassword() == null || request.getPassword().isBlank()) {
    throw new BadCredentialsException("Password confirmation is required");
}
if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
    throw new BadCredentialsException("Invalid password confirmation");
}
```

### Step 2: Collect Every R2 Storage Target (Including Soft-Deleted Rows)

**Goal:** Capture every avatar and audio key *before* the database rows pointing to them are deleted.

Remember the bitemporal soft-delete columns (`effective_end_date`) we added in [Post 01](/blog/speakit-five-schema-monolith)? Normal UI queries hide soft-deleted items, which means a naive query would miss R2 objects belonging to previously "deleted" clips. `collectAccountStorageDeleteTasks(userId, user.getAvatarStorageKey())` specifically queries `findAllStorageObjectsIncludingDeletedByUserId(userId)` across `userAvatarHistoryRepository`, `ttsHistoryRepository`, and `speechToTextRequestRepository`:

```java
// backend/src/main/java/com/speakit/user/service/AccountMaintenanceService.java
for (StorageObjectProjection obj : safeList(
        ttsHistoryRepository.findAllStorageObjectsIncludingDeletedByUserId(userId))) {
    addStorageTargetIfPresent(audioTargets, obj);
}
for (StorageObjectProjection obj : safeList(
        speechToTextRequestRepository.findAllStorageObjectsIncludingDeletedByUserId(userId))) {
    addStorageTargetIfPresent(audioTargets, obj);
}
```

**Why it works:** Using a `LinkedHashSet<StorageTarget>` deduplicates identical keys while capturing both active and previously soft-deleted media.

### Step 3: Anonymize Financial & Audit Tables, Hard-Delete PII

**Goal:** Preserve accounting integrity while erasing personal identity.

Inside `@Transactional`, `AccountMaintenanceService` anonymizes financial/audit tables first, then hard-deletes all PII and media tables before deleting `users`:

```java
// backend/src/main/java/com/speakit/user/service/AccountMaintenanceService.java
if (paymentRepository != null) paymentRepository.anonymizePaymentsByUserId(userId);
if (subscriptionRepository != null) subscriptionRepository.anonymizeSubscriptionsByUserId(userId);
if (logBackupAuditRepository != null) logBackupAuditRepository.disassociateUserFromAudits(userId);

userAvatarHistoryRepository.hardDeleteAllByUserId(userId);
ttsHistoryRepository.hardDeleteAllByUserId(userId);
// ... hard-delete liveSessionTurn, stt, otpVerification, pendingRegistration
userRepository.hardDeleteById(userId);
```

### Step 4: Defer 16-Way Concurrent R2 Cleanup Until `afterCommit()`

**Goal:** Guarantee R2 objects are deleted *only* if PostgreSQL commits, and run those HTTP deletes concurrently.

`AccountMaintenanceService` wraps external notifications and R2 cleanup in `runAfterCommit(...)` using Spring's `TransactionSynchronizationManager.registerSynchronization(...)`, executing the collected `storageDeleteTasks` with bounded concurrency (`ACCOUNT_DELETE_R2_CONCURRENCY = 16`).

**How to check it worked:** Check `AccountDeletionTest` in `backend/src/test/java/com/speakit/user/service/AccountDeletionTest.java` (untested here; run from `backend/`):

```bash
./mvnw test -Dtest=AccountDeletionTest
```

Expect `payments`/`subscriptions` anonymization, hard-deletion of user/media rows, and post-commit invocation of storage deletes.

## The Twist

Two real-world edges to watch closely:
1. **Post-commit R2 failures:** Because R2 cleanup runs *after* the database commits, a transient R2 outage won't roll back the account deletion—meaning you need alerting or a reconciliation sweep if `deleteObject` fails post-commit.
2. **Audit log PII:** Be careful what you log during deletion! Logging a user's plaintext email in an `ACCOUNT_DELETION_AUDIT` line re-introduces PII into log archives right as you purge it from PostgreSQL (a finding we flagged privately in our internal security audit notes for `LogMaskingAppender` / log review).

## Payoff

| Requirement | Solution | Trade-off |
|---|---|---|
| **DPDP / App Store erasure** | Hard-delete PII + media rows + R2 objects | Irreversible once committed |
| **Tax / billing compliance** | Anonymize `payments` & `subscriptions` | Requires nullable/anonymized user FKs |
| **Rollback safety** | `TransactionSynchronizationManager.afterCommit()` | Transient R2 errors need retry/alerting |

## Try It Yourself

Test Spring's `TransactionSynchronization` ordering concept in plain Java `25` using a tiny transactional callback simulator (illustrative, not from SpeakIt):

```java
// Illustrative, not from SpeakIt
import java.util.ArrayList;
import java.util.List;

public class AfterCommitDemo {
    static final List<Runnable> afterCommitHooks = new ArrayList<>();

    static void runTx(boolean shouldFail) {
        afterCommitHooks.clear();
        try {
            System.out.println("DB: anonymize payments & delete user");
            afterCommitHooks.add(() -> System.out.println("R2: delete 16 objects concurrently"));
            if (shouldFail) throw new RuntimeException("DB constraint failure");
            System.out.println("DB: COMMIT");
            afterCommitHooks.forEach(Runnable::run);
        } catch (RuntimeException ex) {
            System.out.println("DB: ROLLBACK (" + ex.getMessage() + ") -> R2 untouched!");
        }
    }

    public static void main(String[] args) {
        runTx(true);
        runTx(false);
    }
}
```

Expect `R2: delete 16 objects concurrently` to print **only** on the `COMMIT` run.

## Cliffhanger

That completes the runtime architecture of SpeakIt's backend—from schemas and JWTs to rate limits, TTS/STT routing, and DPDP deletion. But who watches the perimeter, upgrades transitive CVEs without breaking builds, and tests all 528 voices against upstream rate limits? Our custom Python & Bash tooling under `scripts/`: [Post 07](/blog/automated-vapt-and-postman-load-testing).

*Question for the comments:* When implementing GDPR/DPDP deletion, do you anonymize billing tables in-place or move them to a separate accounting ledger?
