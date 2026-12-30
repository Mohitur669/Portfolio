---
title: 'Building a Native iOS Companion with Swift 6, AVFoundation, and StoreKit 2'
date: '2026-10-24'
tags:
  - Swift
  - iOS
  - AVFoundation
  - Architecture
summary: >-
  How SpeakIT's native Swift 6 iOS app avoids UserDefaults token leaks, bypasses edge WAF blocks on AVPlayer audio streams, and reconciles StoreKit 2 purchases with Spring Boot.
draft: false
---

## The Backstory: Why Mobile Needed More Than a WebView

Wrapping the Angular web app in a WebView would have been the fastest way to ship an iOS app—and it would have broken the exact experience mobile users expect from a voice product: lock-screen playback, Control Center controls, smooth 60 FPS microphone waveforms, and native Apple Pay / StoreKit 2 subscriptions.

Building a native `Swift 6` + `SwiftUI` companion against our existing Spring Boot REST API solved those UX gaps, but quickly surfaced three platform-specific gotchas:
1. **Token persistence:** Saving JWTs in `UserDefaults` leaves credentials in unencrypted app preference plists.
2. **Silent CDN `403`s on `AVPlayer`:** Our Cloudflare WAF rules flagged requests missing a browser-like `User-Agent`, which meant `AVPlayer` silently failed to stream synthesized MP3s from our CDN even though `curl` and Safari worked fine.
3. **Cross-platform billing:** StoreKit 2 completes purchases on-device via Apple, yet those subscriptions still needed to unlock quotas on our web app through PostgreSQL.

## Step 1: Persist JWTs in the iOS Keychain (`KeychainHelper.swift`)

Authentication tokens live exclusively in Apple's encrypted Keychain via `KeychainHelper.swift`. Using `kSecClassGenericPassword` with `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` binds the token to the physical device and keeps it unreadable while the screen is locked—deleting any stale entry first to prevent `errSecDuplicateItem`:

```swift
// KeychainHelper.swift
func saveToken(_ token: String) {
    guard let data = token.data(using: .utf8) else { return }

    let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: tokenKey,
        kSecValueData as String: data,
        kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    ]

    SecItemDelete(query as CFDictionary)
    SecItemAdd(query as CFDictionary, nil)
}
```

## Step 2: Configure `AVAudioSession` and CDN Headers (`AudioPlayerManager.swift`)

For audio playback, `AudioPlayerManager.swift` activates `AVAudioSession` with `.playback` and `.duckOthers` so synthesized speech continues on the lock screen and briefly lowers background music instead of killing the user's Spotify queue.

To satisfy edge WAF rules on HTTP byte-range requests, `AudioPlayerManager.swift` constructs an `AVURLAsset` with an explicit `User-Agent` via `AVURLAssetHTTPHeaderFieldsKey` before creating the `AVPlayerItem`:

```swift
// AudioPlayerManager.swift
let session = AVAudioSession.sharedInstance()
try session.setCategory(.playback, mode: .default, options: [.duckOthers])
try session.setActive(true)

let headers: [String: String] = [
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
]
let asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
let playerItem = AVPlayerItem(asset: asset)
player = AVPlayer(playerItem: playerItem)
```

On the recording side, `AudioRecordingManager.swift` taps `AVAudioEngine` and `AVAudioInputNode` and computes RMS decibel levels at 60 FPS to drive the SwiftUI waveform visualizer without blocking the main actor.

## Step 3: Reconcile StoreKit 2 Purchases on Spring Boot (`AppleVerificationRequest.java`)

When a user completes an in-app purchase through `StoreKitService.swift`, the iOS client cannot simply flip a local boolean—subscriptions must sync to PostgreSQL so the user's `PRO` or `PRO_PLUS` quota works on the web app too. The app posts `AppleVerificationRequest` to `/api/v1/payments/apple/verify` on `PaymentController.java`:

```java
// AppleVerificationRequest.java
@Data
public class AppleVerificationRequest {
    @NotBlank
    private String transactionId;

    @NotBlank
    private String productId; // e.g. "com.speakit.pro" or "com.speakit.proplus"

    private BigDecimal amount;
    private String currency;
    private String originalTransactionId;
}
```

On the backend, `transactionId` serves as an idempotency key so app restarts or network retries never double-credit a subscription, while `originalTransactionId` ties recurring renewals back to the user's `PlanType`.

## Lessons & Trade-offs

- **Native media frameworks pay off:** `AVFoundation` + Keychain + StoreKit 2 deliver lock-screen playback and hardware-backed token storage that a WebView cannot match.
- **Test edge rules with real device headers:** `AVPlayer` sends its own minimal `CFNetwork` headers by default; always test CDN/WAF rules with actual iOS `AVURLAsset` traffic, not just `curl`.
