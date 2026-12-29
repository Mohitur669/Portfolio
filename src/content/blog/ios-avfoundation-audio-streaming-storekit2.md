---
title: 'Building a Native iOS Companion with Swift 6, AVFoundation, and StoreKit 2'
date: '2026-10-24'
tags:
  - Swift
  - iOS
  - AVFoundation
  - Architecture
summary: >-
  How SpeakIT's native Swift 6 / SwiftUI client shares a single Spring Boot
  backend with the web app using Keychain-backed JWTs, AVAudioEngine 60 FPS
  metering, and StoreKit 2 JWS verification.
draft: false
---

When building SpeakIT, maintaining a native iOS client alongside the web app meant keeping authentication, quota enforcement, audio playback, and billing consistent without duplicating backend logic. The iOS app (`Swift 6` + `SwiftUI`) talks to the exact same Spring Boot REST API while leaning on native Apple frameworks for security, audio, and in-app purchases.

## State coordination and Keychain security

Rather than scattering user session state across views, a single `AppState` coordinates authenticated identity, active subscription tier, live character quota, and network reachability.

Tokens are never stored in `UserDefaults`. Instead, `KeychainHelper` persists JWT access tokens, refresh tokens, and session identifiers in the hardware-backed iOS Keychain using `kSecAttrAccessibleAfterFirstUnlock`, ensuring background audio or refresh tasks can still read credentials when the device is locked after first unlock.

Environment routing in `APIEndpoint` resolves automatically:

- **iOS Simulator:** Points to `http://localhost:8080` (configurable via `Local.xcconfig` or Xcode Scheme variables).
- **Physical Devices:** Reads `IOS_API_BASE_URL` from `Config.xcconfig` with an automatic backup URL fallback.

## AVFoundation playback and 60 FPS recording

Audio handling is split into two dedicated subsystems under `AVFoundation`:

### 1. Background playback (`AudioPlayerManager`)

- Configures `AVAudioSession` with category `.playback` and mode `.spokenAudio` so synthesized speech continues playing with the screen locked and integrates with the iOS Control Center and Lock Screen Now Playing controls.
- Streams synthesized audio directly from CDN URLs and supports seek scrubbing, playback speed modulation (`0.75x` to `2.0x`), and automatic audio session ducking when other apps play audio.

### 2. Live capture and metering (`AudioRecordingManager`)

- Uses `AVAudioEngine` and `AVAudioInputNode` configured at `16 kHz` or `44.1 kHz` for speech-to-text capture.
- Computes root-mean-square (RMS) decibel levels from input audio buffers at **60 FPS**, driving a reactive multi-bar SwiftUI waveform (`SpeakITRecordingVisualizer`) directly from live mic amplitude.

## Dual-channel monetization with StoreKit 2

Supporting both web checkout and native App Store purchases requires a unified entitlement model on the backend:

1. On iOS, `StoreKitService` handles purchases through `Product.purchase()` and listens for `Transaction.updates`.
2. After a purchase completes, the client sends the signed App Store **JWS receipt** to `/api/v1/payments/apple/verify` for server-side cryptographic validation.
3. The backend updates the user's `plan_type` in PostgreSQL, immediately unlocking higher-tier voices and quotas across both iOS and web clients.
