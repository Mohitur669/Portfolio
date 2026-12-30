---
title: NitroRansomware Demands Discord Gift Codes
date: '2021-04-25'
tags:
  - TechTalk
  - Security
summary: >-
  NitroRansomware disguises itself as a fake Discord Nitro generator, encrypts
  victim files with a .givemenitro extension, and demands a $9.99 gift code
  instead of cryptocurrency.
draft: false
---

## The Backstory: When Ransomware Swaps Bitcoin for a $9.99 Gift Code

Most ransomware operators demand cryptocurrency because it is pseudonymous and hard to reverse. Back in April 2021, [MalwareHunterTeam](https://threatpost.com/nitroransomware-discord-gift-codes/165488/) spotted an unusual twist: **NitroRansomware**, a Windows strain disguised as a "free Discord Nitro gift code generator" that encrypted victim files and demanded a $9.99 Discord Nitro gift code instead.

## Why the Obvious Fix Fails

Paying the $9.99 gift code—or assuming "it's just a Discord prank, not real malware"—leaves victims worse off. Beyond file encryption, the binary quietly harvested authentication tokens and installed backdoor access, while ironically containing a cryptographic blunder that made paying completely unnecessary.

## Step 1: Trace the Infection and Encryption Sequence

Analyzed by [security researchers](https://heimdalsecurity.com/blog/nitroransomware-distributed-as-a-fake-free-nitro-gift-code-generator/), NitroRansomware executed three steps on Windows:

1. **File encryption:** Encrypted local user files and appended `.givemenitro`.
2. **Scareware countdown:** Showed a 3-hour deadline for a valid Nitro code and changed the wallpaper to an angry Discord logo.
3. **Static key flaw:** As [Bleeping Computer](https://www.bleepingcomputer.com/news/security/discord-nitro-gift-codes-now-demanded-as-ransomware-payments/) reported, the binary embedded a static decryption key—allowing researchers to recover files directly from the executable without paying.

## Step 2: Watch for Token Theft and Backdoors

File encryption wasn't the whole payload:
- It scanned Discord's `Local Storage\leveldb` directory for `*.ldb` files to steal session tokens and exfiltrate them via a Discord webhook.
- It also included basic remote command-execution backdoor capabilities, echoing broader gift-card/loyalty-code targeting seen in [stolen gift-card dumps](https://geminiadvisory.io/gift-card-shop-breached/) and [loyalty phishing](https://threatpost.com/subway-loyalty-card-phishing-scam/162308/).

## Step 3: Remediate Cleanly

1. Change your Discord password immediately (revoking stolen session tokens) and enable 2FA.
2. Run a full antivirus/EDR scan to remove any dropped backdoor.
3. Audit Windows user accounts for unauthorized additions.

## The Twist

Notice the deeper lesson behind `*.ldb` token theft: **bearer tokens stored unencrypted on disk are equivalent to passwords**. Once stolen, only server-side token invalidation (password rotation or [session-version revocation](/blog/redis-free-jwt-revocation-and-staged-signup)) stops the attacker—just as [mobile Keychain storage](/blog/ios-avfoundation-audio-streaming-storekit2) protects tokens on iOS.

## Payoff

Never run "free generator" executables, treat stolen session tokens as full account compromises, and verify whether known static-key decryptors exist before ever considering a ransom.

## Try It Yourself

Review where your own desktop apps or browsers store local tokens, and confirm you have 2FA enabled on Discord, GitHub, and email so a single stolen token cannot lock you out permanently.
