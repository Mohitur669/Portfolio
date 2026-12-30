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

## The Backstory: What Happens When Boot-Chain Locks Are Bypassed on Aging Hardware

Apple's iPhone hardware ages remarkably well physically, yet once official iOS support ends, millions of working ARM64 devices get sidelined. Back in 2021, a Reddit developer (`newhacker1746`) caught the Linux community's attention by booting full **Ubuntu** with the **GNOME desktop environment** on an iPhone 7—building on checkm8-era tooling and [Project Sandcastle](https://github.com/corellium/linux-sandcastle).

## Why the Obvious Fix Fails

You cannot simply flash a standard ARM64 Ubuntu ISO onto an iPhone's internal storage: Apple's locked bootloader, custom peripheral drivers, and proprietary SoC initialization reject unsigned kernels out of the box—and even if internal NAND flash is dead, traditional installs fail completely.

## Step 1: Boot a Custom `linux-sandcastle` Kernel

Building on Project Sandcastle's prior work running Android on iOS devices, the developer compiled a custom Linux kernel from `linux-sandcastle` tailored to the iPhone 7's hardware initialization path.

## Step 2: Network-Boot the Root Filesystem

Rather than modifying internal NAND storage, the developer [documented a netboot workflow](https://www.reddit.com/r/linux/comments/kux9xx/success_iphone_7_with_dead_nand_netbooting/) that loaded the Ubuntu root filesystem over the network—even rescuing an iPhone 7 with dead NAND flash without requiring a persistent jailbreak.

## The Twist

While booting GNOME on an iPhone 7 is an impressive hardware-hacking milestone, it remained strictly a **proof of concept**: GPU acceleration, cellular modem, audio, and power management drivers were incomplete or missing, and setup required DFU mode and bootloader comfort.

## Payoff

Experiments like Project Sandcastle prove that once boot-chain restrictions are lifted, capable mobile ARM64 chips can run general-purpose Linux workloads—a reminder of why [native iOS apps](/blog/ios-avfoundation-audio-streaming-storekit2) rely on hardware-backed sandboxing like the iOS Keychain when running on stock iOS.

## Try It Yourself

If you want to explore ARM64 Linux safely without risking a phone, spin up an `aarch64` Ubuntu container locally with Docker (`docker run --rm -it --platform linux/arm64 ubuntu:24.04 bash`).

Sources: [r/linux](https://www.reddit.com/r/linux/comments/kux9xx/success_iphone_7_with_dead_nand_netbooting/) and [XDA-Developers](https://xda-developers.com/).
