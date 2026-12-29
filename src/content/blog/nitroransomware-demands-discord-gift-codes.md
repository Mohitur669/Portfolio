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

NitroRansomware is an unusual ransomware strain that swaps traditional cryptocurrency ransoms for **Discord Nitro gift codes**—a subscription tier priced at $9.99 per month.

## How the attack works

First spotted by [MalwareHunterTeam](https://threatpost.com/nitroransomware-discord-gift-codes/165488/) and analyzed by [security researchers](https://heimdalsecurity.com/blog/nitroransomware-distributed-as-a-fake-free-nitro-gift-code-generator/), the malware spreads disguised as a "free Discord Nitro gift code generator."

Once executed on a Windows machine, it performs the following sequence:

1. **File encryption:** Encrypts user files and appends the `.givemenitro` extension.
2. **Scareware countdown:** Displays a three-hour deadline to submit a valid Discord Nitro gift code and swaps the desktop wallpaper to an angry Discord logo.
3. **Static decryption flaw:** As [Bleeping Computer](https://www.bleepingcomputer.com/news/security/discord-nitro-gift-codes-now-demanded-as-ransomware-payments/) reported, the binary embeds a static decryption key—meaning researchers can extract the key directly from the executable without paying the ransom.

## Token theft and backdoor behavior

Beyond encrypting local files, NitroRansomware targets the victim's Discord account directly:

- It scans the local Discord installation directory (`Local Storage\leveldb`) for `*.ldb` files to extract authentication tokens.
- Stolen tokens are exfiltrated to the attacker via a Discord webhook.
- The binary also includes basic backdoor functionality allowing remote command execution.

## Broader gift-card and loyalty-code targeting

Stolen gift cards and loyalty codes represent a growing underground market. Earlier in the year, a [threat actor](https://geminiadvisory.io/gift-card-shop-breached/) listed 895,000 stolen gift cards alongside 330,000 payment cards, and phishing campaigns have targeted programs such as [Subway loyalty members](https://threatpost.com/subway-loyalty-card-phishing-scam/162308/).

## Remediation steps

Anyone infected with NitroRansomware should:

- Change their Discord password immediately (which invalidates active Discord tokens) and enable 2FA.
- Run a full antivirus/EDR scan to remove any dropped backdoor payloads.
- Inspect Windows user accounts for unauthorized accounts created during the intrusion.
