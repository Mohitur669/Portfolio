---
title: "Cloudflare R2 Avatar Storage with Local Fallback and Lightweight Usage Projections"
date: 2026-09-30
tags:
  - java
  - spring-boot
  - cloudflare-r2
  - jpa
summary: "Why user profile endpoints quietly become latency and security bottlenecks—and how SpeakIT's user module stores avatars in Cloudflare R2 with path-traversal-safe local fallback and slim JPA projections."
draft: false
---

## The Backstory: Small Files, Big Headaches

User profile subsystems look deceptively simple until they meet real traffic and local development workflows. In SpeakIT, the `user` module had to solve two recurring headaches:

1. **Object storage vs. zero-config local dev:** Production avatars belong in Cloudflare R2, not ephemeral container disks that vanish on redeploy. Yet requiring every developer or CI test run to provision live R2 credentials just to upload a profile picture slows down local iteration—and if R2 ever hiccups transiently, avatar uploads shouldn't crash the JVM.
2. **Upload security & cache invalidation:** Accepting arbitrary image MIME types invites stored XSS via `image/svg+xml`, overwriting the same object key serves stale CDN-cached avatars, and naive local disk fallbacks can fall prey to `../` path traversal.
3. **Heavy ORM hydration on quota checks:** Every TTS or STT request checks the user's monthly character usage. Hydrating full JPA entities with lazy collections just to read two `long` counters wastes database bandwidth and Hibernate dirty-tracking CPU.

`AvatarStorageService.java` and `UsageLedgerProjection.java` solve both cleanly.

## Step 1: Enforce Strict Size and MIME Allowlists on Avatar Uploads

Before opening any storage stream, `AvatarStorageService` caps uploads at `MAX_FILE_SIZE = 2 * 1024 * 1024` (2 MB) and restricts accepted content types to an explicit raster-image allowlist:

```java
private static final long MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB
private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp"
);
```

Excluding `image/svg+xml` and `text/html` eliminates script-injection risks in uploaded profile assets, while enforcing the 2 MB cap early prevents oversized multipart payloads from saturating memory.

## Step 2: Upload to Cloudflare R2 With Immutable Cache Headers

At startup, `AvatarStorageService` initializes an `S3Client` via `R2ClientFactory.buildS3Client(r2Endpoint, r2AccessKey, r2SecretKey, r2Region, r2Bucket, "avatars")`. When R2 is enabled, `storeAvatar(...)` writes the object under `avatars/u_<userId>_<timestamp><ext>` with immutable cache headers (`"public, max-age=31536000, immutable"`):

```java
if (r2Enabled && s3Client != null) {
    try {
        String resolvedMime = contentType != null ? contentType : "image/jpeg";
        R2ClientFactory.putObject(
                s3Client,
                bucketName,
                key,
                resolvedMime,
                "public, max-age=31536000, immutable",
                RequestBody.fromBytes(file.getBytes())
        );
        return new StoredAvatar(key, file.getSize(), resolvedMime);
    } catch (Exception e) {
        log.error("Failed to upload avatar to Cloudflare R2. Falling back to local storage.", e);
        // Fall through to local fallback below
    }
}
```

Embedding a millisecond timestamp in every object key guarantees each avatar change produces a brand-new URI, so `max-age=31536000, immutable` gives instant edge caching without ever serving a stale avatar after a user updates their photo.

## Step 3: Guard the Local Fallback Against Path Traversal

If R2 is disabled locally—or if an R2 upload throws an exception—`AvatarStorageService` falls back seamlessly to `uploads/avatars`. Writes (`storeAvatar`), reads (`getAvatarInputStream`), and deletes (`deleteAvatar`) all normalize the resolved `Path` and assert that it remains inside `localFallbackDir`:

```java
Path targetPath = localFallbackDir.resolve(fileName).normalize().toAbsolutePath();
if (!targetPath.startsWith(localFallbackDir.toAbsolutePath().normalize())) {
    throw new SecurityException("Path traversal attempt detected in avatar filename: " + fileName);
}
Files.copy(file.getInputStream(), targetPath, StandardCopyOption.REPLACE_EXISTING);
```

Deletion additionally validates filenames against `^[a-zA-Z0-9_.-]+$` before touching disk, and `R2ClientFactory.extractStorageKey(storageKey, avatarUrl, "avatars/")` handles both legacy URLs and R2 storage keys uniformly.

## Step 4: Read Monthly Quotas With a Narrow JPA Projection

Checking a user's TTS and STT character usage on every synthesis or transcription call does not require loading an entire `UsageLedger` entity graph. `UsageLedgerProjection` exposes only the three fields needed for monthly quota math:

```java
public interface UsageLedgerProjection {
    long getTtsChars();
    long getSttChars();
    LocalDate getUsageMonth();
}
```

Spring Data JPA compiles that interface into a minimal `SELECT` query, skipping unused columns and Hibernate dirty-tracking overhead on high-frequency quota checks.

## Lessons & Trade-offs

- **Seamless dev/prod parity:** `R2ClientFactory` lets developers run full avatar upload/stream/delete flows locally with zero cloud credentials, while production gets Cloudflare R2 durability and immutable CDN caching.
- **Keep projections narrow:** Using Spring Data interface projections on hot quota paths is one of the highest-leverage ORM optimizations with zero extra infrastructure.
