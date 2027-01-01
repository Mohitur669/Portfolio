---
title: "Staged Registration, OTP Hashing, and Multi-Identifier Login in Spring Boot"
date: 2026-09-12
tags:
  - java
  - spring-boot
  - auth
  - security
summary: "Why inserting unverified signups into users breaks production invariants—and how SpeakIT stages registrations in pending_registrations, hashes OTPs, and resolves multi-identifier logins."
draft: false
---

## The Backstory: The Unverified-User Pollution Problem

When we built the first draft of SpeakIT's signup flow, `POST /api/auth/register` did what most tutorials show: it inserted a new row straight into `users` with `email_verified = false` and emailed a 6-digit OTP. Within days of testing, three subtle bugs surfaced:

1. **Username squatting:** Anyone could submit `alex` with a typo'd email address, abandon the verification screen, and permanently lock the real `alex` out of registering that username.
2. **Leaky downstream queries:** Every query touching `users`—admin dashboards, usage ledgers, phone lookups, session caches—had to remember `WHERE email_verified = true`, and forgetting that filter once meant exposing half-registered accounts.
3. **Plaintext OTP exposure:** Storing raw 6-digit codes in the database meant a read-only SQL leak or backup snapshot exposed active verification tokens.

To fix all three cleanly, we redesigned the `auth` module in `AuthService.java` around a two-stage lifecycle: unverified signups live in `pending_registrations` with hashed OTPs and strict expiry/attempt budgets, and only verified users are promoted into `users`.

## Step 1: Validate Uniqueness Across Both Active and Pending Accounts

Before generating an OTP, `AuthService.register(AuthRequest)` sanitizes incoming fields via `Sanitizer.sanitize(...)` and checks `UserRepository` for existing email, username, and phone numbers. Then it checks `PendingRegistrationRepository` so two concurrent signups cannot race for the same username while an active registration is still within its verification window:

```java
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

Notice the two deliberate rules here:
- If the **same email** retries registration (for instance, because the user fixed a typo in their name or requested a fresh code), `expireActiveRegistrationsForEmail(sanitizedEmail)` invalidates older `PENDING` rows so stale OTPs stop working immediately.
- If a **different email** claims a username whose `PendingRegistration` has already expired, the stale abandoned signup no longer blocks them.

## Step 2: Hash Both the Password and the OTP Before Persistence

Raw OTPs never touch PostgreSQL. `AuthService` generates a cryptographically random code via `UserService.generateSecureOtp()`, hashes it with `UserService.hashOtp(rawOtp)`, encodes the password with `PasswordEncoder`, and writes a `PendingRegistration` row initialized with `attemptsRemaining = 5`:

```java
String rawOtp = UserService.generateSecureOtp();
String otpHash = UserService.hashOtp(rawOtp);

PendingRegistration pendingRegistration = PendingRegistration.builder()
        .username(sanitizedUsername)
        .fullName(sanitizedFullName)
        .email(sanitizedEmail)
        .phoneNumber(sanitizedPhone)
        .passwordHash(passwordEncoder.encode(request.getPassword()))
        .otpHash(otpHash)
        .attemptsRemaining(5)
        .status("PENDING")
        .expiresAt(LocalDateTime.now().plusMinutes(otpExpiryMinutes))
        .build();
pendingRegistrationRepository.save(pendingRegistration);

otpEmailSender.sendOtpEmail(sanitizedEmail, sanitizedUsername, rawOtp, otpExpiryMinutes);
```

Even if an attacker inspects the `pending_registrations` table, neither the user's password nor the active OTP is readable. Application logs also wrap the address in `UserService.maskEmail(sanitizedEmail)` so raw emails never leak into log drains.

## Step 3: Enforce Attempt Budgets and Promote Verified Rows in `verifyEmail`

When the user submits their code to `AuthService.verifyEmail(VerifyEmailRequest)`, the service fetches the latest `PENDING` record for that email and checks expiry and remaining attempts before comparing hashes:

```java
if (pending.getExpiresAt().isBefore(LocalDateTime.now())) {
    pending.setStatus("EXPIRED");
    pendingRegistrationRepository.save(pending);
    throw new BusinessException("Verification code has expired. Please request a new one.");
}

if (pending.getAttemptsRemaining() <= 0) {
    pending.setStatus("EXPIRED");
    pendingRegistrationRepository.save(pending);
    throw new BusinessException("Maximum attempts exceeded. Please request a new code.");
}

String providedHash = UserService.hashOtp(request.getOtp());
if (!pending.getOtpHash().equals(providedHash)) {
    pending.setAttemptsRemaining(pending.getAttemptsRemaining() - 1);
    pendingRegistrationRepository.save(pending);
    throw new BusinessException("Invalid verification code. Attempts remaining: " + pending.getAttemptsRemaining());
}
```

Once the hashes match, `AuthService` marks the `PendingRegistration` row `"VERIFIED"`, re-checks `UserRepository` inside the `@Transactional` boundary to guard against race conditions, and promotes the staging record into a `User` entity with `PlanType.FREE`, `emailVerified = true`, `accountStatus = "ACTIVE"`, and a recorded consent timestamp. Legacy `OtpVerification` records (`purpose = "SIGNUP_VERIFICATION"`) follow the same expiry and attempt-decrement path as a fallback.

## Step 4: Resolve Multi-Identifier Login With Strict Status Gates

Users rarely remember whether they signed up with a username, email, or phone number—especially across web and iOS. During `AuthService.login(AuthRequest)`, the lookup chains `Optional.or(...)` across `UserRepository` methods, normalizing phone digits when 7–15 digits are provided:

```java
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

After locating the account, `AuthService` enforces three sequential guards before issuing a JWT:
1. `user.isActive()` must be `true` (blocking deactivated accounts).
2. `user.getAccountStatus()` must equal `"ACTIVE"` and `user.isEmailVerified()` must be `true` (returning `EMAIL_NOT_VERIFIED:<email>` so the UI can route directly to verification).
3. `passwordEncoder.matches(request.getPassword(), user.getPassword())` must succeed.

## Step 5: Invalidate Sessions and WebSockets on Logout

When a user triggers `AuthService.logout(String username)`, `userRepository.incrementSessionVersion(username)` bumps the database `session_version`, `userSessionCacheService.evictSession(username)` clears the local Caffeine cache entry, and `webSocketConfig.notifyLogout(username)` closes any open WebSocket connections for that user immediately:

```java
// AuthService.java
public void logout(String username) {
    userRepository.incrementSessionVersion(username);
    if (userSessionCacheService != null) {
        userSessionCacheService.evictSession(username);
    }
    webSocketConfig.notifyLogout(username);
    log.info("User {} logged out, session invalidated", username);
}
```

## Lessons & Trade-offs

- **Clean `users` invariant:** Every row in `users` represents a verified account, eliminating `email_verified` filters across the entire codebase.
- **Cost:** Staging adds one extra table (`pending_registrations`) and an extra `INSERT`/`UPDATE` during onboarding, which is negligible compared to the data hygiene and security gains.
