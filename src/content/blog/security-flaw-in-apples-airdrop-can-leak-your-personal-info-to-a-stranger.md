---
title: Security Flaw in Apple’s AirDrop Can Leak Your Personal Info to a Stranger
date: '2021-04-26'
tags:
  - TechTalk
  - Security
summary: >-
  Researchers at TU Darmstadt detailed an AirDrop flaw affecting over 1.5
  billion Apple devices that could leak a user's phone number and email address
  to anyone within Wi-Fi range.
draft: false
---

Apple's AirDrop lets iOS, iPadOS, and macOS users exchange files quickly over Bluetooth and peer-to-peer Wi-Fi. However, researchers at Technische Universität Darmstadt disclosed a design flaw in AirDrop's discovery protocol that can expose a user's phone number and email address to strangers nearby.

## How the AirDrop discovery flaw works

The TU Darmstadt team first reported the issue to Apple in 2019, noting that more than 1.5 billion Apple devices were potentially affected.

AirDrop uses mutual authentication to check whether a nearby device belongs to someone in the user's contacts. To do this, devices exchange **SHA-256 hashes** of the phone numbers and email addresses associated with their Apple IDs. Because phone numbers and email addresses come from a relatively small, structured search space, cryptographic hashes without strong privacy-preserving protocols can be reversed quickly via precomputed lookup tables or brute-force attacks.

What makes the issue particularly severe is that **no file transfer needs to be initiated**:

- Simply opening the share sheet or having AirDrop enabled in *Contacts Only* mode is enough to broadcast the hashed identifiers.
- An attacker only needs a Wi-Fi-capable device within range to capture the handshake and recover the victim's phone number or email address.

## Mitigation and alternatives

Until Apple replaces the underlying hash-exchange mechanism with a private set intersection (PSI) protocol, there is no complete configuration fix on the user side:

- Set AirDrop receiving to **Receiving Off** in Control Center or Settings when not actively sharing files.
- Use end-to-end encrypted messaging or local cross-platform transfer tools when sharing files in public spaces.
