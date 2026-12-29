---
title: Developer Successfully Boots Ubuntu On An iPhone 7
date: '2021-02-17'
tags:
  - TechTalk
  - Linux
summary: >-
  Using a custom Linux kernel from Project Sandcastle and network booting, a
  Reddit developer ran Ubuntu with the GNOME desktop shell on an iPhone 7.
draft: false
---

Running alternative operating systems on Apple hardware has long interested mobile tinkerers. A developer on Reddit (`newhacker1746`) demonstrated an iPhone 7 booting **Ubuntu**—complete with the **GNOME desktop environment**—building on checkm8-era tooling and [Project Sandcastle](https://github.com/corellium/linux-sandcastle).

## How the boot process worked

While Project Sandcastle previously demonstrated Android running on iPhones, getting a full GNU/Linux desktop environment up required extra kernel and root-filesystem work:

- **Custom kernel:** The developer used a custom Linux kernel derived from `linux-sandcastle`.
- **Network booting (no NAND modification):** Rather than overwriting internal flash storage, the developer [documented a method](https://www.reddit.com/r/linux/comments/kux9xx/success_iphone_7_with_dead_nand_netbooting/) to netboot the Ubuntu root filesystem—even rescuing an iPhone 7 with dead NAND storage without requiring a traditional persistent jailbreak.

## Why it matters for aging hardware

Released in 2016, the iPhone 7 was one of Apple's highest-volume devices. Projects like this show that capable ARM64 hardware does not have to become e-waste simply because official OS support winds down.

That said, running GNU/Linux on an iPhone remains firmly in **proof-of-concept** territory:

- Peripheral drivers (GPU acceleration, cellular modem, audio, power management) are incomplete or missing.
- Setup requires comfort with DFU mode, bootloaders, and Linux terminal tooling.

Still, as a hardware-hacking milestone, booting a full GNOME desktop on an iPhone 7 proves what is possible once boot-chain restrictions are bypassed.

Sources: [r/linux](https://www.reddit.com/r/linux/comments/kux9xx/success_iphone_7_with_dead_nand_netbooting/) and [XDA-Developers](https://xda-developers.com/).
