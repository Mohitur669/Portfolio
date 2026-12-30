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

## The Backstory: Sharing "Contacts Only" Shouldn't Broadcast Your Phone Number

AirDrop makes moving photos between iPhones and Macs effortless. Yet in 2021, researchers at Technische Universität Darmstadt publicized a protocol flaw they had first reported to Apple in 2019—affecting over 1.5 billion Apple devices—where simply opening the share sheet in **Contacts Only** mode could leak your phone number and email address to any stranger within Wi-Fi range.

## Why the Obvious Fix Fails

AirDrop hashed phone numbers and email addresses with **SHA-256** instead of sending them in plaintext, which *sounds* safe at first glance. The problem is that phone numbers and emails come from a small, predictable search space. Unsalted or weakly protected SHA-256 hashes of phone numbers can be reversed in milliseconds using precomputed lookup tables or fast GPU brute-forcing.

## Step 1: Understand the Mutual-Authentication Handshake

To check whether a nearby device is in your contacts, AirDrop exchanges SHA-256 hashes of the phone numbers and email addresses tied to your Apple ID over Bluetooth Low Energy and peer-to-peer Wi-Fi.

## Step 2: See Why Passive Sniffing Works Without Any File Transfer

No file transfer ever needs to start:
- Opening the iOS/macOS share sheet—or leaving AirDrop set to *Contacts Only*—broadcasts the hashed identifiers.
- Any Wi-Fi-capable receiver within range can capture the handshake and reverse the hashes offline to recover the victim's phone number or email.

## Step 3: Apply Practical Mitigations

Until mutual discovery uses cryptographic Private Set Intersection (PSI) instead of raw hash exchanges:
1. Keep AirDrop set to **Receiving Off** in Control Center or Settings when not actively transferring files.
2. Use end-to-end encrypted messaging or local transfer tools in public spaces like airports or cafes.

## The Twist

This is the exact same cryptographic trap backend engineers hit when storing or caching PII: **hashing low-entropy identifiers like phone numbers or emails without careful normalization and boundaries still leaves them vulnerable to offline dictionary attacks**—a nuance to keep in mind whenever you design [hashed rate-limit keys](/blog/composite-rate-limiting-bucket4j-aop) or [hashed IP audit logs](/blog/hardening-public-contact-form-spring-boot).

## Payoff

Switching AirDrop to *Receiving Off* by default takes two taps and closes passive Wi-Fi identifier leaks immediately.

## Try It Yourself

Open **Settings → General → AirDrop** on iOS (or Finder → AirDrop on macOS) and set discovery to **Receiving Off** whenever you are in public spaces.
